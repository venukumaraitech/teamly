import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import type { InstalledPlugin, MarketPlugin, McpServerInput } from '@shared/types'
import type { McpManager } from './mcp'
import { parseSkillMd, type SkillLibrary } from './skills'
import type { Store } from './store'

/**
 * The Plugin Market reads the open Claude Code plugin format: a marketplace.json listing plugins, each a folder
 * with skills/<name>/SKILL.md, commands/*.md and an .mcp.json of MCP servers. Teamly turns skills and commands
 * into skills and the MCP servers into connectors.
 */
const MARKETPLACES = [{ repo: 'anthropics/claude-plugins-official', ref: 'main' }]
const CACHE_MS = 60 * 60_000
const MAX_FILES = 300
const MAX_BYTES = 2_000_000

type Source = string | { source: string; url?: string; repo?: string; path?: string; ref?: string; sha?: string }

interface MarketEntry {
  name: string
  description?: string
  category?: string
  homepage?: string
  author?: { name?: string }
  source: Source
}

interface Resolved {
  repo: string
  ref: string
  path: string
}

interface McpConfig {
  type?: string
  url?: string
  command?: string
  args?: string[]
  env?: Record<string, string>
  headers?: Record<string, string>
}

const githubRepo = (url: string): string | null => /github\.com[/:]([^/]+\/[^/.]+?)(?:\.git)?\/?$/.exec(url)?.[1] ?? null

export class PluginLibrary {
  private cache: { at: number; entries: (MarketEntry & { market: (typeof MARKETPLACES)[number] })[] } | null = null

  constructor(
    private readonly workspaceDir: string,
    private readonly store: Store,
    private readonly skills: SkillLibrary,
    private readonly mcp: () => McpManager,
    private readonly githubToken: () => string | null,
    private readonly fetchImpl: typeof fetch = fetch
  ) {}

  private file(): string {
    return join(this.workspaceDir, 'plugins.json')
  }

  installed(): InstalledPlugin[] {
    if (!existsSync(this.file())) return []
    try {
      return JSON.parse(readFileSync(this.file(), 'utf8')) as InstalledPlugin[]
    } catch {
      return []
    }
  }

  private saveInstalled(list: InstalledPlugin[]): void {
    writeFileSync(this.file(), JSON.stringify(list, null, 2))
  }

  private headers(): Record<string, string> {
    const token = this.githubToken()
    return { 'user-agent': 'Teamly-desktop', accept: 'application/vnd.github+json', ...(token ? { authorization: `Bearer ${token}` } : {}) }
  }

  private async entries(): Promise<NonNullable<PluginLibrary['cache']>['entries']> {
    if (this.cache && Date.now() - this.cache.at < CACHE_MS) return this.cache.entries
    const disk = join(this.workspaceDir, 'cache', 'plugin-market.json')
    // A copy on disk opens the page instantly after a restart; it is refreshed in the background.
    if (!this.cache && existsSync(disk)) {
      try {
        this.cache = JSON.parse(readFileSync(disk, 'utf8')) as NonNullable<PluginLibrary['cache']>
        if (Date.now() - this.cache.at > CACHE_MS) void this.refresh(disk).catch(() => undefined)
        return this.cache.entries
      } catch {
        this.cache = null
      }
    }
    try {
      return await this.refresh(disk)
    } catch (err) {
      if (this.cache) return this.cache.entries
      throw err
    }
  }

  /** Loads every marketplace at once and saves the result to disk. */
  private async refresh(disk: string): Promise<NonNullable<PluginLibrary['cache']>['entries']> {
    const lists = await Promise.all(
      MARKETPLACES.map(async (market) => {
        const res = await this.fetchImpl(`https://raw.githubusercontent.com/${market.repo}/${market.ref}/.claude-plugin/marketplace.json`)
        if (!res.ok) throw new Error(`Could not load the plugin marketplace (HTTP ${res.status})`)
        const data = (await res.json()) as { plugins?: MarketEntry[] }
        return (data.plugins ?? []).map((p) => ({ ...p, market }))
      })
    )
    const all = lists.flat()
    this.cache = { at: Date.now(), entries: all }
    try {
      mkdirSync(dirname(disk), { recursive: true })
      writeFileSync(disk, JSON.stringify(this.cache))
    } catch {
      // The disk copy is only a speed-up.
    }
    return all
  }

