import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync, cpSync } from 'node:fs'
import { basename, dirname, join, relative, sep } from 'node:path'
import type { MarketSkill, Skill } from '@shared/types'
import type { Store } from './store'

/** Public, free directory of Agent Skills (SKILL.md). No key needed. */
const SKILLS_API = 'https://skills.sh/api/search'
/** skills.sh needs a query, so "Popular" merges a few broad searches. */
const POPULAR_QUERIES = ['pdf', 'docx', 'research', 'writing', 'frontend', 'testing', 'marketing', 'data', 'design', 'brainstorm', 'review', 'excel']
const MAX_FILES = 80
const SEARCH_TTL_MS = 10 * 60_000
/** The categories shown as chips in the Skill Market. Each is one skills.sh search. */
export const SKILL_CATEGORIES = POPULAR_QUERIES

interface RawSkill {
  id: string
  source: string
  name: string
  installs?: number
}
const MAX_FILE_BYTES = 1_000_000

export interface ParsedSkill {
  name: string
  description: string
  body: string
}

/** Reads the YAML front matter (name, description) and body of a SKILL.md. */
export function parseSkillMd(text: string, fallbackName: string): ParsedSkill {
  const m = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text)
  if (!m) return { name: fallbackName, description: '', body: text.trim() }
  const meta: Record<string, string> = {}
  const lines = m[1].split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const kv = /^([A-Za-z_-]+):\s*(.*)$/.exec(lines[i])
    if (!kv) continue
    let v = kv[2].trim()
    if (v === '|' || v === '>' || v === '|-' || v === '>-') {
      const block: string[] = []
      while (i + 1 < lines.length && /^\s+/.test(lines[i + 1])) block.push(lines[++i].trim())
      v = block.join(v.startsWith('|') ? '\n' : ' ')
    }
    meta[kv[1].toLowerCase()] = v.replace(/^["']|["']$/g, '')
  }
  return { name: meta.name || fallbackName, description: meta.description || '', body: m[2].trim() }
}

/** Where installed skills keep their files (SKILL.md plus scripts and references). */
export function skillsRoot(workspaceDir: string): string {
  return join(workspaceDir, 'skills')
}

export function skillDir(workspaceDir: string, skillId: string): string {
  return join(skillsRoot(workspaceDir), skillId)
}

/** Lists a skill's bundled files (relative paths), excluding SKILL.md itself. */
export function skillFiles(workspaceDir: string, skillId: string): string[] {
  const root = skillDir(workspaceDir, skillId)
  if (!existsSync(root)) return []
  const out: string[] = []
  const walk = (d: string): void => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name)
      if (e.isDirectory()) walk(p)
      else out.push(relative(root, p).split(sep).join('/'))
    }
  }
  walk(root)
  return out.filter((f) => f !== 'SKILL.md').sort()
}

export class SkillLibrary {
  constructor(
    private readonly store: Store,
    private readonly workspaceDir: string,
    private readonly githubToken: () => string | null,
    private readonly fetchImpl: typeof fetch = fetch
  ) {
    mkdirSync(skillsRoot(workspaceDir), { recursive: true })
  }

  // ---------- Skill Market (skills.sh) ----------
  /** Recent searches, so switching categories or retyping a query is instant. */
  private cache = new Map<string, { at: number; skills: RawSkill[] }>()

  private async searchTerm(term: string): Promise<RawSkill[]> {
    const key = term.toLowerCase()
    const hit = this.cache.get(key)
    if (hit && Date.now() - hit.at < SEARCH_TTL_MS) return hit.skills
    const res = await this.fetchImpl(`${SKILLS_API}?q=${encodeURIComponent(term)}`, { headers: { 'user-agent': 'Teamly-desktop' }, signal: AbortSignal.timeout(10_000) })
    if (!res.ok) throw new Error(`Skill Market search failed (HTTP ${res.status})`)
    const data = (await res.json()) as { skills?: RawSkill[] }
    const skills = data.skills ?? []
    this.cache.set(key, { at: Date.now(), skills })
    return skills
  }

