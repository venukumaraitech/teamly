import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { z } from 'zod'
import type { Recording, Teammate, ToolInfo } from '@shared/types'
import type { GitHubService } from './github'
import type { KnowledgeBase } from './knowledge'
import type { MemoryBackend } from './memory'
import { convertFile, readDocumentText } from './convert'
import { buildPresentation, documentHtml, imageLoader } from './documents'
import { buildSpreadsheet, buildWordDocument } from './office'
import { detectRisk, runCommand } from './shell'
import { truncate } from './util'

/**
 * Writes a finished file. Office apps lock the files they have open, so when the file is open the new version
 * is saved beside it as "name (2).ext" instead of failing.
 */
async function writeDeliverable(p: string, data: Buffer | Uint8Array): Promise<{ path: string; note: string }> {
  await mkdir(dirname(p), { recursive: true })
  try {
    await writeFile(p, data)
    return { path: p, note: '' }
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code
    if (code !== 'EBUSY' && code !== 'EPERM' && code !== 'EACCES') throw err
    const ext = extname(p)
    for (let n = 2; n < 50; n++) {
      const alt = `${p.slice(0, p.length - ext.length)} (${n})${ext}`
      try {
        await writeFile(alt, data, { flag: 'wx' })
        return { path: alt, note: ` The original was open in another app, so this version was saved as ${relative(dirname(p), alt)}.` }
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
      }
    }
    throw err
  }
}

/** Decks made since Teamly started, by full path, so a teammate can add slides with append instead of rewriting. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const decks = new Map<string, any>()

/** Everything a tool may touch while it runs for one teammate. */
export interface ToolContext {
  teammate: Teammate
  /** The folder the teammate works in: its project folder, or its own folder in the workspace. File tools can't leave it. */
  filesDir: string
  memory: () => MemoryBackend | null
  knowledge: KnowledgeBase | null
  github: () => GitHubService | null
  slackPost: ((channel: string, text: string, threadTs?: string) => Promise<string>) | null
  fetch: typeof fetch
  /** Browser routines the person recorded. */
  recordings?: () => Recording[]
  /** Replays a recording in Teamly's browser window and returns the final page's text. Null where there is no browser (tests, headless). */
  replay?: ((rec: Recording, values: Record<string, string>) => Promise<string>) | null
  /** Prints an HTML page to PDF bytes. The desktop app provides it; null in tests and headless runs. */
  renderPdf?: ((html: string) => Promise<Buffer>) | null
  /** Renders HTML to a PNG. Desktop only. */
  renderImage?: ((html: string) => Promise<Buffer>) | null
  /** False skips Microsoft Office/LibreOffice in conversions (tests). */
  useOfficeApps?: boolean
}

export interface ToolDef<S extends z.ZodTypeAny = z.ZodTypeAny> {
  name: string
  description: string
  group: 'Memory' | 'Knowledge' | 'Files' | 'Documents' | 'Shell' | 'Web' | 'Browser' | 'GitHub' | 'Slack'
  /** Risky tools need approval by default when a teammate is created. */
  risky: boolean
  schema: S
  parameters: Record<string, unknown>
  /** One line shown in the approval inbox. */
  summarize: (input: z.infer<S>) => string
  /** For tools that are only sometimes dangerous: why this call needs approval, or null. Applies when the teammate's risk check is on. */
  riskReason?: (input: z.infer<S>, ctx: ToolContext) => string | null
  run: (ctx: ToolContext, input: z.infer<S>) => Promise<string>
}

function def<S extends z.ZodTypeAny>(d: ToolDef<S>): ToolDef {
  return d as unknown as ToolDef
}

const str = (description: string): Record<string, unknown> => ({ type: 'string', description })
const obj = (properties: Record<string, unknown>, required: string[]): Record<string, unknown> => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false
})

/** Resolves a path inside the teammate's folder and refuses anything that escapes it. */
export function safePath(root: string, p: string): string {
  const target = resolve(root, p)
  const rel = relative(root, target)
  if (rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel)) {
    throw new Error('Path is outside this teammate\'s folder.')
  }
  return target
}

