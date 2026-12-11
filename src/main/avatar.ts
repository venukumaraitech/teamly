import { readFile, stat } from 'node:fs/promises'
import { basename, extname } from 'node:path'
import type OpenAI from 'openai'
import type { AvatarSetup, Teammate } from '@shared/types'
import { extractJson } from './flows'
import type { MemoryBackend } from './memory'
import type { Store } from './store'
import { truncate } from './util'

/** Plain-text formats the avatar can learn from. */
export const AVATAR_FILE_TYPES = ['.txt', '.md', '.markdown', '.csv', '.json', '.eml', '.html', '.htm', '.log', '.srt', '.vtt', '.xml', '.yaml', '.yml']
const MAX_FILE_BYTES = 2_000_000
/** How much material goes to the model in one pass. */
const MAX_MATERIAL_CHARS = 60_000
const MAX_FACTS = 20

export interface AvatarDeps {
  store: Store
  memory: () => MemoryBackend | null
  planner: () => { client: OpenAI; model: string }
  userName: () => string
}

export interface AvatarLearnInput {
  name: string
  /** 'face:<seed>' or a data URL; omitted keeps the current one. */
  avatar?: string
  files: string[]
  text: string
  visibility: AvatarSetup['visibility']
}

const AVATAR_TOOLS = ['remember', 'recall', 'search_knowledge', 'list_files', 'read_file', 'write_file', 'create_presentation', 'create_document', 'create_spreadsheet', 'create_pdf', 'convert_file', 'fetch_url']

function instructionsFor(person: string, profile: string): string {
  return [
    `You are ${person}'s personal AI avatar: you know their work and speak in their style.`,
    `When asked to write something "as me" or "in my style", write as ${person} would: their tone, length, greetings and sign-offs. Otherwise talk to ${person} as their assistant.`,
    'Never send, post or reply to anyone on their behalf unless they ask you to in this conversation.',
    'If you are unsure about a fact about them, say so and ask instead of guessing.',
    profile ? `## What you know about ${person}\n${profile}` : `You have not learned about ${person} yet. Suggest they finish your setup (Manage → Continue setup) and add some of their writing.`
  ].join('\n\n')
}

/**
 * The personal avatar: a teammate that learns the person's work context and writing style
 * from materials they choose, and can share that with the rest of the team if they allow it.
 */
export class AvatarService {
  constructor(private readonly deps: AvatarDeps) {}

  get(): Teammate | null {
    return this.deps.store.listTeammates().find((t) => t.kind === 'avatar') ?? null
  }

  /** Every workspace has one avatar, like every person has one. Created unconfigured. */
  ensure(): Teammate {
    const existing = this.get()
    if (existing) return existing
    const person = this.deps.userName()
    const t = this.deps.store.createTeammate({
      name: 'My avatar',
      role: 'Personal Avatar',
      avatar: `face:${person}-avatar`,
      color: '#7c8cf8',
      instructions: instructionsFor(person, ''),
      boundaries: 'Do not act for the person outside this app. Do not share what you know about them unless they allowed it.',
      tools: AVATAR_TOOLS,
      approvalTools: ['write_file'],
      skillIds: [],
      model: null,
      kind: 'avatar'
    })
    return this.deps.store.setAvatarSetup(t.id, { done: false, visibility: 'private', materials: [], profile: '', learnedAt: null })
  }

