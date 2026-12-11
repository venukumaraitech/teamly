import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { copyFile, mkdir, readdir, rm, stat } from 'node:fs/promises'
import { basename, extname, join, relative, sep } from 'node:path'
import OpenAI from 'openai'
import type {
  ConnectorStatus,
  DashboardData,
  Group,
  GroupInput,
  MemoryItem,
  RecordedStep,
  Recording,
  SettingsPatch,
  Skill,
  Teammate,
  TeammateInput,
  Trigger,
  WorkFile
} from '@shared/types'
import { Agent } from './agent'
import { AvatarService } from './avatar'
import { FlowEngine } from './flows'
import { openDatabase } from './db'
import { LocalEmbedder, type Embedder } from './embedder'
import { GitHubService } from './github'
import { KnowledgeBase } from './knowledge'
import { McpManager } from './mcp'
import { Mem0Local, Mem0Platform, type MemoryBackend } from './memory'
import { BUILTIN_SKILLS, TEMPLATES } from './presets'
import { DEFAULT_CONNECTORS } from './catalog'
import { PluginLibrary } from './plugins'
import { SettingsStore, type SecretBox } from './settings'
import { SkillLibrary } from './skills'
import { SlackService } from './slack'
import { Store } from './store'
import { filesDirFor, safePath, toolInfo } from './tools'
import { LocalApi, Scheduler, fireTrigger } from './triggers'
import { newToken } from './util'

export interface CoreOptions {
  workspaceDir: string
  modelsDir: string
  secretBox: SecretBox
  /** Tests inject these. */
  embedder?: Embedder
  openai?: (baseURL: string, apiKey: string) => OpenAI
  fetch?: typeof fetch
  /** Folder of skills shipped with the app, installed on first run. */
  defaultSkillsDir?: string
  /** Opens a URL in the user's browser (connector sign-in). */
  openUrl?: (url: string) => void
  /** Set false to skip installing default skills and connectors (tests). */
  installDefaults?: boolean
  /** Records and replays browser routines (the desktop app provides it; absent in tests). */
  browser?: BrowserAutomation
  /** Prints HTML to PDF (the desktop app provides it; tests inject a fake). */
  renderPdf?: (html: string) => Promise<Buffer>
  renderImage?: (html: string) => Promise<Buffer>
  /** False keeps conversions in-process (tests). */
  useOfficeApps?: boolean
}

export interface BrowserAutomation {
  readonly recording: boolean
  start(url: string): void
  go(url: string): void
  stop(): { startUrl: string; steps: RecordedStep[] }
  replay(rec: Recording, values: Record<string, string>): Promise<string>
}

/** Bump when Teamly ships new default skills or connectors, so existing workspaces pick them up. */
const DEFAULTS_VERSION = '1'

/**
 * Teamly's engine, independent of Electron. Everything lives in the workspace folder:
 *   teamly.db          teammates, chats, tasks, approvals, activity, knowledge vectors
 *   mem0-*.db          Mem0 memory (local mode)
 *   teammates/<id>/    each teammate's working files
 *   settings.json, secrets.json (encrypted BYOK keys)
 */
export class TeamlyCore {
  readonly settings: SettingsStore
  readonly store: Store
  readonly embedder: Embedder
  readonly knowledge: KnowledgeBase
  readonly agent: Agent
  readonly scheduler: Scheduler
  readonly api: LocalApi
  readonly slack: SlackService
  readonly skills: SkillLibrary
  readonly mcp: McpManager
  readonly plugins: PluginLibrary
  readonly flows: FlowEngine
  get browser(): BrowserAutomation | undefined {
    return this.opts.browser
  }
  readonly avatar: AvatarService
  private memoryBackend: MemoryBackend | null = null
  private githubService: GitHubService | null = null
  status: ConnectorStatus = { slack: 'off', github: 'off', embedder: 'loading', api: 'off' }

