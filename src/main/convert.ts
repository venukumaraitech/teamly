import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, extname, join } from 'node:path'
import ExcelJS from 'exceljs'
import JSZip from 'jszip'
import mammoth from 'mammoth'
import { marked } from 'marked'
import { documentHtml, type ImageLoader } from './documents'
import { buildSpreadsheet, buildWordDocument, type CellValue } from './office'

/**
 * Reads and converts documents. Office apps on the machine (Microsoft Office on Windows, or LibreOffice anywhere)
 * are used when present because they keep the exact layout; otherwise built-in converters keep text and structure.
 */

export interface ConvertDeps {
  renderPdf: ((html: string) => Promise<Buffer>) | null
  renderImage?: ((html: string) => Promise<Buffer>) | null
  loadImage: ImageLoader
  /** Set false to skip Office/LibreOffice (tests). */
  useOfficeApps?: boolean
}

const ext = (p: string): string => extname(p).slice(1).toLowerCase()
const TEXT_EXT = new Set(['txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'html', 'htm', 'xml', 'yaml', 'yml', 'log', 'ini', 'toml', 'svg', 'js', 'ts', 'py', 'css', 'sql', 'sh', 'ps1'])
export const READABLE = ['pdf', 'docx', 'xlsx', 'pptx', 'odt', ...TEXT_EXT]

// ---------- reading ----------

interface PdfLine {
  text: string
  /** Font height in points. */
  size: number
  bold: boolean
}

/** Each page as lines of text with their font size, rebuilt from the text items' positions. */
async function pdfLines(buf: Buffer): Promise<PdfLine[][]> {
  const { getDocumentProxy } = await import('unpdf')
  const pdf = await getDocumentProxy(new Uint8Array(buf))
  const pages: PdfLine[][] = []
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n)
    const content = await page.getTextContent()
    const styles = content.styles as Record<string, { fontFamily?: string }>
    const lines: PdfLine[] = []
    let cur: { parts: string[]; size: number; bold: boolean; y: number } | null = null
    const end = (): void => {
      if (cur) {
        const text = cur.parts.join('').replace(/\s+/g, ' ').trim()
        if (text) lines.push({ text, size: Math.round(cur.size * 10) / 10, bold: cur.bold })
      }
      cur = null
    }
    for (const item of content.items as { str?: string; transform: number[]; height: number; fontName: string; hasEOL?: boolean }[]) {
      if (typeof item.str !== 'string') continue
      const y = item.transform[5]
      const size = Math.abs(item.transform[3]) || item.height
      const bold = /bold|black|heavy|semibold/i.test(`${item.fontName} ${styles[item.fontName]?.fontFamily ?? ''}`)
      if (cur && Math.abs(cur.y - y) > Math.max(2, size * 0.5)) end()
      if (!cur) cur = { parts: [], size, bold, y }
      cur.parts.push(item.str)
      if (item.str.trim()) {
        cur.size = Math.max(cur.size, size)
        cur.bold = cur.bold && bold ? true : cur.parts.join('').trim() === item.str.trim() ? bold : cur.bold && bold
      }
      if (item.hasEOL) end()
    }
    end()
    pages.push(lines)
  }
  return pages
}

async function pdfPages(buf: Buffer): Promise<string[]> {
  return (await pdfLines(buf)).map((lines) => lines.map((l) => l.text).join('\n'))
}

