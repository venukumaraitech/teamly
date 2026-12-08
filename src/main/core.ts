import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import OpenAI from 'openai'
import type {
  ConnectorStatus,
  DashboardData,
  Group,
  GroupInput,
  MemoryItem,
  SettingsPatch,
  Skill,
  Teammate,
  TeammateInput,
  Trigger
} from '@shared/types'
import { Agent } from './agent'
import { openDatabase } from './db'
import { LocalEmbedder, type Embedder } from './embedder'
import { GitHubService } from './github'
import { KnowledgeBase } from './knowledge'
import { Mem0Local, Mem0Platform, type MemoryBackend } from './memory'
import { BUILTIN_SKILLS, TEMPLATES } from './presets'
import { SettingsStore, type SecretBox } from './settings'
import { SlackService } from './slack'
import { Store } from './store'
import { filesDirFor, toolInfo } from './tools'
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
}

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
  private memoryBackend: MemoryBackend | null = null
  private githubService: GitHubService | null = null
  status: ConnectorStatus = { slack: 'off', github: 'off', embedder: 'loading', api: 'off' }

  constructor(private readonly opts: CoreOptions) {
    mkdirSync(opts.workspaceDir, { recursive: true })
    this.settings = new SettingsStore(opts.workspaceDir, opts.secretBox)
    this.store = new Store(openDatabase(join(opts.workspaceDir, 'teamly.db')))
    this.embedder = opts.embedder ?? new LocalEmbedder(opts.modelsDir)
    this.knowledge = new KnowledgeBase(this.store, this.embedder)
    this.agent = new Agent({
      store: this.store,
      llm: (t) => this.llm(t),
      memory: () => this.memory(),
      toolContext: (t) => ({
        teammate: t,
        filesDir: this.filesDir(t.id),
        memory: () => this.memory(),
        knowledge: this.knowledge,
        github: () => this.github(),
        slackPost: this.slack.connected ? (c, txt, ts) => this.slack.post(c, txt, ts) : null,
        fetch: opts.fetch ?? fetch
      })
    })
    this.scheduler = new Scheduler(this.store, this.agent)
    this.api = new LocalApi(this.store, this.agent, () => this.settings.secret('apiToken'))
    this.slack = new SlackService(this.store, this.agent, (s, e) => this.setStatus({ slack: s, slackError: e }))
    for (const s of BUILTIN_SKILLS) this.store.upsertSkill({ ...s, builtin: true })
  }

  async start(): Promise<void> {
    const recovered = this.store.recoverInterruptedTasks()
    if (recovered) this.store.log('recovery', `Marked ${recovered} interrupted task(s) as failed`)
    if (!this.settings.secret('apiToken')) this.settings.setSecret('apiToken', newToken())
    this.scheduler.reload()
    await this.startApi()
    void this.loadEmbedder()
    await this.reconnect()
  }

  async stop(): Promise<void> {
    this.scheduler.stop()
    this.api.close()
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

  filesDir(teammateId: string): string {
    const dir = filesDirFor(this.opts.workspaceDir, teammateId)
    mkdirSync(dir, { recursive: true })
    return dir
  }

  private nimClient(): OpenAI {
    const key = this.settings.secret('nimKey')
    if (!key) throw new Error('No NVIDIA NIM API key yet. Add yours in Settings → AI model.')
    const base = this.settings.get().nimBaseUrl
    return this.opts.openai ? this.opts.openai(base, key) : new OpenAI({ baseURL: base, apiKey: key })
  }

  llm(t: Teammate): { client: OpenAI; model: string } {
    return { client: this.nimClient(), model: t.model || this.settings.get().defaultModel }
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
    const t = this.store.createTeammate(input)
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

  saveSkill(skill: Omit<Skill, 'builtin' | 'id'> & { id?: string }): Skill {
    return this.store.upsertSkill({ ...skill, builtin: false })
  }

  async updateSettings(patch: SettingsPatch): Promise<void> {
    const prevPort = this.settings.get().apiPort
    this.settings.update(patch)
    if (patch.apiPort && patch.apiPort !== prevPort) await this.startApi()
    await this.reconnect()
  }

  apiInfo(): { port: number; token: string | null } {
    return { port: this.settings.get().apiPort, token: this.settings.secret('apiToken') }
  }
}