const needGithub = (ctx: ToolContext): GitHubService => {
  const g = ctx.github()
  if (!g) throw new Error('GitHub is not connected. Add a GitHub token in Settings → Connectors.')
  return g
}

const needMemory = (ctx: ToolContext): MemoryBackend => {
  const m = ctx.memory()
  if (!m) throw new Error('Memory is not available yet.')
  return m
}

/** The path with the given extension, replacing any other. */
const withExt = (p: string, e: string): string => (p.toLowerCase().endsWith(`.${e}`) ? p : `${p.replace(/\.[a-z0-9]+$/i, '')}.${e}`)

export const TOOLS: ToolDef[] = [
  def({
    name: 'remember',
    description: 'Save a durable fact, preference or rule to your long-term memory so you can use it in later tasks.',
    group: 'Memory',
    risky: false,
    schema: z.object({ fact: z.string().min(1) }),
    parameters: obj({ fact: str('The fact to remember, written as a full sentence.') }, ['fact']),
    summarize: (i) => `Remember: ${truncate(i.fact, 120)}`,
    run: async (ctx, i) => {
      const items = await needMemory(ctx).add(ctx.teammate.id, i.fact)
      return items.length ? `Saved ${items.length} memory item(s).` : 'Nothing new to save; it was already known.'
    }
  }),
  def({
    name: 'recall',
    description: 'Search your long-term memory for facts, preferences and past decisions related to a query.',
    group: 'Memory',
    risky: false,
    schema: z.object({ query: z.string().min(1) }),
    parameters: obj({ query: str('What to look for.') }, ['query']),
    summarize: (i) => `Recall: ${i.query}`,
    run: async (ctx, i) => {
      const hits = await needMemory(ctx).search(ctx.teammate.id, i.query, 8)
      return hits.length ? hits.map((h) => `- ${h.memory}`).join('\n') : 'No related memories.'
    }
  }),
  def({
    name: 'search_knowledge',
    description: 'Search the team knowledge base (documents added in Teamly) for passages relevant to a question.',
    group: 'Knowledge',
    risky: false,
    schema: z.object({ query: z.string().min(1) }),
    parameters: obj({ query: str('The question or keywords.') }, ['query']),
    summarize: (i) => `Search knowledge: ${i.query}`,
    run: async (ctx, i) => {
      if (!ctx.knowledge) return 'The knowledge base is not ready.'
      const hits = await ctx.knowledge.search(i.query, 5)
      if (!hits.length) return 'No matching passages.'
      return hits.map((h, n) => `[${n + 1}] ${h.title} (score ${h.score.toFixed(2)})\n${h.text}`).join('\n\n')
    }
  }),
  def({
    name: 'list_files',
    description: 'List files in your working folder (or a subfolder of it).',
    group: 'Files',
    risky: false,
    schema: z.object({ path: z.string().optional() }),
    parameters: obj({ path: str('Subfolder, relative to your working folder. Optional.') }, []),
    summarize: (i) => `List files in ${i.path || '/'}`,
    run: async (ctx, i) => {
      const dir = safePath(ctx.filesDir, i.path || '.')
      await mkdir(dir, { recursive: true })
      const entries = await readdir(dir, { withFileTypes: true })
      return entries.length ? entries.map((e) => (e.isDirectory() ? `${e.name}/` : e.name)).join('\n') : '(empty)'
    }
  }),
  def({
    name: 'read_file',
    description:
      'Read a file from your working folder. Text files come back as they are; PDF, Word (.docx), Excel (.xlsx/.csv) and PowerPoint (.pptx) files come back as their text, with tables and page or slide breaks.',
    group: 'Files',
    risky: false,
    schema: z.object({ path: z.string().min(1) }),
    parameters: obj({ path: str('File path relative to your working folder.') }, ['path']),
    summarize: (i) => `Read ${i.path}`,
    run: async (ctx, i) => {
      const p = safePath(ctx.filesDir, i.path)
      const e = extname(p).slice(1).toLowerCase()
      if (['pdf', 'docx', 'odt', 'xlsx', 'pptx'].includes(e)) return truncate(await readDocumentText(p), 60_000)
      const buf = await readFile(p)
      if (buf.subarray(0, 8000).includes(0)) return `${i.path} is a binary file (${Math.round(buf.length / 1024)} KB) and cannot be shown as text. convert_file can turn many formats into readable ones.`
      return truncate(buf.toString('utf8'), 60_000)
    }
  }),
  def({
    name: 'write_file',
    description:
      'Create or overwrite any file in your working folder: text, Markdown, HTML, CSV, JSON, SVG, code, calendar (.ics) and so on. For binary files, pass the bytes as base64 and set encoding to "base64". For PowerPoint, Word, Excel and PDF use the create_* tools instead.',
    group: 'Files',
    risky: false,
    schema: z.object({ path: z.string().min(1), content: z.string(), encoding: z.enum(['utf8', 'base64']).optional() }),
    parameters: obj(
      {
        path: str('File path relative to your working folder.'),
        content: str('Full file contents (base64 when encoding is base64).'),
        encoding: { type: 'string', enum: ['utf8', 'base64'], description: 'Default utf8.' }
      },
      ['path', 'content']
    ),
    summarize: (i) => `Write ${i.path} (${i.content.length} chars)`,
    run: async (ctx, i) => {
      const p = safePath(ctx.filesDir, i.path)
      await mkdir(dirname(p), { recursive: true })
      if (i.encoding === 'base64') await writeFile(p, Buffer.from(i.content, 'base64'))
      else await writeFile(p, i.content, 'utf8')
      return `Wrote ${i.path}. Full path: ${p}`
    }
  }),
  def({
    name: 'create_document',
    description:
      'Make a Word document (.docx) in your working folder from Markdown: headings, bold/italic, bullet and numbered lists, tables, links, quotes, code and images. Opens in Word and Google Docs. Nothing needs installing.',
    group: 'Documents',
    risky: false,
    schema: z.object({ path: z.string().min(1), title: z.string().optional(), subtitle: z.string().optional(), markdown: z.string().min(1) }),
    parameters: obj(
      {
        path: str('File name relative to your working folder, ending in .docx, e.g. "letters/offer.docx".'),
        title: str('Document title, shown at the top unless the Markdown starts with its own # heading. Optional.'),
        subtitle: str('Line under the title. Optional.'),
        markdown: str('The document body in Markdown. Images can be PNG/JPEG files in your working folder or https URLs.')
      },
      ['path', 'markdown']
    ),
    summarize: (i) => `Make the Word document ${i.path}`,
    run: async (ctx, i) => {
      const file = withExt(i.path, 'docx')
      const p = safePath(ctx.filesDir, file)
      const doc = await buildWordDocument(i, imageLoader((src) => safePath(ctx.filesDir, src), ctx.fetch))
      await mkdir(dirname(p), { recursive: true })
      const out = await writeDeliverable(p, doc.data)
      return [`Made ${file}; it is saved and complete. Full path: ${out.path}.${out.note}`, ...doc.warnings].join('\n')
    }
  }),
  def({
    name: 'create_spreadsheet',
    description:
      'Make an Excel workbook (.xlsx) in your working folder with one or more sheets. Cells can hold text, numbers, true/false or formulas (text starting with "="). The first row is a styled, frozen, filterable header unless header is false. Nothing needs installing.',
    group: 'Documents',
    risky: false,
    schema: z.object({
      path: z.string().min(1),
      sheets: z.preprocess(
        (v) => {
          if (typeof v !== 'string') return v
          try {
            return JSON.parse(v)
          } catch {
            return v
          }
        },
        z
          .array(
            z.object({
              name: z.string().default('Sheet1'),
              rows: z.array(z.array(z.union([z.string(), z.number(), z.boolean(), z.null()]))),
              header: z.boolean().optional(),
              formats: z.record(z.string(), z.string()).optional(),
              widths: z.array(z.number()).optional()
            })
          )
          .min(1)
      )
    }),
    parameters: obj(
      {
        path: str('File name relative to your working folder, ending in .xlsx.'),
        sheets: {
          type: 'array',
          description: 'The sheets, in order.',
          items: {
            type: 'object',
            properties: {
              name: str('Sheet name.'),
              rows: { type: 'array', description: 'Rows of cells. Formulas start with "=", e.g. "=SUM(B2:B10)".', items: { type: 'array', items: { type: ['string', 'number', 'boolean', 'null'] } } },
              header: { type: 'boolean', description: 'Treat the first row as a header. Default true.' },
              formats: { type: 'object', description: 'Number formats by column letter, e.g. {"C": "#,##0.00", "D": "0%", "E": "yyyy-mm-dd"}.', additionalProperties: { type: 'string' } },
              widths: { type: 'array', items: { type: 'number' }, description: 'Column widths in characters. Optional; sized to fit by default.' }
            },
            required: ['name', 'rows']
          }
        }
      },
      ['path', 'sheets']
    ),
    summarize: (i) => `Make the spreadsheet ${i.path}`,
    run: async (ctx, i) => {
      const file = withExt(i.path, 'xlsx')
      const p = safePath(ctx.filesDir, file)
      const book = await buildSpreadsheet(i.sheets)
      await mkdir(dirname(p), { recursive: true })
      const out = await writeDeliverable(p, book.data)
      return `Made ${file}: ${book.summary}. It is saved and complete. Full path: ${out.path}.${out.note}`
    }
  }),
  def({
    name: 'convert_file',
    description:
      'Convert a file in your working folder to another format, chosen by the output extension: PDF ↔ Word, Word/Excel/PowerPoint → PDF, Excel ↔ CSV/JSON, Markdown/HTML/text → PDF or Word, images → PDF, HTML/SVG → PNG, and more. Uses Microsoft Office or LibreOffice when installed for an exact layout; otherwise converts the text and structure itself.',
    group: 'Documents',
    risky: false,
    schema: z.object({ input: z.string().min(1), output: z.string().min(1) }),
    parameters: obj(
      {
        input: str('The file to convert, relative to your working folder (attachments are in uploads/).'),
        output: str('The new file, relative to your working folder, e.g. "report.docx". Its extension sets the format.')
      },
      ['input', 'output']
    ),
    summarize: (i) => `Convert ${i.input} to ${i.output}`,
    run: async (ctx, i) => {
      const src = safePath(ctx.filesDir, i.input)
      const dest = safePath(ctx.filesDir, i.output)
      await mkdir(dirname(dest), { recursive: true })
      const r = await convertFile(src, dest, {
        renderPdf: ctx.renderPdf ?? null,
        renderImage: ctx.renderImage ?? null,
        loadImage: imageLoader((s) => safePath(dirname(src), s), ctx.fetch),
        useOfficeApps: ctx.useOfficeApps
      })
      const note = r.exact ? '' : ' The text and structure are kept, but the original layout may differ; installing LibreOffice (free) gives exact conversions.'
      return `Converted ${i.input} to ${i.output} using ${r.method}.${note} Full path: ${dest}`
    }
  }),
  def({
    name: 'create_presentation',
    description:
      'Make a PowerPoint deck (.pptx) in your working folder, ready to open in PowerPoint, Keynote or Google Slides. Nothing needs installing. A title slide is added from title and subtitle; then give each slide a layout and its content. Put the whole deck in ONE call: each call writes the complete file. Only for a very long deck, add more slides afterwards with append: true. Use this rather than writing a script.',
    group: 'Documents',
    risky: false,
    schema: z.object({
      path: z.string().min(1),
      title: z.string().min(1),
      subtitle: z.string().optional(),
      theme: z.enum(['light', 'dark', 'bold']).optional(),
      accent: z.string().optional(),
      append: z.boolean().optional(),
      slides: z.preprocess(
        // Some models send the list as a JSON string.
        (v) => {
          if (typeof v !== 'string') return v
          try {
            return JSON.parse(v)
          } catch {
            return v
          }
        },
        z.array(
          z.object({
            layout: z.enum(['title', 'section', 'bullets', 'two_columns', 'quote', 'table', 'stats', 'image']).optional(),
            title: z.string().optional(),
            subtitle: z.string().optional(),
            bullets: z.array(z.string()).optional(),
            text: z.string().optional(),
            left: z.object({ heading: z.string().optional(), bullets: z.array(z.string()).optional() }).optional(),
            right: z.object({ heading: z.string().optional(), bullets: z.array(z.string()).optional() }).optional(),
            quote: z.string().optional(),
            attribution: z.string().optional(),
            table: z.array(z.array(z.coerce.string())).optional(),
            stats: z.array(z.object({ value: z.coerce.string(), label: z.string() })).optional(),
            image: z.string().optional(),
            caption: z.string().optional(),
            notes: z.string().optional()
          })
        )
        .min(1)
      )
    }),
    parameters: obj(
      {
        path: str('File name relative to your working folder, ending in .pptx, e.g. "decks/q3-review.pptx".'),
        title: str('Deck title, shown on the title slide.'),
        subtitle: str('Line under the title on the title slide. Optional.'),
        theme: { type: 'string', enum: ['light', 'dark', 'bold'], description: 'Look of the deck. Default light.' },
        accent: str('Accent colour as hex, e.g. "#0F766E". Optional.'),
        append: { type: 'boolean', description: 'Add these slides to the end of the deck you already made at this path, instead of replacing it. Default false.' },
        slides: {
          type: 'array',
          description: 'The slides after the title slide, in order. Keep each to one idea: about 3 to 6 short bullets.',
          items: {
            type: 'object',
            properties: {
              layout: {
                type: 'string',
                enum: ['title', 'section', 'bullets', 'two_columns', 'quote', 'table', 'stats', 'image'],
                description: 'bullets (default): title + bullets and/or text. section: a divider. two_columns: left and right. quote: quote + attribution. table: first row is the header. stats: 2-4 big numbers. image: a picture, with optional bullets beside it.'
              },
              title: str('Slide title.'),
              subtitle: str('Optional line under the title.'),
              bullets: { type: 'array', items: { type: 'string' } },
              text: str('A short paragraph.'),
              left: { type: 'object', properties: { heading: { type: 'string' }, bullets: { type: 'array', items: { type: 'string' } } } },
              right: { type: 'object', properties: { heading: { type: 'string' }, bullets: { type: 'array', items: { type: 'string' } } } },
              quote: { type: 'string' },
              attribution: { type: 'string' },
              table: { type: 'array', items: { type: 'array', items: { type: 'string' } }, description: 'Rows of cells; the first row is the header.' },
              stats: { type: 'array', items: { type: 'object', properties: { value: { type: 'string' }, label: { type: 'string' } }, required: ['value', 'label'] } },
              image: str('An image file in your working folder, or an https URL.'),
              caption: { type: 'string' },
              notes: str('Speaker notes.')
            }
          }
        }
      },
      ['path', 'title', 'slides']
    ),
    summarize: (i) => `${i.append ? 'Add slides to' : 'Make'} the presentation ${i.path} (${i.slides.length}${i.append ? ' more' : ' + title'} slides)`,
    run: async (ctx, i) => {
      const file = i.path.toLowerCase().endsWith('.pptx') ? i.path : `${i.path.replace(/\.[a-z0-9]+$/i, '')}.pptx`
      const p = safePath(ctx.filesDir, file)
      const prev = decks.get(p)
      if (i.append && !prev) throw new Error(`There is no deck at ${file} to add to. Make it first, with all its slides, without append.`)
      const { append, ...spec } = i
      const full: typeof spec = append && prev ? { ...prev, slides: [...prev.slides, ...i.slides] } : spec
      const deck = await buildPresentation(full, imageLoader((src) => safePath(ctx.filesDir, src), ctx.fetch))
      const out = await writeDeliverable(p, deck.data)
      decks.set(p, full)
      const titles = full.slides.map((s, n) => `${n + 2}. ${s.title ?? s.layout ?? 'slide'}`).join('; ')
      return [
        `Made ${file}: ${deck.slides} slides (1. title; ${titles}). It is saved. Full path: ${out.path}.${out.note}`,
        'The deck is complete. Do not call create_presentation for it again unless the person asks for changes: tell them it is ready.',
        ...deck.warnings
      ].join('\n')
    }
  }),
  def({
    name: 'create_pdf',
    description:
      'Make a PDF document in your working folder from Markdown (headings, lists, tables, links, images, code). Nothing needs installing. Use it for reports, briefs, letters, invoices and handouts. Use this rather than writing a script.',
    group: 'Documents',
    risky: false,
    schema: z.object({ path: z.string().min(1), title: z.string().optional(), subtitle: z.string().optional(), markdown: z.string().optional(), html: z.string().optional() }).refine((v) => v.markdown || v.html, {
      message: 'Give markdown (or html).'
    }),
    parameters: obj(
      {
        path: str('File name relative to your working folder, ending in .pdf, e.g. "reports/weekly.pdf".'),
        title: str('Document title, printed at the top unless the content starts with its own # heading. Optional.'),
        subtitle: str('Line under the title. Optional.'),
        markdown: str('The document body in Markdown. Images can be files in your working folder or https URLs.'),
        html: str('Instead of markdown: an HTML body, for layouts Markdown cannot express. Inline <style> is allowed; scripts are not run.')
      },
      ['path']
    ),
    summarize: (i) => `Make the PDF ${i.path}`,
    run: async (ctx, i) => {
      if (!ctx.renderPdf) throw new Error('Making PDFs needs the Teamly desktop app.')
      const file = i.path.toLowerCase().endsWith('.pdf') ? i.path : `${i.path.replace(/\.[a-z0-9]+$/i, '')}.pdf`
      const p = safePath(ctx.filesDir, file)
      await mkdir(dirname(p), { recursive: true })
      const html = documentHtml({ ...i, baseHref: pathToFileURL(ctx.filesDir + sep).href })
      const data = await ctx.renderPdf(html)
      const out = await writeDeliverable(p, data)
      return `Made ${file} (${Math.max(1, Math.round(data.length / 1024))} KB). It is saved and complete. Full path: ${out.path}.${out.note}`
    }
  }),
  def({
    name: 'run_command',
    description:
      'Run a shell command in your working folder (PowerShell on Windows, sh on macOS/Linux) and get its output. Use it to build, test, run scripts, use git and other CLI tools. Avoid interactive commands.',
    group: 'Shell',
    risky: false,
    schema: z.object({ command: z.string().min(1), timeout_seconds: z.number().int().min(1).max(600).optional() }),
    parameters: obj(
      {
        command: str('The command to run.'),
        timeout_seconds: { type: 'integer', description: 'Stop after this many seconds (default 120, max 600).' }
      },
      ['command']
    ),
    summarize: (i) => `Run: ${truncate(i.command, 160)}`,
    riskReason: (i) => {
      const hits = detectRisk(i.command)
      return hits.length ? hits.map((h) => h.label).join('; ') : null
    },
    run: async (ctx, i) => {
      await mkdir(ctx.filesDir, { recursive: true })
      const r = await runCommand(i.command, ctx.filesDir, i.timeout_seconds ?? 120)
      const head = r.timedOut ? `Timed out after ${i.timeout_seconds ?? 120}s.` : `Exit code ${r.code ?? 'unknown'}.`
      return `${head}
${r.output || '(no output)'}`
    }
  }),
  def({
    name: 'fetch_url',
    description: 'Fetch a web page or API URL (GET) and return its text.',
    group: 'Web',
    risky: false,
    schema: z.object({ url: z.string().url() }),
    parameters: obj({ url: str('An http(s) URL.') }, ['url']),
    summarize: (i) => `Fetch ${i.url}`,
    run: async (ctx, i) => {
      if (!/^https?:\/\//.test(i.url)) throw new Error('Only http and https URLs are allowed.')
      const res = await ctx.fetch(i.url, { headers: { 'user-agent': 'Teamly-desktop' } })
      const text = await res.text()
      const plain = text.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
      return `HTTP ${res.status}\n${truncate(plain, 30_000)}`
    }
  }),
  def({
    name: 'replay_recording',
    description:
      'Replay a browser routine the person recorded in Teamly (logging in somewhere, filling a form, exporting a report). Pass values for its {{placeholders}}. Returns the text of the page it ends on.',
    group: 'Browser',
    risky: false,
    schema: z.object({ name: z.string().min(1), values: z.record(z.string(), z.string()).optional() }),
    parameters: obj(
      {
        name: str('The recording name, exactly as listed.'),
        values: { type: 'object', description: 'Values for the recording’s {{placeholders}}, by name.', additionalProperties: { type: 'string' } }
      },
      ['name']
    ),
    summarize: (i) => `Replay the browser recording "${i.name}"`,
    riskReason: (i, ctx) => {
      const rec = findRecording(ctx, i.name)
      if (!rec) return null
      const hit = rec.steps.find((s) => s.kind === 'click' && RISKY_CLICK.test(`${s.label ?? ''} ${s.selector ?? ''}`))
      return hit ? `It clicks "${hit.label || hit.selector}", which may send, pay for or delete something.` : null
    },
    run: async (ctx, i) => {
      if (!ctx.replay) throw new Error('Replaying recordings needs the Teamly desktop app.')
      const rec = findRecording(ctx, i.name)
      if (!rec) throw new Error(`No recording named "${i.name}". Recordings: ${(ctx.recordings?.() ?? []).map((r) => r.name).join(', ') || 'none yet'}.`)
      const missing = placeholders(rec).filter((p) => !(i.values ?? {})[p])
      if (missing.length) throw new Error(`Give values for: ${missing.join(', ')}.`)
      return truncate(await ctx.replay(rec, i.values ?? {}), 30_000)
    }
  }),
  def({
    name: 'github_list_issues',
    description: 'List issues and pull requests in a GitHub repository.',
    group: 'GitHub',
    risky: false,
    schema: z.object({ repo: z.string(), state: z.enum(['open', 'closed', 'all']).optional() }),
    parameters: obj({ repo: str('owner/name'), state: { type: 'string', enum: ['open', 'closed', 'all'] } }, ['repo']),
    summarize: (i) => `List ${i.state ?? 'open'} issues in ${i.repo}`,
    run: async (ctx, i) => JSON.stringify(await needGithub(ctx).listIssues(i.repo, i.state ?? 'open'), null, 1)
  }),
  def({
    name: 'github_get_issue',
    description: 'Read one GitHub issue or pull request with its comments.',
    group: 'GitHub',
    risky: false,
    schema: z.object({ repo: z.string(), number: z.number().int() }),
    parameters: obj({ repo: str('owner/name'), number: { type: 'integer' } }, ['repo', 'number']),
    summarize: (i) => `Read ${i.repo}#${i.number}`,
    run: async (ctx, i) => JSON.stringify(await needGithub(ctx).getIssue(i.repo, i.number), null, 1)
  }),
  def({
    name: 'github_read_file',
    description: 'Read a file (or list a folder) from a GitHub repository.',
    group: 'GitHub',
    risky: false,
    schema: z.object({ repo: z.string(), path: z.string(), ref: z.string().optional() }),
    parameters: obj({ repo: str('owner/name'), path: str('Path in the repo; empty string for the root.'), ref: str('Branch or commit. Optional.') }, ['repo', 'path']),
    summarize: (i) => `Read ${i.repo}/${i.path}`,
    run: async (ctx, i) => truncate(await needGithub(ctx).readFile(i.repo, i.path, i.ref), 60_000)
  }),
  def({
    name: 'github_create_issue',
    description: 'Open a new issue in a GitHub repository.',
    group: 'GitHub',
    risky: true,
    schema: z.object({ repo: z.string(), title: z.string().min(1), body: z.string() }),
    parameters: obj({ repo: str('owner/name'), title: str('Issue title'), body: str('Issue body in Markdown') }, ['repo', 'title', 'body']),
    summarize: (i) => `Open issue in ${i.repo}: "${truncate(i.title, 80)}"`,
    run: async (ctx, i) => `Created ${await needGithub(ctx).createIssue(i.repo, i.title, i.body)}`
  }),
  def({
    name: 'github_comment',
    description: 'Post a comment on a GitHub issue or pull request.',
    group: 'GitHub',
    risky: true,
    schema: z.object({ repo: z.string(), number: z.number().int(), body: z.string().min(1) }),
    parameters: obj({ repo: str('owner/name'), number: { type: 'integer' }, body: str('Comment in Markdown') }, ['repo', 'number', 'body']),
    summarize: (i) => `Comment on ${i.repo}#${i.number}: "${truncate(i.body, 80)}"`,
    run: async (ctx, i) => `Commented: ${await needGithub(ctx).comment(i.repo, i.number, i.body)}`
  }),
  def({
    name: 'github_open_pull_request',
    description: 'Create a new branch with the given file changes and open a pull request against the default branch.',
    group: 'GitHub',
    risky: true,
    schema: z.object({
      repo: z.string(),
      branch: z.string().min(1),
      title: z.string().min(1),
      body: z.string(),
      files: z.array(z.object({ path: z.string().min(1), content: z.string() })).min(1)
    }),
    parameters: obj(
      {
        repo: str('owner/name'),
        branch: str('New branch name, e.g. teamly/fix-typo'),
        title: str('PR title'),
        body: str('PR description in Markdown'),
        files: {
          type: 'array',
          items: obj({ path: str('File path in the repo'), content: str('Full new file contents') }, ['path', 'content'])
        }
      },
      ['repo', 'branch', 'title', 'body', 'files']
    ),
    summarize: (i) => `Open PR in ${i.repo} from ${i.branch}: "${truncate(i.title, 80)}" (${i.files.length} file(s))`,
    run: async (ctx, i) => `Opened ${await needGithub(ctx).openPullRequest(i.repo, i.branch, i.title, i.body, i.files)}`
  }),
  def({
    name: 'slack_post_message',
    description: 'Post a message to a Slack channel (or a thread in it).',
    group: 'Slack',
    risky: true,
    schema: z.object({ channel: z.string().min(1), text: z.string().min(1), thread_ts: z.string().optional() }),
    parameters: obj({ channel: str('Channel ID, e.g. C0123456'), text: str('Message text (Slack mrkdwn)'), thread_ts: str('Thread timestamp to reply in. Optional.') }, ['channel', 'text']),
    summarize: (i) => `Post to Slack ${i.channel}: "${truncate(i.text, 80)}"`,
    run: async (ctx, i) => {
      if (!ctx.slackPost) throw new Error('Slack is not connected. Add Slack tokens in Settings → Connectors.')
      return `Posted message ${await ctx.slackPost(i.channel, i.text, i.thread_ts)}`
    }
  })
]

export const TOOL_MAP = new Map(TOOLS.map((t) => [t.name, t]))

/** Clicks on these words make a replay wait for approval (when the teammate's risk check is on). */
const RISKY_CLICK = /\b(send|submit|pay|buy|order|purchase|delete|remove|confirm|transfer|publish|post)\b/i

function findRecording(ctx: ToolContext, name: string): Recording | undefined {
  const n = name.trim().toLowerCase()
  return (ctx.recordings?.() ?? []).find((r) => r.name.toLowerCase() === n)
}

/** Placeholder names used in a recording, like {{email}}. */
export function placeholders(rec: Pick<Recording, 'steps' | 'startUrl'>): string[] {
  const text = [rec.startUrl, ...rec.steps.flatMap((s) => [s.value ?? '', s.url ?? ''])].join(' ')
  return [...new Set([...text.matchAll(/\{\{\s*([\w-]+)\s*\}\}/g)].map((m) => m[1]))]
}

export const toolInfo = (): ToolInfo[] =>
  TOOLS.map((t) => ({ name: t.name, description: t.description, group: t.group, risky: t.risky }))

export const DEFAULT_TOOLS = TOOLS.map((t) => t.name)
export const DEFAULT_APPROVAL_TOOLS = TOOLS.filter((t) => t.risky).map((t) => t.name)

export const filesDirFor = (workspaceDir: string, teammateId: string): string => join(workspaceDir, 'teammates', teammateId, 'files')
