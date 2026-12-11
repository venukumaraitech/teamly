import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  ImageRun,
  LevelFormat,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  type ParagraphChild
} from 'docx'
import ExcelJS from 'exceljs'
import { marked, type Token, type Tokens } from 'marked'
import type { ImageLoader } from './documents'

/** Word and Excel output built in-process, so nothing needs installing. */

// ---------- Word ----------

interface Style {
  bold?: boolean
  italics?: boolean
  strike?: boolean
  code?: boolean
}

const HEADINGS = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4, HeadingLevel.HEADING_5, HeadingLevel.HEADING_6]

const decode = (s: string): string =>
  s.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, e: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' })[e] ?? _)

/** Width and height of a PNG, JPEG or GIF, so images keep their shape. */
export function imageSize(b: Buffer): { w: number; h: number; type: 'png' | 'jpg' | 'gif' } | null {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), type: 'png' }
  if (b.length > 10 && b.toString('ascii', 0, 3) === 'GIF') return { w: b.readUInt16LE(6), h: b.readUInt16LE(8), type: 'gif' }
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2
    while (i < b.length - 9) {
      if (b[i] !== 0xff) return null
      const marker = b[i + 1]
      const len = b.readUInt16BE(i + 2)
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7), type: 'jpg' }
      i += 2 + len
    }
  }
  return null
}

const fromDataUri = (uri: string): Buffer => Buffer.from(uri.slice(uri.indexOf(',') + 1), 'base64')

class DocxWriter {
  warnings: string[] = []
  private listInstance = 0
  constructor(private readonly loadImage: ImageLoader) {}

  async inline(tokens: Token[] | undefined, style: Style = {}): Promise<ParagraphChild[]> {
    const out: ParagraphChild[] = []
    for (const t of tokens ?? []) {
      switch (t.type) {
        case 'strong':
          out.push(...(await this.inline((t as Tokens.Strong).tokens, { ...style, bold: true })))
          break
        case 'em':
          out.push(...(await this.inline((t as Tokens.Em).tokens, { ...style, italics: true })))
          break
        case 'del':
          out.push(...(await this.inline((t as Tokens.Del).tokens, { ...style, strike: true })))
          break
        case 'codespan':
          out.push(new TextRun({ text: decode((t as Tokens.Codespan).text), font: 'Consolas', size: 20, shading: { type: ShadingType.CLEAR, fill: 'F3F3F3', color: 'auto' } }))
          break
        case 'br':
          out.push(new TextRun({ break: 1 }))
          break
        case 'link': {
          const l = t as Tokens.Link
          const text = l.text || l.href
          out.push(new ExternalHyperlink({ link: l.href, children: [new TextRun({ text: decode(text), style: 'Hyperlink', bold: style.bold, italics: style.italics })] }))
          break
        }
        case 'image': {
          const img = await this.image((t as Tokens.Image).href)
          if (img) out.push(img)
          break
        }
        case 'text':
        case 'escape': {
          const tt = t as Tokens.Text
          if (tt.tokens?.length) out.push(...(await this.inline(tt.tokens, style)))
          else out.push(this.run(tt.text, style))
          break
        }
        case 'html':
          if (/^<br\s*\/?>$/i.test((t as Tokens.HTML).text.trim())) out.push(new TextRun({ break: 1 }))
          else out.push(this.run((t as Tokens.HTML).text.replace(/<[^>]+>/g, ''), style))
          break
        default:
          if ('text' in t && typeof t.text === 'string') out.push(this.run(t.text, style))
      }
    }
    return out
  }

  private run(text: string, s: Style): TextRun {
    return new TextRun({ text: decode(text), bold: s.bold, italics: s.italics, strike: s.strike, font: s.code ? 'Consolas' : undefined })
  }

  private async image(src: string): Promise<ImageRun | null> {
    const uri = await this.loadImage(src)
    const data = uri ? fromDataUri(uri) : null
    const size = data ? imageSize(data) : null
    if (!data || !size) {
      this.warnings.push(`Could not add the image "${src}" (PNG, JPEG or GIF files work).`)
      return null
    }
    const maxW = 600
    const w = Math.min(maxW, size.w)
    return new ImageRun({ type: size.type, data, transformation: { width: w, height: Math.round((size.h * w) / size.w) } })
  }