  constructor(private readonly opts: CoreOptions) {
    mkdirSync(opts.workspaceDir, { recursive: true })
    this.settings = new SettingsStore(opts.workspaceDir, opts.secretBox)
    this.store = new Store(openDatabase(join(opts.workspaceDir, 'teamly.db')))
    this.embedder = opts.embedder ?? new LocalEmbedder(opts.modelsDir)
    this.knowledge = new KnowledgeBase(this.store, this.embedder)
    this.skills = new SkillLibrary(this.store, opts.workspaceDir, () => this.settings.secret('githubToken'), opts.fetch ?? fetch)
    this.plugins = new PluginLibrary(opts.workspaceDir, this.store, this.skills, () => this.mcp, () => this.settings.secret('githubToken'), opts.fetch ?? fetch)
    this.mcp = new McpManager(opts.workspaceDir, opts.secretBox, this.store, opts.fetch ?? fetch, opts.openUrl)
    this.agent = new Agent({
      store: this.store,
      skills: this.skills,
      mcp: () => this.mcp,
      prefs: () => {
        const s = this.settings.get()
        return { responseLanguage: s.responseLanguage, selfEvolve: s.selfEvolve }
      },
      llm: (t) => this.llm(t),
      memory: () => this.memory(),
      toolContext: (t) => ({
        teammate: t,
        filesDir: t.workDir || this.filesDir(t.id),
        memory: () => this.memory(),
        knowledge: this.knowledge,
        github: () => this.github(),
        slackPost: this.slack.connected ? (c, txt, ts) => this.slack.post(c, txt, ts) : null,
        fetch: opts.fetch ?? fetch,
        recordings: () => this.store.listRecordings(),
        replay: opts.browser ? (rec, values) => opts.browser!.replay(rec, values) : null,
        renderPdf: opts.renderPdf ?? null,
        renderImage: opts.renderImage ?? null,
        useOfficeApps: opts.useOfficeApps
      })
    })
    const planner = (): { client: OpenAI; model: string } => ({ client: this.nimClient(), model: this.settings.get().defaultModel })
    this.flows = new FlowEngine({ store: this.store, agent: this.agent, planner })
    this.avatar = new AvatarService({ store: this.store, memory: () => this.memory(), planner, userName: () => this.settings.view().userName })
    this.scheduler = new Scheduler(this.store, this.agent)
    this.api = new LocalApi(this.store, this.agent, () => this.settings.secret('apiToken'))
    this.slack = new SlackService(this.store, this.agent, (s, e) => this.setStatus({ slack: s, slackError: e }))
    for (const s of BUILTIN_SKILLS) this.store.upsertSkill({ ...s, builtin: true })
  }

  async start(): Promise<void> {
    const recovered = this.store.recoverInterruptedTasks()
    if (recovered) this.store.log('recovery', `Marked ${recovered} interrupted task(s) as failed`)
    for (const run of this.store.listFlowRuns(undefined, 200).filter((r) => r.status === 'running'))
      this.store.updateFlowRun(run.id, { status: 'failed', error: 'Teamly closed while this run was in progress.' })
    if (this.opts.installDefaults !== false) this.avatar.ensure()
    if (!this.settings.secret('apiToken')) this.settings.setSecret('apiToken', newToken())
    this.scheduler.reload()
    await this.startApi()
    void this.loadEmbedder()
    await this.reconnect()
    await this.installDefaults()
    void this.mcp.startAll()
  }

  /**
   * First run (and after Teamly ships new defaults): bundled skills and the free, no-sign-in connectors.
   * A marker file records which defaults version was applied, so removing one later sticks.
   */
  private async installDefaults(): Promise<void> {
    const marker = join(this.opts.workspaceDir, '.defaults')
    const done = existsSync(marker) ? readFileSync(marker, 'utf8').trim() : ''
    if (done === DEFAULTS_VERSION || this.opts.installDefaults === false) return
    try {
      const skills = this.opts.defaultSkillsDir ? this.skills.installBundled(this.opts.defaultSkillsDir) : []
      for (const s of skills) this.skills.assignToAll(s.id)
      const servers = await this.mcp.installCatalog(DEFAULT_CONNECTORS)
      for (const s of servers) this.giveConnectorToAll(s.id)
      writeFileSync(marker, DEFAULTS_VERSION)
    } catch (err) {
      this.store.log('skill.error', `Could not set up the default skills and connectors: ${(err as Error).message}`)
    }
  }

  async stop(): Promise<void> {
    this.scheduler.stop()
    this.api.close()
    await this.mcp.stopAll()
    await this.slack.stop()
    this.store.db.close()
  }

