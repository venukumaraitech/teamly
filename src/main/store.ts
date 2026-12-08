import { EventEmitter } from 'node:events'
import type {
  ActivityEntry,
  Approval,
  ApprovalStatus,
  ChatMessage,
  Conversation,
  ConversationSource,
  Group,
  GroupInput,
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
  listening: r.listening === undefined ? true : !!r.listening,
  createdAt: r.created_at as string
})

const toGroup = (r: Row): Group => ({
  id: r.id as string,
  name: r.name as string,
  description: r.description as string,
  leaderId: r.leader_id as string,
  memberIds: parseJson(r.member_ids as string, []),
  slackChannel: (r.slack_channel as string) ?? null,
  listening: !!r.listening,
  createdAt: r.created_at as string
})

const toConversation = (r: Row): Conversation => ({
  id: r.id as string,
  teammateId: r.teammate_id as string,
  title: r.title as string,
  source: r.source as ConversationSource,
  externalRef: (r.external_ref as string) ?? null,
  groupId: (r.group_id as string) ?? null,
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
  groupId: (r.group_id as string) ?? null,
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
const PHOTO = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/
const MAX_PHOTO = 400_000

/** Avatars are a drawn character ("buddy:..." or "face:...") or a small uploaded photo. Emoji from older versions are still accepted. */
export function checkAvatar(avatar: string): void {
  if (avatar.startsWith('face:') || avatar.startsWith('buddy:')) {
    if (avatar.length > 1000) throw new Error('Avatar is too long')
    return
  }
  if (avatar.startsWith('data:')) {
    if (!PHOTO.test(avatar)) throw new Error('Avatar photo must be a PNG, JPEG or WebP image')
    if (avatar.length > MAX_PHOTO) throw new Error('Avatar photo is too large')
    return
  }
  if ([...avatar].length > 4) throw new Error('Avatar must be a face or a photo')
}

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
    checkAvatar(input.avatar)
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
    checkAvatar(next.avatar)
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

  /** Updates the working status. A paused teammate stays paused until resumed with setPaused. */
  setTeammateStatus(id: string, status: TeammateStatus): void {
    this.db.prepare(`UPDATE teammates SET status=? WHERE id=? AND status != 'paused'`).run(status, id)
    const t = this.getTeammate(id)
    if (t) this.emit({ type: 'teammate', teammate: t })
  }

  setPaused(id: string, paused: boolean): void {
    this.db.prepare(`UPDATE teammates SET status=? WHERE id=?`).run(paused ? 'paused' : 'idle', id)
    const t = this.getTeammate(id)
    if (t) this.emit({ type: 'teammate', teammate: t })
  }

  setTeammateListening(id: string, listening: boolean): void {
    this.db.prepare(`UPDATE teammates SET listening=? WHERE id=?`).run(listening ? 1 : 0, id)
    const t = this.getTeammate(id)
    if (t) this.emit({ type: 'teammate', teammate: t })
  }

  deleteTeammate(id: string): void {
    this.db.transaction(() => {
      // Remove from groups; groups they led are removed too.
      for (const g of this.listGroups()) {
        if (g.leaderId === id) this.db.prepare(`DELETE FROM groups WHERE id=?`).run(g.id)
        else if (g.memberIds.includes(id))
          this.db.prepare(`UPDATE groups SET member_ids=? WHERE id=?`).run(JSON.stringify(g.memberIds.filter((m) => m !== id)), g.id)
      }
      this.db.prepare(`DELETE FROM teammates WHERE id=?`).run(id)
    })()
  }

  // ---------- groups ----------
  listGroups(): Group[] {
    return (this.db.prepare(`SELECT * FROM groups ORDER BY created_at`).all() as Row[]).map(toGroup)
  }

  getGroup(id: string): Group | null {
    const r = this.db.prepare(`SELECT * FROM groups WHERE id=?`).get(id) as Row | undefined
    return r ? toGroup(r) : null
  }

  findGroupByChannel(channel: string): Group | null {
    const r = this.db.prepare(`SELECT * FROM groups WHERE slack_channel=?`).get(channel) as Row | undefined
    return r ? toGroup(r) : null
  }

  saveGroup(input: GroupInput & { id?: string }): Group {
    const members = [...new Set([input.leaderId, ...input.memberIds])]
    const id = input.id ?? newId()
    if (input.id) {
      this.db
        .prepare(`UPDATE groups SET name=?, description=?, leader_id=?, member_ids=?, slack_channel=? WHERE id=?`)
        .run(input.name, input.description, input.leaderId, JSON.stringify(members), input.slackChannel, id)
    } else {
      this.db
        .prepare(`INSERT INTO groups (id, name, description, leader_id, member_ids, slack_channel, listening, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)`)
        .run(id, input.name, input.description, input.leaderId, JSON.stringify(members), input.slackChannel, now())
    }
    const g = this.getGroup(id)!
    this.emit({ type: 'group', group: g, id })
    return g
  }

  setGroupListening(id: string, listening: boolean): void {
    this.db.prepare(`UPDATE groups SET listening=? WHERE id=?`).run(listening ? 1 : 0, id)
    this.emit({ type: 'group', group: this.getGroup(id), id })
  }

  deleteGroup(id: string): void {
    this.db.prepare(`DELETE FROM groups WHERE id=?`).run(id)
    this.emit({ type: 'group', group: null, id })
  }

  listGroupConversations(groupId: string): Conversation[] {
    return (
      this.db.prepare(`SELECT * FROM conversations WHERE group_id=? AND source != 'group' ORDER BY updated_at DESC`).all(groupId) as Row[]
    ).map(toConversation)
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
      this.db
        .prepare(`SELECT * FROM conversations WHERE teammate_id=? AND group_id IS NULL ORDER BY updated_at DESC`)
        .all(teammateId) as Row[]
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

  createConversation(
    teammateId: string,
    title: string,
    source: ConversationSource,
    externalRef: string | null = null,
    groupId: string | null = null
  ): Conversation {
    const id = newId()
    const t = now()
    this.db
      .prepare(
        `INSERT INTO conversations (id, teammate_id, title, source, external_ref, group_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, teammateId, title, source, externalRef, groupId, t, t)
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
  listTasks(opts: { teammateId?: string; groupId?: string; limit?: number } = {}): Task[] {
    const limit = opts.limit ?? 50
    const rows = opts.groupId
      ? this.db.prepare(`SELECT * FROM tasks WHERE group_id=? ORDER BY created_at DESC LIMIT ?`).all(opts.groupId, limit)
      : opts.teammateId
        ? this.db.prepare(`SELECT * FROM tasks WHERE teammate_id=? ORDER BY created_at DESC LIMIT ?`).all(opts.teammateId, limit)
        : this.db.prepare(`SELECT * FROM tasks ORDER BY created_at DESC LIMIT ?`).all(limit)
    return (rows as Row[]).map(toTask)
  }

  getTask(id: string): Task | null {
    const r = this.db.prepare(`SELECT * FROM tasks WHERE id=?`).get(id) as Row | undefined
    return r ? toTask(r) : null
  }

  createTask(teammateId: string, conversationId: string, title: string, source: ConversationSource, groupId: string | null = null): Task {
    const id = newId()
    const t = now()
    this.db
      .prepare(
        `INSERT INTO tasks (id, teammate_id, conversation_id, title, source, group_id, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 'running', ?, ?)`
      )
      .run(id, teammateId, conversationId, title, source, groupId, t, t)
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