  private toMarket(list: RawSkill[]): MarketSkill[] {
    const seen = new Map<string, MarketSkill>()
    for (const s of list) {
      if (!seen.has(s.id)) seen.set(s.id, { id: s.id, name: s.name, source: s.source, installs: s.installs ?? 0, installed: !!this.store.skillBySource(s.id) })
    }
    return [...seen.values()]
  }

  /** The popular list as last fetched, from disk: shown at once while a fresh copy loads. */
  cachedPopular(): MarketSkill[] {
    const file = join(this.workspaceDir, 'cache', 'skills-popular.json')
    if (!existsSync(file)) return []
    try {
      return this.toMarket(JSON.parse(readFileSync(file, 'utf8')) as RawSkill[])
    } catch {
      return []
    }
  }

  /**
   * Searches skills.sh. With no query, merges the broad category searches into a "Popular" list.
   * One failing search doesn't sink the rest; only if all fail is it an error.
   */
  async search(query: string): Promise<MarketSkill[]> {
    const q = query.trim()
    const queries = q.length >= 2 ? [q] : POPULAR_QUERIES
    const settled = await Promise.allSettled(queries.map((term) => this.searchTerm(term)))
    const ok = settled.filter((r): r is PromiseFulfilledResult<RawSkill[]> => r.status === 'fulfilled').map((r) => r.value)
    if (ok.length === 0) throw (settled[0] as PromiseRejectedResult).reason as Error
    if (q.length >= 2) return this.toMarket(ok.flat())
    const raw = ok.flat().sort((a, b) => (b.installs ?? 0) - (a.installs ?? 0))
    const all = this.toMarket(raw).slice(0, 60)
    try {
      mkdirSync(join(this.workspaceDir, 'cache'), { recursive: true })
      writeFileSync(join(this.workspaceDir, 'cache', 'skills-popular.json'), JSON.stringify(raw.slice(0, 120)))
    } catch {
      // the disk cache is only a speed-up
    }
    return all
  }

  private async gh(url: string): Promise<Response> {
    const token = this.githubToken()
    return this.fetchImpl(url, {
      headers: { 'user-agent': 'Teamly-desktop', accept: 'application/vnd.github+json', ...(token ? { authorization: `Bearer ${token}` } : {}) }
    })
  }