  private setStatus(patch: Partial<ConnectorStatus>): void {
    this.status = { ...this.status, ...patch }
    this.store.emit({ type: 'connectors', status: this.status })
  }

  private async loadEmbedder(): Promise<void> {
    if (!(this.embedder instanceof LocalEmbedder)) return this.setStatus({ embedder: 'ready' })
    if (!LocalEmbedder.modelPresent(this.opts.modelsDir)) return this.setStatus({ embedder: 'missing' })
    try {
      await this.embedder.ready()
      this.setStatus({ embedder: 'ready' })
    } catch (err) {
      this.setStatus({ embedder: 'error', embedderError: (err as Error).message })
    }
  }

  private async startApi(): Promise<void> {
    try {
      await this.api.listen(this.settings.get().apiPort)
      this.setStatus({ api: 'listening' })
    } catch {
      this.setStatus({ api: 'error' })
    }
  }

  /** Re-reads keys and reconnects Slack, GitHub and Mem0. Called after settings change. */
  async reconnect(): Promise<void> {
    const s = this.settings
    this.memoryBackend = null
    const gh = s.secret('githubToken')
    this.githubService = gh ? new GitHubService(gh) : null
    if (this.githubService) {
      this.githubService
        .whoami()
        .then((u) => this.setStatus({ github: 'ready', githubUser: u }))
        .catch(() => this.setStatus({ github: 'error' }))
    } else this.setStatus({ github: 'off', githubUser: undefined })

    const bot = s.secret('slackBotToken')
    const app = s.secret('slackAppToken')
    if (bot && app) void this.slack.start(bot, app)
    else await this.slack.stop()
  }

  /** The folder a teammate works in: its chosen project folder, or its own folder in the workspace. */
  workDir(teammateId: string): string {
    const t = this.store.getTeammate(teammateId)
    if (!t) throw new Error('Teammate not found')
    if (t.workDir) {
      mkdirSync(t.workDir, { recursive: true })
      return t.workDir
    }
    return this.filesDir(teammateId)
  }

  /** Copies files the person picked or dropped into the teammate's uploads/ folder. Returns their paths relative to the work folder. */
  async attachFiles(teammateId: string, paths: string[]): Promise<string[]> {
    const dir = join(this.workDir(teammateId), 'uploads')
    await mkdir(dir, { recursive: true })
    const out: string[] = []
    for (const src of paths) {
      const st = await stat(src).catch(() => null)
      if (!st?.isFile()) continue
      if (st.size > 200 * 1024 * 1024) throw new Error(`${basename(src)} is over 200 MB.`)
      const ext = extname(src)
      const stem = basename(src, ext)
      let name = basename(src)
      for (let i = 2; existsSync(join(dir, name)); i++) name = `${stem} (${i})${ext}`
      await copyFile(src, join(dir, name))
      out.push(`uploads/${name}`)
    }
    return out
  }