  async blocks(tokens: Token[], quote = false): Promise<(Paragraph | Table)[]> {
    const out: (Paragraph | Table)[] = []
    for (const t of tokens) {
      switch (t.type) {
        case 'heading': {
          const h = t as Tokens.Heading
          out.push(new Paragraph({ heading: HEADINGS[Math.min(h.depth, 6) - 1], children: await this.inline(h.tokens) }))
          break
        }
        case 'paragraph':
          out.push(
            new Paragraph({
              children: await this.inline((t as Tokens.Paragraph).tokens),
              spacing: { after: 140 },
              ...(quote ? { indent: { left: 400 }, border: { left: { style: BorderStyle.SINGLE, size: 18, color: '4F46E5', space: 10 } } } : {})
            })
          )
          break
        case 'list':
          out.push(...(await this.list(t as Tokens.List, 0)))
          break
        case 'table':
          out.push(await this.table(t as Tokens.Table))
          out.push(new Paragraph({ text: '' }))
          break
        case 'blockquote':
          out.push(...(await this.blocks((t as Tokens.Blockquote).tokens, true)))
          break
        case 'code':
          for (const line of (t as Tokens.Code).text.split('\n'))
            out.push(new Paragraph({ children: [new TextRun({ text: line || ' ', font: 'Consolas', size: 19 })], shading: { type: ShadingType.CLEAR, fill: 'F6F6F6', color: 'auto' }, spacing: { after: 0 } }))
          out.push(new Paragraph({ text: '' }))
          break
        case 'hr':
          out.push(new Paragraph({ text: '', border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'DDDDDD', space: 1 } } }))
          break
        case 'html': {
          const text = (t as Tokens.HTML).text.replace(/<[^>]+>/g, '').trim()
          if (text) out.push(new Paragraph({ text: decode(text) }))
          break
        }
        case 'space':
          break
        default:
          if ('text' in t && typeof t.text === 'string' && t.text.trim()) out.push(new Paragraph({ text: decode(t.text) }))
      }
    }
    return out
  }

  private async list(l: Tokens.List, level: number): Promise<Paragraph[]> {
    const out: Paragraph[] = []
    const instance = ++this.listInstance
    for (const item of l.items) {
      const inlineTokens: Token[] = []
      const nested: Tokens.List[] = []
      for (const c of item.tokens) {
        if (c.type === 'list') nested.push(c as Tokens.List)
        else if (c.type === 'text' || c.type === 'paragraph') inlineTokens.push(...((c as Tokens.Text).tokens ?? [c]))
        else inlineTokens.push(c)
      }
      const prefix = item.task ? [new TextRun({ text: item.checked ? '☑ ' : '☐ ' })] : []
      out.push(
        new Paragraph({
          children: [...prefix, ...(await this.inline(inlineTokens))],
          ...(l.ordered ? { numbering: { reference: 'numbers', level: Math.min(level, 2), instance } } : { bullet: { level: Math.min(level, 2) } }),
          spacing: { after: 60 }
        })
      )
      for (const n of nested) out.push(...(await this.list(n, level + 1)))
    }
    return out
  }

  private async table(t: Tokens.Table): Promise<Table> {
    const cell = async (c: Tokens.TableCell, head: boolean, i: number, align: string | null): Promise<TableCell> =>
      new TableCell({
        children: [
          new Paragraph({
            children: await this.inline(c.tokens, head ? { bold: true } : {}),
            alignment: align === 'center' ? AlignmentType.CENTER : align === 'right' ? AlignmentType.RIGHT : AlignmentType.LEFT
          })
        ],
        shading: head ? { type: ShadingType.CLEAR, fill: 'EEF0F8', color: 'auto' } : i % 2 ? { type: ShadingType.CLEAR, fill: 'FAFAFA', color: 'auto' } : undefined,
        margins: { top: 60, bottom: 60, left: 100, right: 100 }
      })
    const rows = [
      new TableRow({ tableHeader: true, children: await Promise.all(t.header.map((c, j) => cell(c, true, 0, t.align[j]))) }),
      ...(await Promise.all(t.rows.map(async (r, i) => new TableRow({ children: await Promise.all(r.map((c, j) => cell(c, false, i, t.align[j]))) }))))
    ]
    return new Table({ rows, width: { size: 100, type: WidthType.PERCENTAGE } })
  }
}