  /** Installs "owner/repo/skillId" from GitHub: finds its folder, downloads SKILL.md and its files. */
  async install(marketId: string): Promise<Skill> {
    const existing = this.store.skillBySource(marketId)
    if (existing) return existing
    const parts = marketId.split('/')
    if (parts.length < 3) throw new Error('Unknown skill id')
    const [owner, repo] = parts
    const skillName = parts.slice(2).join('/')
    const treeRes = await this.gh(`https://api.github.com/repos/${owner}/${repo}/git/trees/HEAD?recursive=1`)
    if (treeRes.status === 403 || treeRes.status === 429)
      throw new Error('GitHub is rate-limiting downloads. Add a GitHub token in Settings → Connectors and try again.')
    if (!treeRes.ok) throw new Error(`Could not read ${owner}/${repo} on GitHub (HTTP ${treeRes.status}).`)
    const tree = (await treeRes.json()) as { tree: { path: string; type: string; size?: number }[] }
    const skillMds = tree.tree.filter((t) => t.type === 'blob' && /(^|\/)SKILL\.md$/i.test(t.path))
    const leaf = skillName.split('/').pop()!.toLowerCase()
    const match =
      skillMds.find((t) => basename(dirname(t.path)).toLowerCase() === leaf) ??
      skillMds.find((t) => t.path.toLowerCase().includes(`/${leaf}/`)) ??
      (skillMds.length === 1 ? skillMds[0] : undefined)
    if (!match) throw new Error(`No SKILL.md for "${skillName}" in ${owner}/${repo}.`)
    const folder = dirname(match.path) === '.' ? '' : dirname(match.path)
    const files = tree.tree
      .filter((t) => t.type === 'blob' && (folder === '' ? !t.path.includes('/') || t.path === match.path : t.path.startsWith(folder + '/')))
      .filter((t) => (t.size ?? 0) <= MAX_FILE_BYTES)
      .slice(0, MAX_FILES)

    const raw = async (path: string): Promise<Buffer> => {
      const res = await this.fetchImpl(`https://raw.githubusercontent.com/${owner}/${repo}/HEAD/${path.split('/').map(encodeURIComponent).join('/')}`)
      if (!res.ok) throw new Error(`Download failed for ${path} (HTTP ${res.status})`)
      return Buffer.from(await res.arrayBuffer())
    }
    const md = (await raw(match.path)).toString('utf8')
    const parsed = parseSkillMd(md, leaf)
    const skill = this.store.upsertSkill({ name: parsed.name, description: parsed.description, instructions: parsed.body, builtin: false, source: marketId })
    const dir = skillDir(this.workspaceDir, skill.id)
    mkdirSync(dir, { recursive: true })
    for (const f of files) {
      const rel = folder ? f.path.slice(folder.length + 1) : f.path
      const target = join(dir, ...rel.split('/'))
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, await raw(f.path))
    }
    this.store.log('skill.installed', `Installed skill "${skill.name}" from ${owner}/${repo}`)
    return skill
  }

  /** Adds a skill from a folder that holds a SKILL.md, or from a single .md file. */
  upload(path: string, source = 'upload'): Skill {
    const isDir = statSync(path).isDirectory()
    const mdPath = isDir ? join(path, 'SKILL.md') : path
    if (!existsSync(mdPath)) throw new Error('That folder has no SKILL.md.')
    const parsed = parseSkillMd(readFileSync(mdPath, 'utf8'), basename(isDir ? path : dirname(path)))
    const skill = this.store.upsertSkill({ name: parsed.name, description: parsed.description, instructions: parsed.body, builtin: false, source })
    const dir = skillDir(this.workspaceDir, skill.id)
    mkdirSync(dir, { recursive: true })
    if (isDir) cpSync(path, dir, { recursive: true, filter: (src) => !/[\\/](node_modules|\.git)([\\/]|$)/.test(src) })
    else writeFileSync(join(dir, 'SKILL.md'), readFileSync(mdPath))
    this.store.log('skill.installed', `${source === 'upload' ? 'Uploaded' : 'Added'} skill "${skill.name}"`)
    return skill
  }

  /** Installs the skills bundled with Teamly (one folder per skill), skipping ones already installed. */
  installBundled(root: string): Skill[] {
    if (!existsSync(root)) return []
    const out: Skill[] = []
    for (const name of readdirSync(root)) {
      const dir = join(root, name)
      if (!statSync(dir).isDirectory() || !existsSync(join(dir, 'SKILL.md'))) continue
      if (this.store.skillBySource(`bundled:${name}`)) continue
      out.push(this.upload(dir, `bundled:${name}`))
    }
    return out
  }

  remove(id: string): void {
    this.store.deleteSkill(id)
    rmSync(skillDir(this.workspaceDir, id), { recursive: true, force: true })
  }

  /** Gives a skill to every teammate (used right after installing). */
  assignToAll(skillId: string): void {
    for (const t of this.store.listTeammates()) {
      if (!t.skillIds.includes(skillId)) this.store.updateTeammate(t.id, { skillIds: [...t.skillIds, skillId] })
    }
  }

  /** What use_skill returns: the instructions plus where its files live. */
  load(skill: Skill): string {
    const files = skillFiles(this.workspaceDir, skill.id)
    const dir = skillDir(this.workspaceDir, skill.id)
    return [
      `# Skill: ${skill.name}`,
      skill.instructions,
      files.length
        ? `\n## Bundled files\nFolder: ${dir}\nRead one with read_skill_file. Scripts can be run with run_command using the full path.\n${files.map((f) => `- ${f}`).join('\n')}`
        : ''
    ].join('\n\n')
  }

  readFile(skill: Skill, rel: string): string {
    const root = skillDir(this.workspaceDir, skill.id)
    const target = join(root, ...rel.split(/[\\/]/))
    const r = relative(root, target)
    if (r.startsWith('..') || r === '') throw new Error('That path is outside the skill.')
    if (!existsSync(target)) throw new Error(`No file "${rel}" in this skill.`)
    return readFileSync(target, 'utf8')
  }
}
