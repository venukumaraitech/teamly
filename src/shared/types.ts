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
  /** How this teammate's model is called. Empty fields use the defaults. */
  modelOptions: ModelOptions
  status: TeammateStatus
  /** When false, the teammate ignores Slack mentions (the @mention switch). */
  listening: boolean
  /** Project folder the teammate works in (files and commands). Null = their own folder in the workspace. */
  workDir: string | null
  /** Pause risky shell commands (rm, sudo, curl | sh, ...) for approval. */
  riskCheck: boolean
  /** 'avatar' is the person's own AI double: it learns from their materials and speaks in their style. */
  kind: 'teammate' | 'avatar'
  /** Set for the personal avatar only. */
  avatarSetup: AvatarSetup | null
  createdAt: string
}

export interface ModelOptions {
  /** 0 = focused and repeatable, 1+ = more varied. Null = the model's default. */
  temperature: number | null
  /** Longest reply in tokens. Null = 8192. */
  maxTokens: number | null
  /** Give up on the model after this many seconds without any output. Null = 90. */
  timeoutSec: number | null
}

export const DEFAULT_MODEL_OPTIONS: ModelOptions = { temperature: null, maxTokens: null, timeoutSec: null }

export interface AvatarSetup {
  /** True once the person finished the three-step setup. */
  done: boolean
  /** private: only the avatar uses what it learned. team: other teammates may ask it about the person. */
  visibility: 'private' | 'team'
  /** File names (or "Pasted text") the avatar learned from. */
  materials: string[]
  /** What the avatar learned: work context, people, preferences and writing style. */
  profile: string
  learnedAt: string | null
}

/** One step of a TeamFlow: a teammate does one job. Steps that share a stage run at the same time. */
export interface FlowStep {
  id: string
  title: string
  teammateId: string
  instruction: string
  stage: number
}

/** A TeamFlow: several teammates arranged into a repeatable process. */
export interface Flow {
  id: string
  name: string
  description: string
  steps: FlowStep[]
  createdAt: string
  updatedAt: string
}

export type FlowRunStatus = 'running' | 'done' | 'failed' | 'cancelled'

export interface FlowRunStep {
  stepId: string
  status: 'pending' | 'running' | 'done' | 'failed' | 'skipped'
  conversationId: string | null
  output: string | null
}

export interface FlowRun {
  id: string
  flowId: string
  input: string
  status: FlowRunStatus
  steps: FlowRunStep[]
  result: string | null
  error: string | null
  createdAt: string
  updatedAt: string
}

/** One recorded browser action. Values may hold {{placeholders}} filled in at replay time. */
export interface RecordedStep {
  kind: 'navigate' | 'click' | 'type' | 'press' | 'select'
  selector?: string
  value?: string
  url?: string
  /** What the person saw, e.g. the button text. Shown in the step list. */
  label?: string
}

/** A browser routine the person recorded once and teammates can replay. */
export interface Recording {
  id: string
  name: string
  description: string
  startUrl: string
  steps: RecordedStep[]
  createdAt: string
}

export type TeammateInput = Omit<Teammate, 'id' | 'status' | 'createdAt' | 'listening' | 'workDir' | 'riskCheck' | 'kind' | 'avatarSetup' | 'modelOptions'> & {
  modelOptions?: ModelOptions
  workDir?: string | null
  riskCheck?: boolean
  kind?: 'teammate' | 'avatar'
}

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
  /** The SKILL.md body. Teammates see only name + description until they load it with use_skill. */
  instructions: string
  builtin: boolean
  /** Where it came from: "owner/repo/skill" (Skill Market), "upload", "learned:<teammateId>", or null (built in / written here). */
  source: string | null
}

/** A skill listed in the public skills.sh directory. */
export interface MarketSkill {
  /** owner/repo/skillId */
  id: string
  name: string
  source: string
  installs: number
  installed: boolean
}

export type McpTransport = 'stdio' | 'http'

/** An MCP server (a "connector"). Secret values are never sent to the UI. */
export interface McpServer {
  id: string
  name: string
  description: string
  transport: McpTransport
  command: string | null
  args: string[]
  url: string | null
  /** Names of env vars (stdio) or headers (http) that have a value set. */
  secretKeys: string[]
  /** True when the connector has signed in to its service through the browser. */
  signedIn: boolean
  enabled: boolean
  /** Where it was installed from: a featured id, a registry name, or null for a custom server. */
  origin: string | null
}