  /** Reads the chosen materials, writes a profile and memories, and finishes setup. */
  async learn(input: AvatarLearnInput): Promise<Teammate> {
    const { store } = this.deps
    const avatar = this.ensure()
    const name = input.name.trim() || 'My avatar'
    const parts: string[] = []
    const used: string[] = []
    const skipped: string[] = []
    for (const path of input.files) {
      const ext = extname(path).toLowerCase()
      const size = (await stat(path)).size
      if (!AVATAR_FILE_TYPES.includes(ext) || size > MAX_FILE_BYTES) {
        skipped.push(basename(path))
        continue
      }
      const raw = await readFile(path, 'utf8')
      const text = ext === '.html' || ext === '.htm' ? raw.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ') : raw
      parts.push(`### ${basename(path)}\n${text.replace(/\s+\n/g, '\n').trim()}`)
      used.push(basename(path))
    }
    if (input.text.trim()) {
      parts.push(`### Pasted by the person\n${input.text.trim()}`)
      used.push('Pasted text')
    }
    if (parts.length === 0) {
      throw new Error(
        skipped.length
          ? `None of those files can be read as text (${skipped.join(', ')}). Use ${AVATAR_FILE_TYPES.slice(0, 6).join(', ')} and similar, or paste text.`
          : 'Add at least one file or paste some of your writing.'
      )
    }

    const person = this.deps.userName()
    const { client, model: fallback } = this.deps.planner()
    // The avatar learns with the model chosen for it, if any.
    const model = this.get()?.model || fallback
    const res = await client.chat.completions.create({
      model,
      temperature: 0.2,
      messages: [
        {
          role: 'system',
          content:
            `You build a personal profile of ${person} from materials they chose to share (their messages, notes, documents). ` +
            'Only state what the materials support. Describe them in the third person. ' +
            'Reply with JSON only: {"profile": string, "facts": string[]}. ' +
            'profile is Markdown with these sections: "## Work" (role, projects, responsibilities), "## People" (who they work with and how), ' +
            '"## Preferences" (tools, habits, priorities), "## How they write" (tone, length, structure, typical greetings and sign-offs, 2 or 3 short example phrases in their words). ' +
            `facts is up to ${MAX_FACTS} short standalone facts worth remembering.`
        },
        { role: 'user', content: truncate(parts.join('\n\n'), MAX_MATERIAL_CHARS) }
      ]
    })
    const out = extractJson(res.choices[0]?.message?.content ?? '') as { profile?: string; facts?: unknown[] }
    const profile = String(out.profile ?? '').trim()
    if (!profile) throw new Error('The model could not build a profile from those materials. Try adding more of your own writing.')

    const memory = this.deps.memory()
    const facts = (out.facts ?? []).map(String).filter((f) => f.trim()).slice(0, MAX_FACTS)
    let saved = 0
    if (memory) for (const f of facts) saved += (await memory.add(avatar.id, f, { infer: false }).catch(() => [])).length ? 1 : 0
    // Memory may still be starting up: keep the facts in the profile so nothing is lost.
    const fullProfile = saved === 0 && facts.length ? `${profile}\n\n## Key facts\n${facts.map((f) => `- ${f}`).join('\n')}` : profile

    store.updateTeammate(avatar.id, { name, ...(input.avatar ? { avatar: input.avatar } : {}), instructions: instructionsFor(person, fullProfile) })
    const prev = avatar.avatarSetup
    const done = store.setAvatarSetup(avatar.id, {
      done: true,
      visibility: input.visibility,
      materials: [...new Set([...(prev?.materials ?? []), ...used])],
      profile: fullProfile,
      learnedAt: new Date().toISOString()
    })
    store.log('avatar.learned', `${name} learned from ${used.length} source${used.length === 1 ? '' : 's'}${skipped.length ? ` (skipped ${skipped.length})` : ''}`, avatar.id)
    return done
  }

  setVisibility(visibility: AvatarSetup['visibility']): Teammate {
    const avatar = this.ensure()
    const cur = avatar.avatarSetup ?? { done: false, visibility, materials: [], profile: '', learnedAt: null }
    return this.deps.store.setAvatarSetup(avatar.id, { ...cur, visibility })
  }

  /** Forgets the profile (memories stay until removed on the Memory tab). */
  reset(): Teammate {
    const avatar = this.ensure()
    this.deps.store.updateTeammate(avatar.id, { instructions: instructionsFor(this.deps.userName(), '') })
    return this.deps.store.setAvatarSetup(avatar.id, { done: false, visibility: 'private', materials: [], profile: '', learnedAt: null })
  }
}
