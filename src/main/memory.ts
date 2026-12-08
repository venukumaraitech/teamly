import { join } from 'node:path'
import type { MemoryItem } from '@shared/types'
import type { Embedder } from './embedder'

/** What Teamly needs from a memory layer. Each teammate's memories are kept apart by agentId. */
export interface MemoryBackend {
  /**
   * infer=false stores the text as written (facts a person or the teammate stated on purpose).
   * infer=true lets Mem0's model pull out what's worth keeping from a conversation.
   */
  add(teammateId: string, text: string | { role: 'user' | 'assistant'; content: string }[], opts?: { infer?: boolean }): Promise<MemoryItem[]>
  search(teammateId: string, query: string, k?: number): Promise<MemoryItem[]>
  list(teammateId: string): Promise<MemoryItem[]>
  update(memoryId: string, text: string): Promise<void>
  remove(memoryId: string): Promise<void>
}

export interface LlmConfig {
  baseURL: string
  apiKey: string
  model: string
}

const toItem = (m: { id: string; memory?: string; createdAt?: unknown; updatedAt?: unknown; score?: number }): MemoryItem => ({
  id: m.id,
  memory: m.memory ?? '',
  createdAt: m.createdAt ? String(m.createdAt) : undefined,
  updatedAt: m.updatedAt ? String(m.updatedAt) : undefined,
  score: m.score
})

/**
 * Mem0 open-source mode. Runs on this machine: vectors and history live in the
 * workspace folder, embeddings come from the bundled local model, and the NIM
 * model is only used to pull facts out of conversations.
 */
export class Mem0Local implements MemoryBackend {
  private mem: Promise<import('mem0ai/oss').Memory> | null = null

  constructor(
    private readonly dir: string,
    private readonly embedder: Embedder,
    private readonly llm: () => LlmConfig | null
  ) {}

  private instance(): Promise<import('mem0ai/oss').Memory> {
    if (!this.mem) {
      this.mem = (async () => {
        process.env.MEM0_TELEMETRY = 'false'
        const { Memory } = await import('mem0ai/oss')
        const llm = this.llm()
        return new Memory({
          embedder: {
            provider: 'langchain',
            config: {
              model: { embedQuery: (t: string) => this.embedder.embedQuery(t), embedDocuments: (t: string[]) => this.embedder.embedDocuments(t) },
              embeddingDims: this.embedder.dim
            }
          },
          vectorStore: {
            provider: 'memory',
            config: { collectionName: 'teamly', dimension: this.embedder.dim, dbPath: join(this.dir, 'mem0-vectors.db') }
          },
          llm: {
            provider: 'openai',
            config: { baseURL: llm?.baseURL, apiKey: llm?.apiKey ?? 'missing', model: llm?.model }
          },
          historyDbPath: join(this.dir, 'mem0-history.db')
        })
      })()
      this.mem.catch(() => {
        this.mem = null
      })
    }
    return this.mem
  }

  /** Call when the NIM key or model changes so the next call picks it up. */
  reset(): void {
    this.mem = null
  }

  async add(teammateId: string, input: string | { role: 'user' | 'assistant'; content: string }[], opts: { infer?: boolean } = {}): Promise<MemoryItem[]> {
    const infer = opts.infer ?? false
    if (infer && !this.llm()) return [] // nothing to extract with; never store raw transcripts
    const mem = await this.instance()
    const r = await mem.add(input, { agentId: teammateId, infer })
    return r.results.map(toItem)
  }

  async search(teammateId: string, query: string, k = 5): Promise<MemoryItem[]> {
    const mem = await this.instance()
    const r = await mem.search(query, { topK: k, filters: { agent_id: teammateId } })
    return r.results.map(toItem)
  }

  async list(teammateId: string): Promise<MemoryItem[]> {
    const mem = await this.instance()
    const r = await mem.getAll({ topK: 500, filters: { agent_id: teammateId } })
    return r.results.map(toItem)
  }

  async update(memoryId: string, text: string): Promise<void> {
    const mem = await this.instance()
    await mem.update(memoryId, { text })
  }

  async remove(memoryId: string): Promise<void> {
    const mem = await this.instance()
    await mem.delete(memoryId)
  }
}

/** Mem0 Platform (hosted) mode, for people who paste a Mem0 API key. */
export class Mem0Platform implements MemoryBackend {
  private client: Promise<import('mem0ai').default> | null = null

  constructor(private readonly apiKey: string) {}

  private instance(): Promise<import('mem0ai').default> {
    if (!this.client) {
      this.client = import('mem0ai').then(({ default: MemoryClient }) => new MemoryClient({ apiKey: this.apiKey }))
    }
    return this.client
  }

  async add(teammateId: string, input: string | { role: 'user' | 'assistant'; content: string }[], opts: { infer?: boolean } = {}): Promise<MemoryItem[]> {
    const c = await this.instance()
    const messages = typeof input === 'string' ? [{ role: 'user' as const, content: input }] : input
    const r = await c.add(messages, { agentId: teammateId, infer: opts.infer ?? false })
    return r.map((m) => toItem({ ...m, memory: m.memory ?? m.data?.memory }))
  }

  async search(teammateId: string, query: string, k = 5): Promise<MemoryItem[]> {
    const c = await this.instance()
    const r = await c.search(query, { topK: k, filters: { agent_id: teammateId } })
    return r.results.map(toItem)
  }

  async list(teammateId: string): Promise<MemoryItem[]> {
    const c = await this.instance()
    const r = await c.getAll({ filters: { agent_id: teammateId }, pageSize: 200 })
    return r.results.map(toItem)
  }

  async update(memoryId: string, text: string): Promise<void> {
    const c = await this.instance()
    await c.update(memoryId, { text })
  }

  async remove(memoryId: string): Promise<void> {
    const c = await this.instance()
    await c.delete(memoryId)
  }
}