export interface McpServerInput {
  id?: string
  name: string
  description: string
  transport: McpTransport
  command: string | null
  args: string[]
  url: string | null
  /** Env vars (stdio) or headers (http) to set. An empty string removes one; omitted keys keep their value. */
  secrets: Record<string, string>
  enabled: boolean
  origin: string | null
}

export interface McpTool {
  name: string
  description: string
  readOnly: boolean
}

export interface McpStatus {
  /** 'auth' means the service needs the user to sign in through the browser first. */
  state: 'off' | 'connecting' | 'connected' | 'auth' | 'error'
  error?: string
  tools: McpTool[]
}

/** A connector Teamly can install: featured, or from the official MCP Registry. */
export interface MarketConnector {
  id: string
  name: string
  description: string
  category: string
  websiteUrl: string | null
  /** How Teamly runs it, or null when it can't (e.g. needs Docker or an unsupported runtime). */
  install: Omit<McpServerInput, 'secrets' | 'enabled'> | null
  /** Values the user must or may provide: env vars (stdio) or headers (http). */
  inputs: { name: string; description: string; required: boolean; secret: boolean; placeholder?: string }[]
  installed: boolean
  featured: boolean
  /** True when adding it opens the service's own sign-in page. */
  signIn?: boolean
}

/** A plugin in the Plugin Market (open Claude Code plugin format): a bundle of skills, commands and MCP servers. */
export interface MarketPlugin {
  id: string
  name: string
  description: string
  category: string
  author: string
  homepage: string | null
  /** False when Teamly can't fetch it (not hosted on GitHub). */
  installable: boolean
  installed: boolean
}

export interface InstalledPlugin {
  name: string
  skillIds: string[]
  serverIds: string[]
  /** Settings its connectors still need, as "server: VARIABLE". */
  needs: string[]
  installedAt: number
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

export type ConversationSource = 'app' | 'slack' | 'trigger' | 'api' | 'group' | 'flow' | 'avatar'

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
  /** Language teammates reply in. 'auto' = the language the person wrote in. */
  responseLanguage: string
  /** After a complex task, teammates may write a reusable skill from what they did. */
  selfEvolve: boolean
  launchAtLogin: boolean
  keepAwake: boolean
  /** The person using Teamly, shown in the sidebar. */
  userName: string
}

export type SecretName = 'nimKey' | 'slackBotToken' | 'slackAppToken' | 'githubToken' | 'mem0Key' | 'apiToken'

export interface SettingsPatch {
  nimBaseUrl?: string
  defaultModel?: string
  memoryMode?: 'local' | 'platform'
  apiPort?: number
  onboarded?: boolean
  responseLanguage?: string
  selfEvolve?: boolean
  launchAtLogin?: boolean
  keepAwake?: boolean
  userName?: string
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
  | { type: 'task'; task?: Task }
  | { type: 'approval'; approval: Approval }
  | { type: 'teammate'; teammate: Teammate }
  | { type: 'group'; group: Group | null; id: string }
  | { type: 'activity'; entry: ActivityEntry }
  | { type: 'connectors'; status: ConnectorStatus }
  | { type: 'mcp'; id: string; status: McpStatus }
  | { type: 'skills' }
  | { type: 'flow' }
  | { type: 'flowRun'; run: FlowRun }
  | { type: 'recording' }
  | { type: 'settings' }
  | { type: 'update'; state: UpdateState }
  | { type: 'thinking'; conversationId: string; phase: 'waiting' | 'thinking' | 'tool'; text?: string }
  | { type: 'recorder'; state: 'recording' | 'stopped'; url: string; steps: RecordedStep[] }

/** A file in a teammate's work folder. */
export interface WorkFile {
  /** Relative to the work folder, with forward slashes. */
  path: string
  absPath: string
  size: number
  modifiedAt: string
}

/** Where the app's self-update stands. */
/** How Teamly can be removed from this computer, for the Uninstall section of Settings. */
export interface UninstallInfo {
  method: 'nsis' | 'store' | 'mac' | 'appimage' | 'deb' | 'portable' | 'dev'
  supported: boolean
  note: string
  /** Folders removed (to the Recycle Bin / Trash) when the person also removes their data. */
  dataDirs: string[]
  /** The workspace, when it is a general folder Teamly should not remove. */
  keptDirs: string[]
}

export interface UpdateState {
  status: 'idle' | 'dev' | 'checking' | 'current' | 'downloading' | 'ready' | 'error'
  /** The running version. */
  version: string
  /** The version being downloaded or ready to install. */
  next?: string
  progress?: number
  notes?: string
  checkedAt?: string
  error?: string
}
