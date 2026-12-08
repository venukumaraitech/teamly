import { readFile } from 'node:fs/promises'
import { basename, extname } from 'node:path'
import type { KnowledgeDoc, KnowledgeHit } from '@shared/types'
import { ensureVectorTable } from './db'
import type { Embedder } from './embedder'
import type { Store } from './store'
import { newId, now } from './util'

export const TEXT_EXTENSIONS = new Set([
  '.txt', '.md', '.markdown', '.json', '.csv', '.tsv', '.yaml', '.yml', '.html', '.xml', '.log',
  '.ts', '.tsx', '.js', '.jsx', '.py', '.go', '.rs', '.java', '.rb', '.sql', '.sh', '.toml', '.ini'
])

/** Splits text into overlapping chunks on paragraph boundaries where possible. */
export function chunkText(text: string, size = 1200, overlap = 150): string[] {
  const clean = text.replace(/\r\n/g, '\n').trim()
  if (!clean) return []
  if (clean.length <= size) return [clean]
  const chunks: string[] = []
  let start = 0
  while (start < clean.length) {
    let end = Math.min(start + size, clean.length)
    if (end < clean.length) {
      const para = clean.lastIndexOf('\n\n', end)
      const sentence = clean.lastIndexOf('. ', end)
      const cut = para > start + size / 2 ? para : sentence > start + size / 2 ? sentence + 1 : end
      end = cut
    }
    chunks.push(clean.slice(start, end).trim())
    if (end >= clean.length) break
    start = Math.max(end - overlap, start + 1)
  }
  return chunks.filter(Boolean)
}

/** Local knowledge base: chunks are embedded on-device and stored in SQLite with sqlite-vec. */
export class KnowledgeBase {
  constructor(
    private readonly store: Store,
    private readonly embedder: Embedder
  ) {}

  private ensureTable(): void {
    ensureVectorTable(this.store.db, this.embedder.dim)
  }

  async addText(title: string, text: string, path: string | null = null): Promise<KnowledgeDoc> {
    this.ensureTable()
    const chunks = chunkText(text)
    if (chunks.length === 0) throw new Error('The document has no text to index.')
    const vectors = await this.embedder.embedDocuments(chunks)
    const id = newId()
    const db = this.store.db
    db.transaction(() => {
      db.prepare(`INSERT INTO knowledge_docs (id, title, path, chunks, created_at) VALUES (?, ?, ?, ?, ?)`).run(
        id,
        title,
        path,
        chunks.length,
        now()
      )
      const insChunk = db.prepare(`INSERT INTO knowledge_chunks (doc_id, idx, text) VALUES (?, ?, ?)`)
      const insVec = db.prepare(`INSERT INTO knowledge_vec (rowid, embedding) VALUES (?, ?)`)
      chunks.forEach((c, i) => {
        const info = insChunk.run(id, i, c)
        insVec.run(BigInt(info.lastInsertRowid), new Float32Array(vectors[i]))
      })
    })()
    this.store.log('knowledge', `Added "${title}" to the knowledge base (${chunks.length} chunks)`)
    return this.store.listDocs().find((d) => d.id === id)!
  }

  async addFile(path: string): Promise<KnowledgeDoc> {
    const ext = extname(path).toLowerCase()
    if (!TEXT_EXTENSIONS.has(ext)) throw new Error(`Unsupported file type: ${ext || 'none'}. Use text, Markdown, CSV, JSON or code files.`)
    const text = await readFile(path, 'utf8')
    return this.addText(basename(path), text, path)
  }

  deleteDoc(id: string): void {
    const db = this.store.db
    db.transaction(() => {
      const rows = db.prepare(`SELECT rowid FROM knowledge_chunks WHERE doc_id=?`).all(id) as { rowid: number }[]
      const hasVec = db.prepare(`SELECT 1 FROM sqlite_master WHERE name='knowledge_vec'`).get()
      if (hasVec) {
        const del = db.prepare(`DELETE FROM knowledge_vec WHERE rowid=?`)
        for (const r of rows) del.run(BigInt(r.rowid))
      }
      db.prepare(`DELETE FROM knowledge_chunks WHERE doc_id=?`).run(id)
      db.prepare(`DELETE FROM knowledge_docs WHERE id=?`).run(id)
    })()
  }

  async search(query: string, k = 5): Promise<KnowledgeHit[]> {
    const db = this.store.db
    const hasVec = db.prepare(`SELECT 1 FROM sqlite_master WHERE name='knowledge_vec'`).get()
    if (!hasVec) return []
    const vec = await this.embedder.embedQuery(query)
    const rows = db
      .prepare(
        `SELECT c.doc_id AS docId, d.title AS title, c.text AS text, v.distance AS distance
         FROM (SELECT rowid, distance FROM knowledge_vec WHERE embedding MATCH ? AND k = ?) v
         JOIN knowledge_chunks c ON c.rowid = v.rowid
         JOIN knowledge_docs d ON d.id = c.doc_id
         ORDER BY v.distance`
      )
      .all(new Float32Array(vec), k) as { docId: string; title: string; text: string; distance: number }[]
    return rows.map((r) => ({ docId: r.docId, title: r.title, text: r.text, score: 1 - r.distance }))
  }
}