/** Builds a .docx from Markdown. */
export async function buildWordDocument(opts: { title?: string; subtitle?: string; markdown: string }, loadImage: ImageLoader): Promise<{ data: Buffer; warnings: string[] }> {
  const w = new DocxWriter(loadImage)
  const tokens = marked.lexer(opts.markdown, { gfm: true })
  const startsWithH1 = tokens.find((t) => t.type !== 'space')?.type === 'heading' && (tokens.find((t) => t.type !== 'space') as Tokens.Heading).depth === 1
  const head: Paragraph[] = []
  if (opts.title && !startsWithH1) head.push(new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun(opts.title)] }))
  if (opts.subtitle) head.push(new Paragraph({ children: [new TextRun({ text: opts.subtitle, color: '666666', size: 26 })], spacing: { after: 240 } }))
  const body = await w.blocks(tokens)
  const doc = new Document({
    title: opts.title,
    creator: 'Teamly',
    styles: {
      default: { document: { run: { font: 'Calibri', size: 22 }, paragraph: { spacing: { line: 276 } } } },
      paragraphStyles: [
        { id: 'Title', name: 'Title', basedOn: 'Normal', next: 'Normal', run: { size: 52, bold: true, color: '111111' }, paragraph: { spacing: { after: 120 } } },
        { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { size: 36, bold: true, color: '111111' }, paragraph: { spacing: { before: 360, after: 120 } } },
        { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { size: 30, bold: true, color: '1F1F1F' }, paragraph: { spacing: { before: 300, after: 100 } } },
        { id: 'Heading3', name: 'Heading 3', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { size: 26, bold: true, color: '333333' }, paragraph: { spacing: { before: 240, after: 80 } } }
      ]
    },
    numbering: {
      config: [
        {
          reference: 'numbers',
          levels: [
            { level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.START, style: { paragraph: { indent: { left: 720, hanging: 360 } } } },
            { level: 1, format: LevelFormat.LOWER_LETTER, text: '%2.', alignment: AlignmentType.START, style: { paragraph: { indent: { left: 1440, hanging: 360 } } } },
            { level: 2, format: LevelFormat.LOWER_ROMAN, text: '%3.', alignment: AlignmentType.START, style: { paragraph: { indent: { left: 2160, hanging: 360 } } } }
          ]
        }
      ]
    },
    sections: [{ properties: { page: { margin: { top: 1200, bottom: 1200, left: 1200, right: 1200 } } }, children: [...head, ...body] }]
  })
  return { data: Buffer.from(await Packer.toBuffer(doc)), warnings: w.warnings }
}

// ---------- Excel ----------

export type CellValue = string | number | boolean | null
export interface SheetSpec {
  name: string
  rows: CellValue[][]
  /** First row is a header (bold, frozen, filterable). Default true. */
  header?: boolean
  /** Number formats by column letter or 1-based index, e.g. { "C": "#,##0.00", "D": "0%" }. */
  formats?: Record<string, string>
  widths?: number[]
}

const colIndex = (k: string): number => (/^\d+$/.test(k) ? Number(k) : k.toUpperCase().split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0))

export async function buildSpreadsheet(sheets: SheetSpec[]): Promise<{ data: Buffer; summary: string }> {
  const wb = new ExcelJS.Workbook()
  wb.creator = 'Teamly'
  const used = new Set<string>()
  const parts: string[] = []
  for (const s of sheets) {
    let name = (s.name || 'Sheet').replace(/[\\/?*[\]:]/g, ' ').slice(0, 31).trim() || 'Sheet'
    for (let i = 2; used.has(name.toLowerCase()); i++) name = `${name.slice(0, 28)} ${i}`
    used.add(name.toLowerCase())
    const ws = wb.addWorksheet(name)
    const header = s.header !== false && s.rows.length > 1
    s.rows.forEach((r, ri) => {
      const row = ws.getRow(ri + 1)
      r.forEach((v, ci) => {
        const cell = row.getCell(ci + 1)
        if (typeof v === 'string' && v.startsWith('=') && v.length > 1) cell.value = { formula: v.slice(1) }
        else if (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim()) && v.trim().length < 16 && !/^0\d/.test(v.trim())) cell.value = Number(v)
        else cell.value = v
      })
    })
    const cols = Math.max(0, ...s.rows.map((r) => r.length))
    for (let c = 1; c <= cols; c++) {
      const longest = Math.max(4, ...s.rows.map((r) => String(r[c - 1] ?? '').length))
      ws.getColumn(c).width = s.widths?.[c - 1] ?? Math.min(60, longest + 2)
    }
    for (const [k, fmt] of Object.entries(s.formats ?? {})) {
      const col = ws.getColumn(colIndex(k))
      col.eachCell((cell, rn) => {
        if (!header || rn > 1) cell.numFmt = fmt
      })
    }
    if (header) {
      const h = ws.getRow(1)
      h.font = { bold: true, color: { argb: 'FFFFFFFF' } }
      h.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4F46E5' } }
      h.alignment = { vertical: 'middle' }
      ws.views = [{ state: 'frozen', ySplit: 1 }]
      if (cols) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols } }
    }
    parts.push(`${name} (${s.rows.length} rows)`)
  }
  return { data: Buffer.from(await wb.xlsx.writeBuffer()), summary: parts.join(', ') }
}
