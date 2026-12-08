import { EventEmitter } from 'node:events'
import type {
  ActivityEntry,
  Approval,
  ApprovalStatus,
  ChatMessage,
  Conversation,
  ConversationSource,
  KnowledgeDoc,
  Skill,
  Task,
  TaskStatus,
  Teammate,
  TeammateInput,
  TeammateStatus,
  TeamlyEvent,
  Trigger
} from '@shared/types'
import type { DB } from './db'
import { newId, newToken, now, parseJson } from './util'

type Row = Record<string, unknown>

const toTeammate = (r: Row): Teammate => ({
  id: r.id as string,
  name: r.name as string,
  role: r.role as string,
  avatar: r.avatar as string,
  color: r.color as string,
  instructions: r.instructions as string,
  boundaries: r.boundaries as string,
  tools: parseJson(r.tools as string, []),
  approvalTools: parseJson(r.approval_tools as string, []),
  skillIds: parseJson(r.skill_ids as string, []),
  model: (r.model as string) ?? null,
  status: r.status as TeammateStatus,
  createdAt: r.created_at as string
})

const toConversation = (r: Row): Conversation => ({
  id: r.id as string,
  teammateId: r.teammate_id as string,
  title: r.title as string,
  source: r.source as ConversationSource,
  externalRef: (r.external_ref as string) ?? null,
  createdAt: r.created_at as string,
  updatedAt: r.updated_at as string
})

const toMessage = (r: Row): ChatMessage => ({
  id: r.id as string,
  conversationId: r.conversation_id as string,
  role: r.role as ChatMessage['role'],
  content: r.content as string,
  toolName: (r.tool_name as string) ?? null,
  toolCallId: (r.tool_call_id as string) ?? null,
  toolCalls: (r.tool_calls as string) ?? null,
  createdAt: r.created_at as string
})

const toTask = (r: Row): Task => ({
  id: r.id as string,
  teammateId: r.teammate_id as string,
  conversationId: r.conversation_id as string,
  title: r.title as string,
  source: r.source as ConversationSource,
  status: r.status as TaskStatus,
  result: (r.result as string) ?? null,
  error: (r.error as string) ?? null,
  createdAt: r.created_at as string,
  updatedAt: r.updated_at as string
})

const toApproval = (r: Row): Approval => ({
  id: r.id as string,
  teammateId: r.teammate_id as string,
  taskId: (r.task_id as string) ?? null,
  conversationId: r.conversation_id as string,
  toolName: r.tool_name as string,
  toolInput: r.tool_input as string,
  summary: r.summary as string,
  status: r.status as ApprovalStatus,
  result: (r.result as string) ?? null,
  createdAt: r.created_at as string,
  decidedAt: (r.decided_at as string) ?? null
})

const toActivity = (r: Row): ActivityEntry => ({
  id: r.id as string,
  teammateId: (r.teammate_id as string) ?? null,
  kind: r.kind as string,
  message: r.message as string,
  data: (r.data as string) ?? null,
  createdAt: r.created_at as string
})

const toTrigger = (r: Row): Trigger => ({
  id: r.id as string,
  teammateId: r.teammate_id as string,
  name: r.name as string,
  kind: r.kind as Trigger['kind'],
  schedule: (r.schedule as string) ?? null,
  prompt: r.prompt as string,
  enabled: !!r.enabled,
  token: (r.token as string) ?? null,
  lastRunAt: (r.last_run_at as string) ?? null,
  createdAt: r.created_at as string
})

const toSkill = (r: Row): Skill => ({
  id: r.id as string,
  name: r.name as string,
  description: r.description as string,
  instructions: r.instructions as string,
  builtin: !!r.builtin
})

/** All reads and writes to the local database, plus a change feed for the UI. */
export class Store {
  readonly events = new EventEmitter()

  constructor(readonly db: DB) {}

  emit(event: TeamlyEvent): void {
    this.events.emit('event', event)
  }

  // ---------- teammates ----------
  listTeammates(): Teammate[] {
    return (this.db.prepare(`SELECT * FROM teammates ORDER BY created_at`).all() as Row[]).map(toTeammate)
  }

