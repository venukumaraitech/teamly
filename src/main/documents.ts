import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { marked } from 'marked'
import PptxGenJS from 'pptxgenjs'

/**
 * Office and PDF output that works on any machine: nothing for the person to install.
 * Presentations are built with pptxgenjs; PDFs are HTML printed by the desktop app.
 */

export interface SlideSpec {
  layout?: 'title' | 'section' | 'bullets' | 'two_columns' | 'quote' | 'table' | 'stats' | 'image'
  title?: string
  subtitle?: string
  bullets?: string[]
  text?: string
  left?: { heading?: string; bullets?: string[] }
  right?: { heading?: string; bullets?: string[] }
  quote?: string
  attribution?: string
  table?: string[][]
  stats?: { value: string; label: string }[]
  image?: string
  caption?: string
  notes?: string
}

export interface DeckSpec {
  title: string
  subtitle?: string
  theme?: 'light' | 'dark' | 'bold'
  accent?: string
  slides: SlideSpec[]
}

interface Palette {
  bg: string
  ink: string
  muted: string
  accent: string
  soft: string
  titleBg: string
  titleInk: string
}

const hex = (c: string | undefined, fallback: string): string => {
  const v = (c ?? '').replace('#', '').trim()
  return /^[0-9a-f]{6}$/i.test(v) ? v.toUpperCase() : fallback
}

function palette(theme: DeckSpec['theme'], accent?: string): Palette {
  const a = hex(accent, '4F46E5')
  if (theme === 'dark') return { bg: '111318', ink: 'F4F4F5', muted: 'A1A1AA', accent: a, soft: '1D2028', titleBg: '0A0B0E', titleInk: 'FFFFFF' }
  if (theme === 'bold') return { bg: 'FFFFFF', ink: '141414', muted: '5F5E5D', accent: a, soft: 'F4F4F6', titleBg: a, titleInk: 'FFFFFF' }
  return { bg: 'FFFFFF', ink: '141414', muted: '636261', accent: a, soft: 'F5F5F4', titleBg: 'FFFFFF', titleInk: '141414' }
}

const FONT = 'Calibri'
const W = 13.333
const H = 7.5

/** Loads an image as a data URI: a file in the working folder, or an http(s) URL. */
export type ImageLoader = (src: string) => Promise<string | null>