  /** Files in a teammate's work folder, newest first. Skips dependency and version-control folders. */
  async listWorkFiles(teammateId: string): Promise<WorkFile[]> {
    const root = this.workDir(teammateId)
    const out: WorkFile[] = []
    const walk = async (dir: string, depth: number): Promise<void> => {
      if (depth > 6 || out.length >= 1000) return
      for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
        if (e.name.startsWith('.') || e.name === 'node_modules' || e.name === '__pycache__') continue
        const full = join(dir, e.name)
        if (e.isDirectory()) await walk(full, depth + 1)
        else if (e.isFile()) {
          const st = await stat(full).catch(() => null)
          if (st) out.push({ path: relative(root, full).split(sep).join('/'), absPath: full, size: st.size, modifiedAt: st.mtime.toISOString() })
        }
      }
    }
    await walk(root, 0)
    return out.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt))
  }

  /** Deletes a file from a teammate's work folder (moved to the system trash by the desktop app when it can). */
  async deleteWorkFile(teammateId: string, rel: string): Promise<void> {
    await rm(safePath(this.workDir(teammateId), rel), { force: true })
  }

  filesDir(teammateId: string): string {
    const dir = filesDirFor(this.opts.workspaceDir, teammateId)
    mkdirSync(dir, { recursive: true })
    return dir
  }

  private nimClient(): OpenAI {
    const key = this.settings.secret('nimKey')
    if (!key) throw new Error('No NVIDIA NIM API key yet. Add yours in Settings → AI model.')
    const base = this.settings.get().nimBaseUrl
    // The SDK default is a 10-minute timeout with 2 retries, which looks like a frozen app; runs also stop on their own when the model goes silent.
    return this.opts.openai ? this.opts.openai(base, key) : new OpenAI({ baseURL: base, apiKey: key, timeout: 5 * 60_000, maxRetries: 1 })
  }

  llm(t: Teammate): { client: OpenAI; model: string } {
    return { client: this.nimClient(), model: t.model || this.settings.get().defaultModel }
  }

  /** Times a tiny request so people can compare models before picking one. */
  async testModel(model: string): Promise<{ ms: number; ok: boolean; error?: string }> {
    const started = Date.now()
    try {
      await this.nimClient().chat.completions.create(
        { model, messages: [{ role: 'user', content: 'Reply with the single word: ok' }], max_tokens: 16 },
        { timeout: 90_000, maxRetries: 0 }
      )
      return { ms: Date.now() - started, ok: true }
    } catch (err) {
      return { ms: Date.now() - started, ok: false, error: (err as Error).message }
    }
  }

  async listModels(): Promise<string[]> {
    const page = await this.nimClient().models.list()
    const ids: string[] = []
    for await (const m of page) ids.push(m.id)
    return ids.filter((id) => !/embed|clip|guard|safety|rerank|retriever|detector|pii|translate|calibration/i.test(id)).sort()
  }

  memory(): MemoryBackend | null {
    if (this.memoryBackend) return this.memoryBackend
    const s = this.settings.get()
    const mem0Key = this.settings.secret('mem0Key')
    if (s.memoryMode === 'platform' && mem0Key) {
      this.memoryBackend = new Mem0Platform(mem0Key)
    } else {
      if (this.status.embedder !== 'ready') return null
      this.memoryBackend = new Mem0Local(join(this.opts.workspaceDir, 'memory'), this.embedder, () => {
        const key = this.settings.secret('nimKey')
        return key ? { baseURL: s.nimBaseUrl, apiKey: key, model: s.defaultModel } : null
      })
    }
    return this.memoryBackend
  }

  github(): GitHubService | null {
    return this.githubService
  }

  // ---------- API used by the UI ----------
  dashboard(): DashboardData {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const tasks = this.store.listTasks({ limit: 200 })
    return {
      teammates: this.store.listTeammates(),
      groups: this.store.listGroups(),
      pendingApprovals: this.store.listApprovals('pending').length,
      runningTasks: tasks.filter((t) => t.status === 'running').length,
      tasksToday: tasks.filter((t) => new Date(t.createdAt) >= today).length,
      recentTasks: tasks.slice(0, 12),
      recentActivity: this.store.listActivity({ limit: 20 })
    }
  }

  templates(): typeof TEMPLATES {
    return TEMPLATES
  }

  tools(): ReturnType<typeof toolInfo> {
    return toolInfo()
  }

  createTeammate(input: TeammateInput): Teammate {
    // New teammates get every connected connector, with approval for actions that change things.
    const keys = this.mcp.list().map((s) => `mcp:${s.id}`)
    // ...and the skills that ship with Teamly. They are loaded only when a task needs one.
    const bundled = this.store.listSkills().filter((s) => s.source?.startsWith('bundled:')).map((s) => s.id)
    const t = this.store.createTeammate({
      ...input,
      skillIds: [...new Set([...(input.skillIds ?? []), ...bundled])],
      tools: [...new Set([...input.tools, ...keys])],
      approvalTools: [...new Set([...input.approvalTools, ...keys])]
    })
    this.filesDir(t.id)
    this.store.log('teammate.created', `${t.name} joined as ${t.role}`, t.id)
    return t
  }

  async sendMessage(teammateId: string, conversationId: string | null, text: string): Promise<string> {
    const conv = conversationId ? this.store.getConversation(conversationId) : this.store.createConversation(teammateId, text.slice(0, 60), 'app')
    if (!conv) throw new Error('Conversation not found')
    void this.agent.run({ teammateId, conversationId: conv.id, text, source: 'app' })
    return conv.id
  }

  saveGroup(input: GroupInput & { id?: string }): Group {
    if (!input.name.trim()) throw new Error('Give the group a name.')
    if (!this.store.getTeammate(input.leaderId)) throw new Error('Pick a leader for the group.')
    const isNew = !input.id
    const g = this.store.saveGroup({ ...input, memberIds: input.memberIds.filter((id) => !!this.store.getTeammate(id)) })
    if (isNew) this.store.log('group.created', `Group "${g.name}" was created with ${g.memberIds.length} teammates`, g.leaderId, { groupId: g.id })
    return g
  }

  async sendGroupMessage(groupId: string, conversationId: string | null, text: string): Promise<string> {
    const g = this.store.getGroup(groupId)
    if (!g) throw new Error('Group not found')
    const conv = conversationId ? this.store.getConversation(conversationId) : this.store.createConversation(g.leaderId, text.slice(0, 60), 'app', null, g.id)
    if (!conv) throw new Error('Conversation not found')
    void this.agent.run({ teammateId: conv.teammateId, conversationId: conv.id, text, source: 'app' })
    return conv.id
  }

  setPaused(teammateId: string, paused: boolean): void {
    this.store.setPaused(teammateId, paused)
    const t = this.store.getTeammate(teammateId)
    this.store.log(paused ? 'teammate.paused' : 'teammate.resumed', `${t?.name ?? 'A teammate'} was ${paused ? 'paused' : 'resumed'}`, teammateId)
  }

  async listMemories(teammateId: string): Promise<MemoryItem[]> {
    const m = this.memory()
    if (!m) throw new Error('Memory is starting up. The local embedding model must be loaded first.')
    return m.list(teammateId)
  }

  async addMemory(teammateId: string, text: string): Promise<void> {
    const m = this.memory()
    if (!m) throw new Error('Memory is not ready yet.')
    await m.add(teammateId, text)
    this.store.log('memory.edited', `Added a memory by hand`, teammateId)
  }

  async updateMemory(teammateId: string, id: string, text: string): Promise<void> {
    await this.memory()?.update(id, text)
    this.store.log('memory.edited', `Edited a memory`, teammateId)
  }

  async deleteMemory(teammateId: string, id: string): Promise<void> {
    await this.memory()?.remove(id)
    this.store.log('memory.edited', `Deleted a memory`, teammateId)
  }

  saveTrigger(t: Parameters<Store['saveTrigger']>[0]): Trigger {
    if (t.kind === 'schedule' && (!t.schedule || !Scheduler.validate(t.schedule))) throw new Error('That schedule is not a valid cron expression.')
    const saved = this.store.saveTrigger(t)
    this.scheduler.reload()
    return saved
  }

  deleteTrigger(id: string): void {
    this.store.deleteTrigger(id)
    this.scheduler.reload()
  }

  async runTriggerNow(id: string): Promise<string> {
    const t = this.store.getTrigger(id)
    if (!t) throw new Error('Trigger not found')
    return fireTrigger(this.store, this.agent, t)
  }

  saveSkill(skill: Omit<Skill, 'builtin' | 'id' | 'source'> & { id?: string }): Skill {
    return this.store.upsertSkill({ ...skill, builtin: false })
  }

  /** Gives a connector to every teammate; its actions that change things need approval. */
  giveConnectorToAll(serverId: string): void {
    const key = `mcp:${serverId}`
    for (const t of this.store.listTeammates()) {
      if (!t.tools.includes(key)) this.store.updateTeammate(t.id, { tools: [...t.tools, key], approvalTools: [...new Set([...t.approvalTools, key])] })
    }
  }

  async updateSettings(patch: SettingsPatch): Promise<void> {
    const prevPort = this.settings.get().apiPort
    this.settings.update(patch)
    this.store.emit({ type: 'settings' })
    if (patch.apiPort && patch.apiPort !== prevPort) await this.startApi()
    // Only connection settings need the services restarted.
    if (patch.secrets || patch.nimBaseUrl || patch.memoryMode) await this.reconnect()
  }

  apiInfo(): { port: number; token: string | null } {
    return { port: this.settings.get().apiPort, token: this.settings.secret('apiToken') }
  }
}
