// Types shared by the main process, preload bridge and renderer.

export type TeammateStatus = 'idle' | 'working' | 'waiting' | 'paused'

export interface Teammate {
  id: string
  name: string
  role: string
  avatar: string // 'face:<seed>' for a generated face, or a 'data:image/...' URL for an uploaded photo
  color: string // accent color hex
  instructions: string
  boundaries: string
  /** Tool names this teammate may use. */
  tools: string[]
  /** Tool names that always need a human approval before they run. */
  approvalTools: string[]
  skillIds: string[]
  model: string | null // null = workspace default
  status: TeammateStatus
  /** When false, the teammate ignores Slack mentions (the @mention switch). */
  listening: boolean
  createdAt: string
}

export type TeammateInput = Omit<Teammate, 'id' | 'status' | 'createdAt' | 'listening'>

/** Several teammates working together. The leader takes requests and hands parts to members. */
export interface Group {
  id: string
  name: string
  description: string
  leaderId: string
  memberIds: string[]
  /** Slack channel ID bound to this group; mentions there go to the group. */
  slackChannel: string | null
  /** The @mention switch: when false, the group ignores Slack. */
  listening: boolean
  createdAt: string
}

export type GroupInput = Omit<Group, 'id' | 'createdAt' | 'listening'>

export interface Skill {
  id: string
  name: string
  description: string
  instructions: string
  builtin: boolean
}

export type ChatRole = 'user' | 'assistant' | 'tool' | 'system'

export interface ChatMessage {
  id: string
  conversationId: string
  role: ChatRole
  content: string
  /** For tool messages: name of the tool and the call id. */
  toolName?: string | null
  toolCallId?: string | null
  /** For assistant messages that call tools: JSON of the tool calls. */
  toolCalls?: string | null
  createdAt: string
}

export type ConversationSource = 'app' | 'slack' | 'trigger' | 'api' | 'group'

export interface Conversation {
  id: string
  teammateId: string
  title: string
  source: ConversationSource
  externalRef: string | null // e.g. slack channel:thread_ts
  groupId: string | null
  createdAt: string
  updatedAt: string
}

export type TaskStatus = 'queued' | 'running' | 'waiting_approval' | 'done' | 'failed'

export interface Task {
  id: string
  teammateId: string
  conversationId: string
  title: string
  source: ConversationSource
  groupId: string | null
  status: TaskStatus
  result: string | null
  error: string | null
  createdAt: string
  updatedAt: string
}

export type ApprovalStatus = 'pending' | 'approved' | 'rejected'

export interface Approval {
  id: string
  teammateId: string
  taskId: string | null
  conversationId: string
  toolName: string
  toolInput: string // JSON
  summary: string
  status: ApprovalStatus
  result: string | null
  createdAt: string
  decidedAt: string | null
}

export interface ActivityEntry {
  id: string
  teammateId: string | null
  kind: string
  message: string
  data: string | null
  createdAt: string
}

export type TriggerKind = 'schedule' | 'webhook'

export interface Trigger {
  id: string
  teammateId: string
  name: string
  kind: TriggerKind
  /** Cron expression for schedule triggers. */
  schedule: string | null
  /** Prompt sent to the teammate when the trigger fires. Webhook payloads are appended. */
  prompt: string
  enabled: boolean
  /** Secret token for webhook triggers. */
  token: string | null
  lastRunAt: string | null
  createdAt: string
}

export interface KnowledgeDoc {
  id: string
  title: string
  path: string | null
  chunks: number
  createdAt: string
}

export interface KnowledgeHit {
  docId: string
  title: string
  text: string
  score: number
}

export interface MemoryItem {
  id: string
  memory: string
  createdAt?: string
  updatedAt?: string
  score?: number
}

export interface Settings {
  workspaceDir: string
  nimBaseUrl: string
  defaultModel: string
  /** Secrets are never sent to the renderer; these flags say whether one is set. */
  hasNimKey: boolean
  hasSlackBotToken: boolean
  hasSlackAppToken: boolean
  hasGithubToken: boolean
  hasMem0Key: boolean
  memoryMode: 'local' | 'platform'
  apiPort: number
  hasApiToken: boolean
  onboarded: boolean
}

export type SecretName = 'nimKey' | 'slackBotToken' | 'slackAppToken' | 'githubToken' | 'mem0Key' | 'apiToken'

export interface SettingsPatch {
  nimBaseUrl?: string
  defaultModel?: string
  memoryMode?: 'local' | 'platform'
  apiPort?: number
  onboarded?: boolean
  secrets?: Partial<Record<SecretName, string>>
}

export interface ToolInfo {
  name: string
  description: string
  group: string
  risky: boolean
}

export interface DashboardData {
  teammates: Teammate[]
  groups: Group[]
  pendingApprovals: number
  runningTasks: number
  tasksToday: number
  recentTasks: Task[]
  recentActivity: ActivityEntry[]
}

export interface ConnectorStatus {
  slack: 'off' | 'connecting' | 'connected' | 'error'
  slackError?: string
  github: 'off' | 'ready' | 'error'
  githubUser?: string
  embedder: 'loading' | 'ready' | 'missing' | 'error'
  embedderError?: string
  api: 'off' | 'listening' | 'error'
}

export type TeamlyEvent =
  | { type: 'message'; message: ChatMessage }
  | { type: 'delta'; conversationId: string; text: string }
  | { type: 'task'; task: Task }
  | { type: 'approval'; approval: Approval }
  | { type: 'teammate'; teammate: Teammate }
  | { type: 'group'; group: Group | null; id: string }
  | { type: 'activity'; entry: ActivityEntry }
  | { type: 'connectors'; status: ConnectorStatus }
