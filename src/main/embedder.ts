import { existsSync } from 'node:fs'
import { join } from 'node:path'

export const EMBED_MODEL = 'Xenova/bge-small-en-v1.5'
export const EMBED_DIM = 384
const QUERY_PREFIX = 'Represent this sentence for searching relevant passages: '

export interface Embedder {
  readonly dim: number
  embedQuery(text: string): Promise<number[]>
  embedDocuments(texts: string[]): Promise<number[][]>
}

type Extractor = (texts: string | string[], opts: { pooling: 'cls' | 'mean'; normalize: boolean }) => Promise<{ tolist(): number[][] }>

/**
 * Runs the bundled embedding model fully offline with ONNX Runtime.
 * The model files ship in resources/models; remote downloads are turned off.
 */
export class LocalEmbedder implements Embedder {
  readonly dim = EMBED_DIM
  private extractor: Promise<Extractor> | null = null

  constructor(private readonly modelsDir: string) {}

  static modelPresent(modelsDir: string): boolean {
    return existsSync(join(modelsDir, EMBED_MODEL, 'onnx', 'model_quantized.onnx'))
  }

  private load(): Promise<Extractor> {
    if (!this.extractor) {
      this.extractor = (async () => {
        if (!LocalEmbedder.modelPresent(this.modelsDir)) {
          throw new Error(`Embedding model not found in ${this.modelsDir}. Run "npm run fetch-model".`)
        }
        const { pipeline, env } = await import('@huggingface/transformers')
        env.allowRemoteModels = false
        env.allowLocalModels = true
        env.localModelPath = this.modelsDir.endsWith('/') ? this.modelsDir : this.modelsDir + '/'
        const pipe = await pipeline('feature-extraction', EMBED_MODEL, { dtype: 'q8' })
        return pipe as unknown as Extractor
      })()
      this.extractor.catch(() => {
        this.extractor = null
      })
    }
    return this.extractor
  }

  async ready(): Promise<void> {
    await this.load()
  }

  async embedQuery(text: string): Promise<number[]> {
    const ex = await this.load()
    const out = await ex(QUERY_PREFIX + text, { pooling: 'cls', normalize: true })
    return out.tolist()[0]
  }

  async embedDocuments(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return []
    const ex = await this.load()
    const result: number[][] = []
    for (let i = 0; i < texts.length; i += 16) {
      const out = await ex(texts.slice(i, i + 16), { pooling: 'cls', normalize: true })
      result.push(...out.tolist())
    }
    return result
  }
}