  getTeammate(id: string): Teammate | null {
    const r = this.db.prepare(`SELECT * FROM teammates WHERE id = ?`).get(id) as Row | undefined
    return r ? toTeammate(r) : null
  }

  findTeammateByName(name: string): Teammate | null {
    const r = this.db.prepare(`SELECT * FROM teammates WHERE lower(name) = lower(?)`).get(name) as Row | undefined
    return r ? toTeammate(r) : null
  }

  createTeammate(input: TeammateInput): Teammate {
    const id = newId()
    this.db
      .prepare(
        `INSERT INTO teammates (id, name, role, avatar, color, instructions, boundaries, tools, approval_tools, skill_ids, model, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'idle', ?)`
      )
      .run(
        id,
        input.name,
        input.role,
        input.avatar,
        input.color,
        input.instructions,
        input.boundaries,
        JSON.stringify(input.tools),
        JSON.stringify(input.approvalTools),
        JSON.stringify(input.skillIds),
        input.model,
        now()
      )
    const t = this.getTeammate(id)!
    this.emit({ type: 'teammate', teammate: t })
    return t
  }

  updateTeammate(id: string, input: Partial<TeammateInput>): Teammate {
    const cur = this.getTeammate(id)
    if (!cur) throw new Error('Teammate not found')
    const next = { ...cur, ...input }
    this.db
      .prepare(
        `UPDATE teammates SET name=?, role=?, avatar=?, color=?, instructions=?, boundaries=?, tools=?, approval_tools=?, skill_ids=?, model=? WHERE id=?`
      )
      .run(
        next.name,
        next.role,
        next.avatar,
        next.color,
        next.instructions,
        next.boundaries,
        JSON.stringify(next.tools),
        JSON.stringify(next.approvalTools),
        JSON.stringify(next.skillIds),
        next.model,
        id
      )
    const t = this.getTeammate(id)!
    this.emit({ type: 'teammate', teammate: t })
    return t
  }

  setTeammateStatus(id: string, status: TeammateStatus): void {
    this.db.prepare(`UPDATE teammates SET status=? WHERE id=?`).run(status, id)
    const t = this.getTeammate(id)
    if (t) this.emit({ type: 'teammate', teammate: t })
  }

  deleteTeammate(id: string): void {
    this.db.prepare(`DELETE FROM teammates WHERE id=?`).run(id)
  }

  // ---------- skills ----------
  listSkills(): Skill[] {
    return (this.db.prepare(`SELECT * FROM skills ORDER BY builtin DESC, name`).all() as Row[]).map(toSkill)
  }

  getSkills(ids: string[]): Skill[] {
    if (ids.length === 0) return []
    const q = `SELECT * FROM skills WHERE id IN (${ids.map(() => '?').join(',')})`
    return (this.db.prepare(q).all(...ids) as Row[]).map(toSkill)
  }

  upsertSkill(skill: Omit<Skill, 'id'> & { id?: string }): Skill {
    const id = skill.id ?? newId()
    this.db
      .prepare(
        `INSERT INTO skills (id, name, description, instructions, builtin) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name=excluded.name, description=excluded.description, instructions=excluded.instructions`
      )
      .run(id, skill.name, skill.description, skill.instructions, skill.builtin ? 1 : 0)
    return toSkill(this.db.prepare(`SELECT * FROM skills WHERE id=?`).get(id) as Row)
  }

  deleteSkill(id: string): void {
    this.db.prepare(`DELETE FROM skills WHERE id=? AND builtin=0`).run(id)
  }

  // ---------- conversations & messages ----------
  listConversations(teammateId: string): Conversation[] {
    return (
      this.db.prepare(`SELECT * FROM conversations WHERE teammate_id=? ORDER BY updated_at DESC`).all(teammateId) as Row[]
    ).map(toConversation)
  }

  getConversation(id: string): Conversation | null {
    const r = this.db.prepare(`SELECT * FROM conversations WHERE id=?`).get(id) as Row | undefined
    return r ? toConversation(r) : null
  }

  findConversationByRef(teammateId: string, ref: string): Conversation | null {
    const r = this.db
      .prepare(`SELECT * FROM conversations WHERE teammate_id=? AND external_ref=?`)
      .get(teammateId, ref) as Row | undefined
    return r ? toConversation(r) : null
  }