export function imageLoader(resolveLocal: (p: string) => string, fetchFn: typeof fetch): ImageLoader {
  const mime = (ext: string): string => ({ '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.webp': 'image/webp' })[ext] ?? 'image/png'
  return async (src) => {
    try {
      if (/^data:image\//.test(src)) return src
      if (/^https?:\/\//.test(src)) {
        const res = await fetchFn(src)
        if (!res.ok) return null
        const type = res.headers.get('content-type')?.split(';')[0] || mime(extname(new URL(src).pathname).toLowerCase())
        return `data:${type};base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`
      }
      const p = resolveLocal(src)
      return `data:${mime(extname(p).toLowerCase())};base64,${(await readFile(p)).toString('base64')}`
    } catch {
      return null
    }
  }
}

/** Builds a .pptx and returns its bytes plus any warnings (for example an image that could not be loaded). */
export async function buildPresentation(spec: DeckSpec, loadImage: ImageLoader): Promise<{ data: Buffer; slides: number; warnings: string[] }> {
  const p = palette(spec.theme, spec.accent)
  const pptx = new PptxGenJS()
  pptx.layout = 'LAYOUT_WIDE'
  pptx.title = spec.title
  pptx.company = 'Teamly'
  const warnings: string[] = []

  const footer = (s: PptxGenJS.Slide, n: number): void => {
    s.addShape('rect', { x: 0.6, y: 0.55, w: 0.5, h: 0.06, fill: { color: p.accent }, line: { color: p.accent } })
    s.addText(`${spec.title}  ·  ${n}`, { x: 0.6, y: H - 0.55, w: W - 1.2, h: 0.3, fontFace: FONT, fontSize: 10, color: p.muted })
  }
  const heading = (s: PptxGenJS.Slide, title: string | undefined, subtitle?: string): number => {
    s.addText(title ?? '', { x: 0.6, y: 0.7, w: W - 1.2, h: 0.9, fontFace: FONT, fontSize: 30, bold: true, color: p.ink, valign: 'top', fit: 'shrink' })
    if (subtitle) {
      s.addText(subtitle, { x: 0.6, y: 1.55, w: W - 1.2, h: 0.45, fontFace: FONT, fontSize: 15, color: p.muted })
      return 2.2
    }
    return 1.85
  }
  const bulletList = (items: string[], size: number): PptxGenJS.TextProps[] =>
    items.map((b) => ({ text: b, options: { bullet: { indent: 18 }, paraSpaceAfter: 10, fontSize: size, color: p.ink, breakLine: true } }))

  const cover = (title: string, subtitle?: string): void => {
    const s = pptx.addSlide()
    s.background = { color: p.titleBg }
    s.addShape('rect', { x: 0.8, y: 2.55, w: 0.9, h: 0.09, fill: { color: spec.theme === 'bold' ? 'FFFFFF' : p.accent }, line: { type: 'none' } })
    s.addText(title, { x: 0.8, y: 2.8, w: W - 1.6, h: 1.6, fontFace: FONT, fontSize: 44, bold: true, color: p.titleInk, valign: 'top', fit: 'shrink' })
    if (subtitle) s.addText(subtitle, { x: 0.8, y: 4.45, w: W - 1.6, h: 0.8, fontFace: FONT, fontSize: 20, color: spec.theme === 'light' || !spec.theme ? p.muted : 'E4E4E7' })
  }

  cover(spec.title, spec.subtitle)
  // Models often repeat the title slide as the first slide; the cover already shows it.
  const first = spec.slides[0]
  const body = first?.layout === 'title' && (!first.title || first.title.trim().toLowerCase() === spec.title.trim().toLowerCase()) ? spec.slides.slice(1) : spec.slides
  let n = 1
  for (const sl of body) {
    n++
    const layout = sl.layout ?? (sl.table ? 'table' : sl.stats ? 'stats' : sl.quote ? 'quote' : sl.left || sl.right ? 'two_columns' : sl.image ? 'image' : 'bullets')
    if (layout === 'title') {
      cover(sl.title ?? spec.title, sl.subtitle)
      continue
    }
    const s = pptx.addSlide()
    s.background = { color: p.bg }
    if (sl.notes) s.addNotes(sl.notes)

    if (layout === 'section') {
      s.background = { color: p.soft }
      s.addShape('rect', { x: 0.8, y: 3.0, w: 0.9, h: 0.09, fill: { color: p.accent }, line: { type: 'none' } })
      s.addText(sl.title ?? '', { x: 0.8, y: 3.2, w: W - 1.6, h: 1.2, fontFace: FONT, fontSize: 38, bold: true, color: p.ink, fit: 'shrink' })
      if (sl.subtitle) s.addText(sl.subtitle, { x: 0.8, y: 4.4, w: W - 1.6, h: 0.6, fontFace: FONT, fontSize: 18, color: p.muted })
      continue
    }

    footer(s, n)
    if (layout === 'quote') {
      s.addText(`“${(sl.quote ?? sl.text ?? '').replace(/^["“]|["”]$/g, '')}”`, {
        x: 1.2, y: 1.6, w: W - 2.4, h: 3.4, fontFace: 'Georgia', fontSize: 30, italic: true, color: p.ink, valign: 'middle', fit: 'shrink'
      })
      if (sl.attribution) s.addText(`— ${sl.attribution}`, { x: 1.2, y: 5.1, w: W - 2.4, h: 0.5, fontFace: FONT, fontSize: 16, color: p.accent, bold: true })
      continue
    }

    const top = heading(s, sl.title, sl.subtitle)
    const bodyH = H - top - 0.8

    if (layout === 'two_columns') {
      const colW = (W - 1.2 - 0.5) / 2
      ;[sl.left, sl.right].forEach((col, i) => {
        const x = 0.6 + i * (colW + 0.5)
        s.addShape('rect', { x, y: top, w: colW, h: bodyH, fill: { color: p.soft }, line: { type: 'none' }, rectRadius: 0.1 })
        let y = top + 0.25
        if (col?.heading) {
          s.addText(col.heading, { x: x + 0.3, y, w: colW - 0.6, h: 0.5, fontFace: FONT, fontSize: 18, bold: true, color: p.accent })
          y += 0.6
        }
        if (col?.bullets?.length) s.addText(bulletList(col.bullets, col.bullets.length > 5 ? 15 : 17), { x: x + 0.3, y, w: colW - 0.6, h: top + bodyH - y - 0.2, fontFace: FONT, valign: 'top', fit: 'shrink' })
      })
    } else if (layout === 'table' && sl.table?.length) {
      const [head, ...rows] = sl.table
      const cols = Math.max(...sl.table.map((r) => r.length))
      const pad = (r: string[]): string[] => [...r, ...Array(cols - r.length).fill('')]
      s.addTable(
        [
          pad(head).map((c) => ({ text: c, options: { bold: true, color: 'FFFFFF', fill: { color: p.accent } } })),
          ...rows.map((r, i) => pad(r).map((c) => ({ text: c, options: { color: p.ink, fill: { color: i % 2 ? p.bg : p.soft } } })))
        ],
        { x: 0.6, y: top, w: W - 1.2, fontFace: FONT, fontSize: rows.length > 8 ? 11 : 14, border: { type: 'solid', pt: 0.5, color: 'E4E4E7' }, valign: 'middle', autoPage: false }
      )
    } else if (layout === 'stats' && sl.stats?.length) {
      const stats = sl.stats.slice(0, 4)
      const gap = 0.35
      const cw = (W - 1.2 - gap * (stats.length - 1)) / stats.length
      stats.forEach((st, i) => {
        const x = 0.6 + i * (cw + gap)
        s.addShape('rect', { x, y: top + 0.3, w: cw, h: 2.4, fill: { color: p.soft }, line: { type: 'none' }, rectRadius: 0.1 })
        s.addText(st.value, { x, y: top + 0.55, w: cw, h: 1.2, align: 'center', fontFace: FONT, fontSize: 40, bold: true, color: p.accent, fit: 'shrink' })
        s.addText(st.label, { x: x + 0.2, y: top + 1.75, w: cw - 0.4, h: 0.8, align: 'center', fontFace: FONT, fontSize: 15, color: p.muted, valign: 'top' })
      })
      if (sl.text) s.addText(sl.text, { x: 0.6, y: top + 3.0, w: W - 1.2, h: bodyH - 3.0, fontFace: FONT, fontSize: 15, color: p.ink, valign: 'top', fit: 'shrink' })
    } else if (layout === 'image' && sl.image) {
      const data = await loadImage(sl.image)
      if (!data) warnings.push(`Slide ${n}: could not load the image "${sl.image}".`)
      const side = Boolean(sl.bullets?.length || sl.text)
      const imgW = side ? 6.2 : W - 1.2
      if (data) s.addImage({ data, x: side ? W - 0.6 - imgW : 0.6, y: top, w: imgW, h: bodyH - (sl.caption ? 0.45 : 0), sizing: { type: 'contain', w: imgW, h: bodyH - (sl.caption ? 0.45 : 0) } })
      if (sl.caption) s.addText(sl.caption, { x: side ? W - 0.6 - imgW : 0.6, y: top + bodyH - 0.4, w: imgW, h: 0.35, fontFace: FONT, fontSize: 11, color: p.muted, align: 'center' })
      if (side) {
        const items = sl.bullets?.length ? bulletList(sl.bullets, 16) : [{ text: sl.text ?? '', options: { fontSize: 16, color: p.ink } }]
        s.addText(items, { x: 0.6, y: top, w: W - 1.2 - imgW - 0.4, h: bodyH, fontFace: FONT, valign: 'top', fit: 'shrink' })
      }
    } else {
      const items: PptxGenJS.TextProps[] = []
      if (sl.text) items.push({ text: sl.text, options: { fontSize: 18, color: p.ink, paraSpaceAfter: 14, breakLine: true } })
      if (sl.bullets?.length) items.push(...bulletList(sl.bullets, sl.bullets.length > 6 ? 16 : 20))
      if (items.length) s.addText(items, { x: 0.6, y: top, w: W - 1.2, h: bodyH, fontFace: FONT, valign: 'top', fit: 'shrink' })
    }
  }

  const data = (await pptx.write({ outputType: 'nodebuffer' })) as Buffer
  return { data, slides: n, warnings }
}

const PDF_CSS = `
@page { size: A4; margin: 20mm 18mm 22mm; }
* { box-sizing: border-box; }
body { font-family: "Segoe UI", -apple-system, "Helvetica Neue", Arial, sans-serif; color: #1c1c1c; font-size: 11pt; line-height: 1.55; }
h1 { font-size: 24pt; line-height: 1.2; margin: 0 0 6pt; color: #111; }
h2 { font-size: 16pt; margin: 20pt 0 6pt; color: #111; border-bottom: 1px solid #e5e5e5; padding-bottom: 3pt; }
h3 { font-size: 13pt; margin: 14pt 0 4pt; }
h2, h3 { break-after: avoid; }
p, ul, ol { margin: 0 0 8pt; }
li { margin: 2pt 0; }
a { color: #4f46e5; text-decoration: none; }
blockquote { margin: 10pt 0; padding: 4pt 12pt; border-left: 3pt solid #4f46e5; color: #444; background: #f7f7fb; }
code { font-family: Consolas, "SF Mono", monospace; font-size: 9.5pt; background: #f3f3f3; padding: 1pt 3pt; border-radius: 3pt; }
pre { background: #f6f6f6; padding: 8pt 10pt; border-radius: 4pt; overflow: hidden; white-space: pre-wrap; break-inside: avoid; }
pre code { background: none; padding: 0; }
table { border-collapse: collapse; width: 100%; margin: 8pt 0 12pt; font-size: 10pt; break-inside: auto; }
th, td { border: 1px solid #e1e1e1; padding: 5pt 7pt; text-align: left; vertical-align: top; }
th { background: #f3f3f8; font-weight: 600; }
tr { break-inside: avoid; }
img { max-width: 100%; }
hr { border: none; border-top: 1px solid #e5e5e5; margin: 14pt 0; }
.subtitle { color: #666; font-size: 12pt; margin: 0 0 16pt; }
`

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/** Turns Markdown (or a ready HTML body) into a print-ready HTML page. Scripts are stripped; the PDF window runs none anyway. */
export function documentHtml(opts: { title?: string; subtitle?: string; markdown?: string; html?: string; baseHref?: string }): string {
  let body = opts.html ?? (marked.parse(opts.markdown ?? '', { async: false, gfm: true }) as string)
  body = body.replace(/<script[\s\S]*?<\/script>/gi, '')
  const head = opts.title && !/^\s*<h1[\s>]/i.test(body) ? `<h1>${esc(opts.title)}</h1>${opts.subtitle ? `<p class="subtitle">${esc(opts.subtitle)}</p>` : ''}` : ''
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(opts.title ?? 'Document')}</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: https: file:; style-src 'unsafe-inline'; font-src data:">
${opts.baseHref ? `<base href="${esc(opts.baseHref)}">` : ''}<style>${PDF_CSS}</style></head><body>${head}${body}</body></html>`
}