async function pptxSlides(buf: Buffer): Promise<string[]> {
  const zip = await JSZip.loadAsync(buf)
  const names = Object.keys(zip.files)
    .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a, b) => Number(a.match(/(\d+)\.xml$/)![1]) - Number(b.match(/(\d+)\.xml$/)![1]))
  const out: string[] = []
  for (const n of names) {
    const xml = await zip.file(n)!.async('string')
    const paras = [...xml.matchAll(/<a:p>([\s\S]*?)<\/a:p>/g)]
      .map((p) => [...p[1].matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((t) => t[1]).join(''))
      .map((s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'"))
      .filter((s) => s.trim())
    out.push(paras.join('\n'))
  }
  return out
}

async function sheets(file: string, buf: Buffer): Promise<{ name: string; rows: CellValue[][] }[]> {
  if (ext(file) === 'csv' || ext(file) === 'tsv') return [{ name: basename(file, extname(file)), rows: parseCsv(buf.toString('utf8'), ext(file) === 'tsv' ? '\t' : undefined) }]
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buf as unknown as ArrayBuffer)
  return wb.worksheets.map((ws) => {
    const rows: CellValue[][] = []
    ws.eachRow({ includeEmpty: false }, (row) => {
      const vals = (row.values as unknown[]).slice(1).map((v): CellValue => {
        if (v == null) return null
        if (v instanceof Date) return v.toISOString().slice(0, 10)
        if (typeof v === 'object') {
          const o = v as { result?: unknown; text?: unknown; richText?: { text: string }[]; hyperlink?: string }
          if (o.richText) return o.richText.map((r) => r.text).join('')
          if (o.result !== undefined) return o.result as CellValue
          if (o.text !== undefined) return String(o.text)
          return JSON.stringify(v)
        }
        return v as CellValue
      })
      rows.push(vals)
    })
    return { name: ws.name, rows }
  })
}

export function parseCsv(text: string, delimiter?: string): string[][] {
  const d = delimiter ?? ((text.split('\n')[0].match(/;/g)?.length ?? 0) > (text.split('\n')[0].match(/,/g)?.length ?? 0) ? ';' : ',')
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (c === '"') q = false
      else cell += c
    } else if (c === '"') q = true
    else if (c === d) {
      row.push(cell)
      cell = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += c
  }
  if (cell || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows.filter((r) => r.some((c) => c !== ''))
}

const csvOf = (rows: CellValue[][]): string =>
  rows.map((r) => r.map((v) => (v == null ? '' : /[",\n\r]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v))).join(',')).join('\r\n') + '\r\n'

const mdTable = (rows: CellValue[][]): string => {
  if (!rows.length) return '(empty)'
  const cols = Math.max(...rows.map((r) => r.length))
  const cell = (v: CellValue | undefined): string => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ')
  const line = (r: CellValue[]): string => `| ${Array.from({ length: cols }, (_, i) => cell(r[i])).join(' | ')} |`
  return [line(rows[0]), `|${' --- |'.repeat(cols)}`, ...rows.slice(1).map(line)].join('\n')
}

/** Text of any readable file: documents become plain text or Markdown, sheets become tables. */
export async function readDocumentText(file: string): Promise<string> {
  const e = ext(file)
  const buf = await readFile(file)
  if (e === 'pdf') {
    const pages = await pdfPages(buf)
    const text = pages.map((p, i) => `--- Page ${i + 1} ---\n${p}`).join('\n\n')
    return pages.join('').trim() ? text : 'This PDF has no text layer (it is probably scanned images), so its text cannot be read.'
  }
  if (e === 'docx' || e === 'odt') return (await mammoth.extractRawText({ buffer: buf })).value
  if (e === 'pptx') return (await pptxSlides(buf)).map((s, i) => `--- Slide ${i + 1} ---\n${s}`).join('\n\n')
  if (e === 'xlsx' || e === 'csv' || e === 'tsv') return (await sheets(file, buf)).map((s) => `## Sheet: ${s.name}\n${mdTable(s.rows.slice(0, 500))}${s.rows.length > 500 ? `\n(${s.rows.length - 500} more rows)` : ''}`).join('\n\n')
  return buf.toString('utf8')
}

// ---------- office apps ----------

interface OfficeApps {
  word: boolean
  excel: boolean
  powerpoint: boolean
  soffice: string | null
}
let appsCache: Promise<OfficeApps> | null = null

function run(cmd: string, args: string[], env: Record<string, string>, timeoutMs: number): Promise<{ code: number | null; out: string }> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { env: { ...process.env, ...env }, windowsHide: true })
    let out = ''
    child.stdout.on('data', (d) => (out += d))
    child.stderr.on('data', (d) => (out += d))
    const timer = setTimeout(() => child.kill(), timeoutMs)
    child.on('error', (e) => {
      clearTimeout(timer)
      resolve({ code: -1, out: String(e) })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({ code, out })
    })
  })
}

const ps = (script: string, env: Record<string, string>, timeoutMs = 120_000) =>
  run('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], env, timeoutMs)

export function officeApps(): Promise<OfficeApps> {
  appsCache ??= (async () => {
    const candidates =
      process.platform === 'win32'
        ? ['C:\\Program Files\\LibreOffice\\program\\soffice.exe', 'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe']
        : process.platform === 'darwin'
          ? ['/Applications/LibreOffice.app/Contents/MacOS/soffice']
          : ['/usr/bin/soffice', '/usr/local/bin/soffice', '/usr/bin/libreoffice', '/snap/bin/libreoffice']
    const soffice = candidates.find((p) => existsSync(p)) ?? null
    if (process.platform !== 'win32') return { word: false, excel: false, powerpoint: false, soffice }
    const r = await ps(
      "'Word','Excel','PowerPoint' | ForEach-Object { if (Test-Path \"Registry::HKEY_CLASSES_ROOT\\$_.Application\\CLSID\") { $_ } }",
      {},
      20_000
    )
    return { word: /Word/.test(r.out), excel: /Excel/.test(r.out), powerpoint: /PowerPoint/.test(r.out), soffice }
  })()
  return appsCache
}

// Word asks "convert this PDF?" in a dialog that no script can answer, so PDFs go to LibreOffice or the built-in converter.
const WORD_IN = ['doc', 'docx', 'rtf', 'odt', 'txt', 'html', 'htm']
const WORD_OUT: Record<string, number> = { pdf: 17, docx: 16, doc: 0, rtf: 6, txt: 2, html: 10, htm: 10, odt: 23 }
const EXCEL_IN = ['xls', 'xlsx', 'csv', 'ods']
const EXCEL_OUT: Record<string, number> = { xlsx: 51, xls: 56, csv: 6, ods: 60 }
const PPT_IN = ['ppt', 'pptx', 'odp']
const PPT_OUT: Record<string, number> = { pdf: 32, pptx: 24, ppt: 1, odp: 35 }

/** Converts with an office app. Returns the app's name, or null when none could do it. */
async function convertWithOffice(input: string, output: string): Promise<string | null> {
  const a = ext(input)
  const b = ext(output)
  const apps = await officeApps()
  const env = { TEAMLY_IN: input, TEAMLY_OUT: output }
  if (apps.word && WORD_IN.includes(a) && b in WORD_OUT && a !== b) {
    const r = await ps(
      `$ErrorActionPreference='Stop'; $w = New-Object -ComObject Word.Application; $w.Visible = $false; $w.DisplayAlerts = 0
       try { $d = $w.Documents.Open($env:TEAMLY_IN, $false, $true, $false); $d.SaveAs2($env:TEAMLY_OUT, ${WORD_OUT[b]}); $d.Close(0) } finally { $w.Quit() }`,
      env
    )
    if (existsSync(output)) return 'Microsoft Word'
    if (r.code !== 0 && !apps.soffice) throw new Error(`Microsoft Word could not convert the file: ${r.out.trim().slice(0, 300)}`)
  }
  if (apps.excel && EXCEL_IN.includes(a) && (b in EXCEL_OUT || b === 'pdf') && a !== b) {
    const save = b === 'pdf' ? '$x.ActiveWorkbook.ExportAsFixedFormat(0, $env:TEAMLY_OUT)' : `$x.ActiveWorkbook.SaveAs($env:TEAMLY_OUT, ${EXCEL_OUT[b]})`
    await ps(
      `$ErrorActionPreference='Stop'; $x = New-Object -ComObject Excel.Application; $x.Visible = $false; $x.DisplayAlerts = $false
       try { $null = $x.Workbooks.Open($env:TEAMLY_IN, 0, $true); ${save}; $x.ActiveWorkbook.Close($false) } finally { $x.Quit() }`,
      env
    )
    if (existsSync(output)) return 'Microsoft Excel'
  }
  if (apps.powerpoint && PPT_IN.includes(a) && b in PPT_OUT && a !== b) {
    await ps(
      `$ErrorActionPreference='Stop'; $p = New-Object -ComObject PowerPoint.Application
       try { $d = $p.Presentations.Open($env:TEAMLY_IN, -1, 0, 0); $d.SaveAs($env:TEAMLY_OUT, ${PPT_OUT[b]}); $d.Close() } finally { $p.Quit() }`,
      env
    )
    if (existsSync(output)) return 'Microsoft PowerPoint'
  }
  if (apps.soffice && [...WORD_IN, ...EXCEL_IN, ...PPT_IN].includes(a) && a !== b) {
    const dir = await mkdtemp(join(tmpdir(), 'teamly-conv-'))
    try {
      const args = ['--headless', '--norestore', ...(a === 'pdf' ? ['--infilter=writer_pdf_import'] : []), '--convert-to', b, '--outdir', dir, input]
      await run(apps.soffice, args, {}, 180_000)
      const made = (await readdir(dir)).find((f) => ext(f) === b)
      if (made) {
        await copyFile(join(dir, made), output)
        return 'LibreOffice'
      }
    } finally {
      void rm(dir, { recursive: true, force: true })
    }
  }
  return null
}

// ---------- built-in conversions ----------

const pre = (text: string): string => `<pre style="white-space:pre-wrap;font-family:inherit;background:none;padding:0">${text.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)}</pre>`

/** Markdown for any readable input, used as the middle step of built-in conversions. */
async function asMarkdown(input: string): Promise<string> {
  const a = ext(input)
  const buf = await readFile(input)
  if (a === 'pdf') {
    const pages = await pdfLines(buf)
    const all = pages.flat()
    if (!all.length) throw new Error('This PDF has no text layer (it is probably scanned images), so it cannot be converted without Microsoft Word or LibreOffice.')
    // The most common size is the body text; clearly larger lines are headings.
    const counts = new Map<number, number>()
    for (const l of all) counts.set(l.size, (counts.get(l.size) ?? 0) + l.text.length)
    const body = [...counts.entries()].sort((x, y) => y[1] - x[1])[0][0]
    const big = [...new Set(all.map((l) => l.size).filter((sz) => sz > body * 1.15))].sort((x, y) => y - x)
    return pages.map((lines) => pdfPageMarkdown(lines, body, big)).join('\n\n---\n\n')
  }
  if (a === 'docx' || a === 'odt') {
    const html = (await mammoth.convertToHtml({ buffer: buf })).value
    return htmlToMarkdown(html)
  }
  if (a === 'pptx') return (await pptxSlides(buf)).map((s, i) => { const [t, ...rest] = s.split('\n'); return `## ${t || `Slide ${i + 1}`}\n\n${rest.map((l) => `- ${l}`).join('\n')}` }).join('\n\n')
  if (a === 'xlsx' || a === 'csv' || a === 'tsv') return (await sheets(input, buf)).map((s) => `## ${s.name}\n\n${mdTable(s.rows)}`).join('\n\n')
  if (a === 'html' || a === 'htm') return htmlToMarkdown(buf.toString('utf8'))
  if (a === 'json') return '```json\n' + buf.toString('utf8') + '\n```'
  return buf.toString('utf8')
}

const BULLET = /^([•●▪◦‣\-–*]|\d{1,2}[.)])\s+/

/**
 * Rebuilds structure from a PDF page's lines: larger text becomes headings (by size rank), bullet lines become list
 * items, and wrapped lines join into paragraphs that end at a short last line.
 */
export function pdfPageMarkdown(lines: PdfLine[], body: number, headingSizes: number[]): string {
  const width = Math.max(40, ...lines.filter((l) => l.size === body).map((l) => l.text.length))
  const out: string[] = []
  let para: string[] = []
  const flush = (): void => {
    if (para.length) out.push(para.join(' ').replace(/\s+/g, ' '))
    para = []
  }
  for (const { text: line, size } of lines) {
    const rank = headingSizes.indexOf(size)
    if (rank >= 0) {
      flush()
      const prev = out[out.length - 1] ?? ''
      const level = Math.min(rank + 1, 4)
      // A heading that wrapped onto two lines.
      if (prev.startsWith('#'.repeat(level) + ' ') && !prev.startsWith('#'.repeat(level + 1))) out[out.length - 1] = `${prev} ${line}`
      else out.push(`${'#'.repeat(level)} ${line}`)
      continue
    }
    if (BULLET.test(line)) {
      flush()
      out.push(`${/^\d/.test(line) ? line.match(/^\d+/)![0] + '.' : '-'} ${line.replace(BULLET, '')}`)
      continue
    }
    const last = out[out.length - 1] ?? ''
    // A wrapped bullet continues on the next line without its marker.
    if (!para.length && /^(-|\d+\.) /.test(last) && !/[.!?]$/.test(last) && /^[a-z(]/.test(line)) {
      out[out.length - 1] = `${last} ${line}`
      continue
    }
    para.push(line)
    if (/[.!?:"”)]$/.test(line) && line.length < width * 0.85) flush()
  }
  flush()
  return out.join('\n\n').replace(/\n\n(?=(-|\d+\.) )/g, '\n')
}

/** A small HTML → Markdown pass, enough for Word output: headings, emphasis, lists, links, tables and paragraphs. */
export function htmlToMarkdown(html: string): string {
  let s = html.replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, '')
  s = s.replace(/<table[\s\S]*?<\/table>/gi, (t) => {
    const rows = [...t.matchAll(/<tr[\s\S]*?<\/tr>/gi)].map((r) => [...r[0].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((c) => c[1].replace(/<[^>]+>/g, '').trim()))
    return rows.length ? `\n\n${mdTable(rows)}\n\n` : ''
  })
  s = s
    .replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_, n, t) => `\n\n${'#'.repeat(Number(n))} ${t.replace(/<[^>]+>/g, '').trim()}\n\n`)
    .replace(/<(strong|b)>([\s\S]*?)<\/\1>/gi, '**$2**')
    .replace(/<(em|i)>([\s\S]*?)<\/\1>/gi, '*$2*')
    .replace(/<a [^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, '[$2]($1)')
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, t) => `\n- ${t.replace(/<\/?p[^>]*>/gi, '').trim()}`)
    .replace(/<\/(p|div|ul|ol|blockquote)>/gi, '\n\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<img [^>]*src="([^"]*)"[^>]*>/gi, '![]($1)')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
  return s.replace(/\n{3,}/g, '\n\n').trim()
}

async function asHtmlBody(input: string): Promise<string> {
  const a = ext(input)
  const buf = await readFile(input)
  if (a === 'html' || a === 'htm' || a === 'svg') return buf.toString('utf8')
  if (a === 'docx' || a === 'odt') return (await mammoth.convertToHtml({ buffer: buf })).value
  if (['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(a))
    return `<img src="data:image/${a === 'jpg' ? 'jpeg' : a};base64,${buf.toString('base64')}" style="max-width:100%">`
  if (a === 'txt' || a === 'log' || !READABLE.includes(a)) return pre(buf.toString('utf8'))
  return marked.parse(await asMarkdown(input), { async: false, gfm: true }) as string
}

const IMAGE_OUT = ['png', 'jpg', 'jpeg']

/**
 * Converts input to output (format from the output's extension).
 * Returns how it was done, so the teammate can tell the person what to expect.
 */
export async function convertFile(input: string, output: string, deps: ConvertDeps): Promise<{ method: string; exact: boolean }> {
  const a = ext(input)
  const b = ext(output)
  if (!a || !b) throw new Error('Both files need an extension, like report.pdf.')
  if (a === b || (a === 'htm' && b === 'html')) {
    await copyFile(input, output)
    return { method: 'copied', exact: true }
  }
  if (deps.useOfficeApps !== false) {
    const app = await convertWithOffice(input, output).catch(() => null)
    if (app) return { method: app, exact: true }
  }

  const title = basename(input, extname(input))
  if (b === 'pdf') {
    if (!deps.renderPdf) throw new Error('Making PDFs needs the Teamly desktop app.')
    await writeFile(output, await deps.renderPdf(documentHtml({ title: undefined, html: await asHtmlBody(input) })))
    return { method: 'Teamly (layout simplified)', exact: false }
  }
  if (b === 'docx') {
    const { data } = await buildWordDocument({ markdown: await asMarkdown(input) }, deps.loadImage)
    await writeFile(output, data)
    return { method: 'Teamly (text, headings, lists and tables kept; exact layout not)', exact: false }
  }
  if (b === 'xlsx') {
    let rows: { name: string; rows: CellValue[][] }[]
    if (a === 'json') {
      const data = JSON.parse(await readFile(input, 'utf8'))
      const list: Record<string, unknown>[] = Array.isArray(data) ? data : [data]
      const keys = [...new Set(list.flatMap((o) => Object.keys(o ?? {})))]
      rows = [{ name: title, rows: [keys, ...list.map((o) => keys.map((k) => { const v = o?.[k]; return v == null ? null : typeof v === 'object' ? JSON.stringify(v) : (v as CellValue) }))] }]
    } else if (['csv', 'tsv', 'xlsx'].includes(a)) rows = await sheets(input, await readFile(input))
    else {
      // Tables found in the document, one sheet each.
      const tokens = marked.lexer(await asMarkdown(input), { gfm: true }).filter((t) => t.type === 'table') as unknown as { header: { text: string }[]; rows: { text: string }[][] }[]
      if (!tokens.length) throw new Error(`No tables were found in ${basename(input)} to put in a spreadsheet.`)
      rows = tokens.map((t, i) => ({ name: `Table ${i + 1}`, rows: [t.header.map((c) => c.text), ...t.rows.map((r) => r.map((c) => c.text))] }))
    }
    await writeFile(output, (await buildSpreadsheet(rows)).data)
    return { method: 'Teamly', exact: true }
  }
  if (b === 'csv' || b === 'tsv') {
    const all = await sheets(input, await readFile(input)).catch(() => null)
    if (!all?.length) throw new Error('Only spreadsheets (.xlsx, .csv) can become CSV.')
    await writeFile(output, b === 'tsv' ? all[0].rows.map((r) => r.join('\t')).join('\n') : csvOf(all[0].rows), 'utf8')
    return { method: all.length > 1 ? `Teamly (first sheet "${all[0].name}" of ${all.length})` : 'Teamly', exact: true }
  }
  if (b === 'json') {
    const all = await sheets(input, await readFile(input)).catch(() => null)
    if (!all?.length) throw new Error('Only spreadsheets (.xlsx, .csv) can become JSON.')
    const [head, ...rest] = all[0].rows
    await writeFile(output, JSON.stringify(rest.map((r) => Object.fromEntries((head ?? []).map((h, i) => [String(h ?? `column${i + 1}`), r[i] ?? null]))), null, 2), 'utf8')
    return { method: 'Teamly', exact: true }
  }
  if (b === 'md' || b === 'markdown' || b === 'txt') {
    const text = b === 'txt' ? await readDocumentText(input) : await asMarkdown(input)
    await writeFile(output, text, 'utf8')
    return { method: 'Teamly', exact: b === 'txt' }
  }
  if (b === 'html' || b === 'htm') {
    await writeFile(output, documentHtml({ title, html: await asHtmlBody(input) }), 'utf8')
    return { method: 'Teamly', exact: false }
  }
  if (IMAGE_OUT.includes(b)) {
    if (!deps.renderImage) throw new Error('Making images needs the Teamly desktop app.')
    if (a === 'pdf' || PPT_IN.includes(a)) throw new Error('Turning PDFs or slides into images needs LibreOffice or Microsoft Office on this computer.')
    await writeFile(output, await deps.renderImage(documentHtml({ html: await asHtmlBody(input) }).replace('@page', '@media print')))
    return { method: 'Teamly', exact: true }
  }
  throw new Error(
    `Teamly can't turn .${a} into .${b} on its own. It converts between PDF, Word (.docx), Excel (.xlsx), CSV, JSON, Markdown, text and HTML, and makes PDFs from slides and images. Installing LibreOffice (free) adds the rest. To make slides from a spreadsheet or document, read it with read_file and build the deck with create_presentation in one call.`
  )
}