  createConversation(teammateId: string, title: string, source: ConversationSource, externalRef: string | null = null): Conversation {
    const id = newId()
    const t = now()
    this.db
      .prepare(
        `INSERT INTO conversations (id, teammate_id, title, source, external_ref, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, teammateId, title, source, externalRef, t, t)
    return this.getConversation(id)!
  }

  renameConversation(id: string, title: string): void {
    this.db.prepare(`UPDATE conversations SET title=? WHERE id=?`).run(title, id)
  }

  deleteConversation(id: string): void {
    this.db.prepare(`DELETE FROM conversations WHERE id=?`).run(id)
  }

  listMessages(conversationId: string): ChatMessage[] {
    return (
      this.db.prepare(`SELECT * FROM messages WHERE conversation_id=? ORDER BY created_at, rowid`).all(conversationId) as Row[]
    ).map(toMessage)
  }

  addMessage(m: Omit<ChatMessage, 'id' | 'createdAt'>): ChatMessage {
    const id = newId()
    const t = now()
    this.db
      .prepare(
        `INSERT INTO messages (id, conversation_id, role, content, tool_name, tool_call_id, tool_calls, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, m.conversationId, m.role, m.content, m.toolName ?? null, m.toolCallId ?? null, m.toolCalls ?? null, t)
    this.db.prepare(`UPDATE conversations SET updated_at=? WHERE id=?`).run(t, m.conversationId)
    const msg: ChatMessage = { ...m, id, createdAt: t }
    this.emit({ type: 'message', message: msg })
    return msg
  }

  // ---------- tasks ----------
  listTasks(opts: { teammateId?: string; limit?: number } = {}): Task[] {
    const limit = opts.limit ?? 50
    const rows = opts.teammateId
      ? this.db.prepare(`SELECT * FROM tasks WHERE teammate_id=? ORDER BY created_at DESC LIMIT ?`).all(opts.teammateId, limit)
      : this.db.prepare(`SELECT * FROM tasks ORDER BY created_at DESC LIMIT ?`).all(limit)
    return (rows as Row[]).map(toTask)
  }

  getTask(id: string): Task | null {
    const r = this.db.prepare(`SELECT * FROM tasks WHERE id=?`).get(id) as Row | undefined
    return r ? toTask(r) : null
  }

  createTask(teammateId: string, conversationId: string, title: string, source: ConversationSource): Task {
    const id = newId()
    const t = now()
    this.db
      .prepare(
        `INSERT INTO tasks (id, teammate_id, conversation_id, title, source, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'running', ?, ?)`
      )
      .run(id, teammateId, conversationId, title, source, t, t)
    const task = this.getTask(id)!
    this.emit({ type: 'task', task })
    return task
  }

  updateTask(id: string, patch: { status?: TaskStatus; result?: string | null; error?: string | null }): Task {
    const cur = this.getTask(id)
    if (!cur) throw new Error('Task not found')
    const next = { ...cur, ...patch }
    this.db
      .prepare(`UPDATE tasks SET status=?, result=?, error=?, updated_at=? WHERE id=?`)
      .run(next.status, next.result, next.error, now(), id)
    const task = this.getTask(id)!
    this.emit({ type: 'task', task })
    return task
  }

  /** Tasks left "running" by a crash or quit are marked failed on start, so nothing looks stuck. */
  recoverInterruptedTasks(): number {
    const r = this.db
      .prepare(`UPDATE tasks SET status='failed', error='Interrupted: Teamly was closed while this task ran.', updated_at=? WHERE status='running'`)
      .run(now())
    this.db.prepare(`UPDATE teammates SET status='idle' WHERE status='working'`).run()
    return r.changes
  }

  // ---------- approvals ----------
  listApprovals(status?: ApprovalStatus): Approval[] {
    const rows = status
      ? this.db.prepare(`SELECT * FROM approvals WHERE status=? ORDER BY created_at DESC`).all(status)
      : this.db.prepare(`SELECT * FROM approvals ORDER BY created_at DESC LIMIT 200`).all()
    return (rows as Row[]).map(toApproval)
  }

  getApproval(id: string): Approval | null {
    const r = this.db.prepare(`SELECT * FROM approvals WHERE id=?`).get(id) as Row | undefined
    return r ? toApproval(r) : null
  }

  createApproval(a: Omit<Approval, 'id' | 'status' | 'result' | 'createdAt' | 'decidedAt'>): Approval {
    const id = newId()
    this.db
      .prepare(
        `INSERT INTO approvals (id, teammate_id, task_id, conversation_id, tool_name, tool_input, summary, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
      )
      .run(id, a.teammateId, a.taskId, a.conversationId, a.toolName, a.toolInput, a.summary, now())
    const approval = this.getApproval(id)!
    this.emit({ type: 'approval', approval })
    return approval
  }

  decideApproval(id: string, status: 'approved' | 'rejected', result: string | null): Approval {
    this.db.prepare(`UPDATE approvals SET status=?, result=?, decided_at=? WHERE id=?`).run(status, result, now(), id)
    const approval = this.getApproval(id)!
    this.emit({ type: 'approval', approval })
    return approval
  }

  // ---------- activity ----------
  log(kind: string, message: string, teammateId: string | null = null, data?: unknown): ActivityEntry {
    const id = newId()
    const entry: ActivityEntry = {
      id,
      teammateId,
      kind,
      message,
      data: data === undefined ? null : JSON.stringify(data),
      createdAt: now()
    }
    this.db
      .prepare(`INSERT INTO activity (id, teammate_id, kind, message, data, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
      .run(id, teammateId, kind, message, entry.data, entry.createdAt)
    this.emit({ type: 'activity', entry })
    return entry
  }

  listActivity(opts: { teammateId?: string; limit?: number } = {}): ActivityEntry[] {
    const limit = opts.limit ?? 100
    const rows = opts.teammateId
      ? this.db.prepare(`SELECT * FROM activity WHERE teammate_id=? ORDER BY created_at DESC LIMIT ?`).all(opts.teammateId, limit)
      : this.db.prepare(`SELECT * FROM activity ORDER BY created_at DESC LIMIT ?`).all(limit)
    return (rows as Row[]).map(toActivity)
  }

  // ---------- triggers ----------
  listTriggers(teammateId?: string): Trigger[] {
    const rows = teammateId
      ? this.db.prepare(`SELECT * FROM triggers WHERE teammate_id=? ORDER BY created_at`).all(teammateId)
      : this.db.prepare(`SELECT * FROM triggers ORDER BY created_at`).all()
    return (rows as Row[]).map(toTrigger)
  }

  getTrigger(id: string): Trigger | null {
    const r = this.db.prepare(`SELECT * FROM triggers WHERE id=?`).get(id) as Row | undefined
    return r ? toTrigger(r) : null
  }

  saveTrigger(t: Omit<Trigger, 'id' | 'createdAt' | 'lastRunAt' | 'token'> & { id?: string }): Trigger {
    if (t.id) {
      this.db
        .prepare(`UPDATE triggers SET name=?, kind=?, schedule=?, prompt=?, enabled=? WHERE id=?`)
        .run(t.name, t.kind, t.schedule, t.prompt, t.enabled ? 1 : 0, t.id)
      return this.getTrigger(t.id)!
    }
    const id = newId()
    this.db
      .prepare(
        `INSERT INTO triggers (id, teammate_id, name, kind, schedule, prompt, enabled, token, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, t.teammateId, t.name, t.kind, t.schedule, t.prompt, t.enabled ? 1 : 0, t.kind === 'webhook' ? newToken() : null, now())
    return this.getTrigger(id)!
  }

  markTriggerRun(id: string): void {
    this.db.prepare(`UPDATE triggers SET last_run_at=? WHERE id=?`).run(now(), id)
  }

  deleteTrigger(id: string): void {
    this.db.prepare(`DELETE FROM triggers WHERE id=?`).run(id)
  }

  // ---------- knowledge ----------
  listDocs(): KnowledgeDoc[] {
    return (this.db.prepare(`SELECT * FROM knowledge_docs ORDER BY created_at DESC`).all() as Row[]).map((r) => ({
      id: r.id as string,
      title: r.title as string,
      path: (r.path as string) ?? null,
      chunks: r.chunks as number,
      createdAt: r.created_at as string
    }))
  }
}
