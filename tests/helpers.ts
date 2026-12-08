import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type OpenAI from 'openai'
import { TeamlyCore } from '../src/main/core'
import type { Embedder } from '../src/main/embedder'

/** Deterministic bag-of-words embedder so tests run without the real model. */
export class FakeEmbedder implements Embedder {
  readonly dim = 384
  private vec(text: string): number[] {
    const v = new Array(this.dim).fill(0)
    for (const w of text.toLowerCase().match(/[a-z0-9]+/g) ?? []) {
      let h = 0
      for (const ch of w) h = (h * 31 + ch.charCodeAt(0)) >>> 0
      v[h % this.dim] += 1
    }
    const n = Math.hypot(...v) || 1
    return v.map((x) => x / n)
  }
  async embedQuery(t: string): Promise<number[]> {
    return this.vec(t)
  }
  async embedDocuments(ts: string[]): Promise<number[][]> {
    return ts.map((t) => this.vec(t))
  }
}

export interface ScriptedTurn {
  content?: string
  toolCalls?: { name: string; args: unknown }[]
}

/** A stand-in for the NIM client that replays scripted turns and records requests. */
export function fakeNim(turns: ScriptedTurn[]): { factory: (b: string, k: string) => OpenAI; requests: unknown[] } {
  const requests: unknown[] = []
  let i = 0
  const client = {
    chat: {
      completions: {
        stream: (body: unknown) => {
          requests.push(JSON.parse(JSON.stringify(body)))
          const turn = turns[i++] ?? { content: 'done' }
          const listeners: ((e: { delta: string }) => void)[] = []
          return {
            on: (ev: string, cb: (e: { delta: string }) => void) => {
              if (ev === 'content.delta') listeners.push(cb)
            },
            finalChatCompletion: async () => {
              if (turn.content) listeners.forEach((l) => l({ delta: turn.content! }))
              return {
                choices: [
                  {
                    finish_reason: turn.toolCalls ? 'tool_calls' : 'stop',
                    message: {
                      role: 'assistant',
                      content: turn.content ?? null,
                      tool_calls: turn.toolCalls?.map((c, n) => ({
                        id: `call_${i}_${n}`,
                        type: 'function',
                        function: { name: c.name, arguments: JSON.stringify(c.args) }
                      }))
                    }
                  }
                ]
              }
            }
          }
        }
      }
    },
    models: {
      list: async () => [{ id: 'moonshotai/kimi-k3.1-pro' }, { id: 'nvidia/nemotron-3.5-embed-1b' }, { id: 'nvidia/nemotron-3-ultra-550b-a55b' }]
    }
  }
  return { factory: () => client as unknown as OpenAI, requests }
}

export const plainBox = { encrypt: (s: string) => 'x' + s, decrypt: (s: string) => s.slice(1) }

export function makeCore(turns: ScriptedTurn[] = [], fetchImpl?: typeof fetch) {
  const dir = mkdtempSync(join(tmpdir(), 'teamly-test-'))
  const nim = fakeNim(turns)
  const core = new TeamlyCore({
    workspaceDir: dir,
    modelsDir: join(dir, 'models'),
    secretBox: plainBox,
    embedder: new FakeEmbedder(),
    openai: nim.factory,
    fetch: fetchImpl
  })
  core.settings.update({ secrets: { nimKey: 'nvapi-test' } })
  return { core, dir, nim }
}

export const waitFor = async (fn: () => boolean, ms = 3000): Promise<void> => {
  const start = Date.now()
  while (!fn()) {
    if (Date.now() - start > ms) throw new Error('timed out')
    await new Promise((r) => setTimeout(r, 10))
  }
}