  private resolve(e: MarketEntry & { market: (typeof MARKETPLACES)[number] }): Resolved | null {
    const s = e.source
    if (typeof s === 'string') return { repo: e.market.repo, ref: e.market.ref, path: s.replace(/^\.\//, '').replace(/\/$/, '') }
    const repo = s.repo ?? (s.url ? githubRepo(s.url) : null)
    if (!repo) return null
    if (s.source === 'url' || s.source === 'github') return { repo, ref: s.sha ?? s.ref ?? 'HEAD', path: '' }
    if (s.source === 'git-subdir') return { repo, ref: s.sha ?? s.ref ?? 'HEAD', path: (s.path ?? '').replace(/^\.\//, '').replace(/\/$/, '') }
    return null
  }

  async market(query = ''): Promise<MarketPlugin[]> {
    const q = query.trim().toLowerCase()
    const have = new Set(this.installed().map((p) => p.name))
    return (await this.entries())
      .filter((e) => !q || `${e.name} ${e.description ?? ''} ${e.category ?? ''} ${e.author?.name ?? ''}`.toLowerCase().includes(q))
      .map((e) => ({
        id: e.name,
        name: e.name,
        description: (e.description ?? '').replace(/â€”/g, '—').replace(/â€™/g, '’'),
        category: e.category || 'other',
        author: e.author?.name ?? '',
        homepage: e.homepage ?? (typeof e.source === 'object' && e.source.url ? e.source.url.replace(/\.git$/, '') : null),
        installable: !!this.resolve(e),
        installed: have.has(e.name)
      }))
  }

  private logoJobs = new Map<string, Promise<string | null>>()

  /**
   * The plugin's own logo as a data URL, or null. Tried in order: the GitHub organisation that
   * publishes it (usually the company logo), then its website's icon. Saved on disk after the
   * first download; plugin and site names are the only things sent.
   */
  logo(name: string): Promise<string | null> {
    const safe = name.replace(/[^a-z0-9._-]/gi, '_')
    const file = join(this.workspaceDir, 'cache', 'logos', `${safe}.txt`)
    if (existsSync(file)) {
      const saved = readFileSync(file, 'utf8')
      return Promise.resolve(saved === 'none' ? null : saved)
    }
    let job = this.logoJobs.get(name)
    if (!job) {
      job = this.fetchLogo(name).then((url) => {
        try {
          mkdirSync(dirname(file), { recursive: true })
          writeFileSync(file, url ?? 'none')
        } catch {
          // Only a cache.
        }
        return url
      })
      this.logoJobs.set(name, job)
    }
    return job
  }

  private async fetchLogo(name: string): Promise<string | null> {
    const entry = (await this.entries().catch(() => [])).find((e) => e.name === name)
    if (!entry) return null
    const tries: string[] = []
    const src = entry.source
    const repoUrl = typeof src === 'object' ? (src.url ?? (src.repo ? `https://github.com/${src.repo}` : null)) : null
    const owner = repoUrl ? githubRepo(repoUrl)?.split('/')[0] : null
    // Plugins kept in Anthropic's own repository are third-party products listed under "external_plugins".
    const external = typeof src === 'string' && src.includes('external_plugins')
    if (owner && !/^anthropics?$/i.test(owner)) tries.push(`https://github.com/${owner}.png?size=96`)
    let host: string | null = null
    try {
      host = entry.homepage ? new URL(entry.homepage).host : null
    } catch {
      host = null
    }
    if (host && !/(^|\.)github\.com$|^claude\.com$|^goo\.gle$/.test(host))
      tries.push(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(host.replace(/^(www|docs|developer|developers|dev|help|skills)\./, ''))}&sz=64`)
    if (external) tries.push(`https://github.com/${encodeURIComponent(name)}.png?size=96`)
    for (const url of tries) {
      try {
        const res = await this.fetchImpl(url, { signal: AbortSignal.timeout(8000) })
        const type = res.headers.get('content-type') ?? ''
        if (!res.ok || !type.startsWith('image/')) continue
        const bytes = Buffer.from(await res.arrayBuffer())
        // Tiny files are generic placeholder icons.
        if (bytes.length < 300) continue
        return `data:${type.split(';')[0]};base64,${bytes.toString('base64')}`
      } catch {
        // Try the next source.
      }
    }
    return null
  }

  /** Downloads a plugin and adds its skills, commands and MCP servers. */
  async install(name: string, assignAll: boolean): Promise<InstalledPlugin> {
    const existing = this.installed().find((p) => p.name === name)
    if (existing) return existing
    const entry = (await this.entries()).find((e) => e.name === name)
    if (!entry) throw new Error(`No plugin called "${name}"`)
    const src = this.resolve(entry)
    if (!src) throw new Error('This plugin is not hosted on GitHub, so Teamly cannot install it yet.')

    const treeRes = await this.fetchImpl(`https://api.github.com/repos/${src.repo}/git/trees/${encodeURIComponent(src.ref)}?recursive=1`, { headers: this.headers() })
    if (treeRes.status === 403 || treeRes.status === 429) throw new Error('GitHub is rate-limiting downloads. Add a GitHub token in Settings and try again.')
    if (!treeRes.ok) throw new Error(`Could not read ${src.repo} (HTTP ${treeRes.status})`)
    const tree = (await treeRes.json()) as { tree: { path: string; type: string; size?: number }[] }
    const prefix = src.path ? `${src.path}/` : ''
    const wanted = tree.tree.filter((f) => {
      if (f.type !== 'blob' || !f.path.startsWith(prefix) || (f.size ?? 0) > MAX_BYTES) return false
      const rel = f.path.slice(prefix.length)
      return /^skills\//.test(rel) || /^commands\/[^/]+\.md$/.test(rel) || rel === '.mcp.json' || rel === '.claude-plugin/plugin.json'
    })
    if (wanted.length === 0) throw new Error('This plugin has no skills, commands or MCP servers Teamly can use.')
    if (wanted.length > MAX_FILES) throw new Error(`This plugin is too large to install (${wanted.length} files).`)

    const root = join(this.workspaceDir, 'plugins', name)
    rmSync(root, { recursive: true, force: true })
    for (const f of wanted) {
      const res = await this.fetchImpl(`https://raw.githubusercontent.com/${src.repo}/${src.ref}/${f.path}`, { headers: { 'user-agent': 'Teamly-desktop' } })
      if (!res.ok) throw new Error(`Could not download ${f.path} (HTTP ${res.status})`)
      const dest = join(root, f.path.slice(prefix.length))
      mkdirSync(dirname(dest), { recursive: true })
      writeFileSync(dest, Buffer.from(await res.arrayBuffer()))
    }

    const skillIds: string[] = []
    // skills/<name>/SKILL.md
    const skillsDir = join(root, 'skills')
    if (existsSync(skillsDir)) {
      for (const d of readdirSync(skillsDir)) {
        if (!existsSync(join(skillsDir, d, 'SKILL.md'))) continue
        const source = `plugin:${name}/${d}`
        skillIds.push((this.store.skillBySource(source) ?? this.skills.upload(join(skillsDir, d), source)).id)
      }
    }
    // commands/*.md are prompt recipes; each becomes a skill.
    const cmdDir = join(root, 'commands')
    if (existsSync(cmdDir)) {
      for (const f of readdirSync(cmdDir).filter((x) => x.endsWith('.md'))) {
        const parsed = parseSkillMd(readFileSync(join(cmdDir, f), 'utf8'), basename(f, '.md'))
        const cmd = basename(f, '.md')
        const s = this.store.upsertSkill({
          name: `${name}:${cmd}`,
          description: parsed.description || `The /${cmd} command from the ${name} plugin.`,
          instructions: parsed.body.replace(/\$ARGUMENTS/g, '(the details of the current task)'),
          builtin: false,
          source: `plugin:${name}/cmd/${cmd}`
        })
        skillIds.push(s.id)
      }
    }

    // MCP servers from .mcp.json or plugin.json
    const serverIds: string[] = []
    const needs: string[] = []
    for (const [serverName, cfg] of Object.entries(this.mcpConfigs(root))) {
      const input = this.toConnector(`${serverName}`, cfg, root, name, needs)
      if (!input) continue
      const saved = await this.mcp().saveServer(input)
      serverIds.push(saved.id)
    }

    if (assignAll) {
      for (const id of skillIds) this.skills.assignToAll(id)
      for (const t of this.store.listTeammates()) {
        const keys = serverIds.map((id) => `mcp:${id}`)
        if (keys.length) this.store.updateTeammate(t.id, { tools: [...new Set([...t.tools, ...keys])], approvalTools: [...new Set([...t.approvalTools, ...keys])] })
      }
    }
    const plugin: InstalledPlugin = { name, skillIds, serverIds, needs: [...new Set(needs)], installedAt: Date.now() }
    this.saveInstalled([...this.installed(), plugin])
    this.store.log('skill.installed', `Installed plugin "${name}": ${skillIds.length} skill(s), ${serverIds.length} connector(s)`)
    return plugin
  }

  async remove(name: string): Promise<void> {
    const p = this.installed().find((x) => x.name === name)
    if (!p) return
    for (const id of p.skillIds) this.skills.remove(id)
    for (const id of p.serverIds) await this.mcp().remove(id)
    rmSync(join(this.workspaceDir, 'plugins', name), { recursive: true, force: true })
    this.saveInstalled(this.installed().filter((x) => x.name !== name))
    this.store.emit({ type: 'skills' })
  }

  private mcpConfigs(root: string): Record<string, McpConfig> {
    const read = (p: string): Record<string, unknown> | null => {
      try {
        return JSON.parse(readFileSync(p, 'utf8')) as Record<string, unknown>
      } catch {
        return null
      }
    }
    const out: Record<string, McpConfig> = {}
    const mcp = existsSync(join(root, '.mcp.json')) ? read(join(root, '.mcp.json')) : null
    if (mcp) Object.assign(out, (mcp.mcpServers as Record<string, McpConfig>) ?? (mcp as Record<string, McpConfig>))
    const manifest = existsSync(join(root, '.claude-plugin', 'plugin.json')) ? read(join(root, '.claude-plugin', 'plugin.json')) : null
    if (manifest && typeof manifest.mcpServers === 'object' && manifest.mcpServers) Object.assign(out, manifest.mcpServers as Record<string, McpConfig>)
    return out
  }

  /** Static values are stored; ${VAR} values become settings the user fills in on the Connectors page. */
  private toConnector(serverName: string, cfg: McpConfig, root: string, plugin: string, needs: string[]): McpServerInput | null {
    const fill = (v: string): string => v.replace(/\$\{CLAUDE_PLUGIN_ROOT\}/g, root)
    const secrets: Record<string, string> = {}
    for (const [k, v] of Object.entries(cfg.env ?? cfg.headers ?? {})) {
      if (/\$\{[A-Z0-9_]+\}/.test(v) && !/CLAUDE_PLUGIN_ROOT/.test(v)) needs.push(`${serverName}: ${k}`)
      else secrets[k] = fill(v)
    }
    const base = { name: serverName, description: `From the ${plugin} plugin.`, secrets, enabled: true, origin: `plugin:${plugin}` }
    if (cfg.url && (cfg.type === undefined || /http|sse/.test(cfg.type))) return { ...base, transport: 'http', command: null, args: [], url: fill(cfg.url) }
    if (cfg.command) return { ...base, transport: 'stdio', command: fill(cfg.command), args: (cfg.args ?? []).map(fill), url: null }
    return null
  }
}
