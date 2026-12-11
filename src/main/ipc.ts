import type { McpServerInput, UninstallInfo, UpdateState } from '@shared/types'
import type { TeamlyCore } from './core'
import { RISK_RULES } from './shell'
import { SKILL_CATEGORIES, skillFiles } from './skills'
import { AVATAR_FILE_TYPES } from './avatar'

const need = (core: TeamlyCore): NonNullable<TeamlyCore['browser']> => {
  if (!core.browser) throw new Error('Recording needs the Teamly desktop app.')
  return core.browser
}

/**
 * Every method the renderer may call. The preload bridge exposes exactly these names,
 * and the renderer gets their types from TeamlyApi below.
 */
export function handlers(core: TeamlyCore) {
  const s = core.store
  return {
    dashboard: () => core.dashboard(),
    settings: () => core.settings.view(),
    updateSettings: (patch: Parameters<TeamlyCore['updateSettings']>[0]) => core.updateSettings(patch).then(() => core.settings.view()),
    listModels: () => core.listModels(),
    testModel: (model: string) => core.testModel(model),
    connectors: () => core.status,
    apiInfo: () => core.apiInfo(),

    templates: () => core.templates(),
    tools: () => core.tools(),
    listTeammates: () => s.listTeammates(),
    getTeammate: (id: string) => s.getTeammate(id),
    createTeammate: (input: Parameters<TeamlyCore['createTeammate']>[0]) => core.createTeammate(input),
    updateTeammate: (id: string, input: Parameters<typeof s.updateTeammate>[1]) => s.updateTeammate(id, input),
    deleteTeammate: (id: string) => s.deleteTeammate(id),
    setPaused: (id: string, paused: boolean) => core.setPaused(id, paused),
    setTeammateListening: (id: string, listening: boolean) => s.setTeammateListening(id, listening),

    listGroups: () => s.listGroups(),
    getGroup: (id: string) => s.getGroup(id),
    saveGroup: (g: Parameters<TeamlyCore['saveGroup']>[0]) => core.saveGroup(g),
    deleteGroup: (id: string) => s.deleteGroup(id),
    setGroupListening: (id: string, listening: boolean) => s.setGroupListening(id, listening),
    listGroupConversations: (id: string) => s.listGroupConversations(id),
    sendGroupMessage: (groupId: string, conversationId: string | null, text: string) => core.sendGroupMessage(groupId, conversationId, text),
    listGroupTasks: (groupId: string) => s.listTasks({ groupId, limit: 100 }),

    listConversations: (teammateId: string) => s.listConversations(teammateId),
    listMessages: (conversationId: string) => s.listMessages(conversationId),
    sendMessage: (teammateId: string, conversationId: string | null, text: string) => core.sendMessage(teammateId, conversationId, text),
    deleteConversation: (id: string) => s.deleteConversation(id),

    listTasks: (teammateId?: string) => s.listTasks({ teammateId, limit: 100 }),
    listApprovals: (status?: 'pending' | 'approved' | 'rejected') => s.listApprovals(status),
    decideApproval: (id: string, approve: boolean, note?: string) => core.agent.decide(id, approve, note),
    listActivity: (teammateId?: string) => s.listActivity({ teammateId, limit: 200 }),

    listSkills: () => s.listSkills(),
    saveSkill: (skill: Parameters<TeamlyCore['saveSkill']>[0]) => core.saveSkill(skill),
    deleteSkill: (id: string) => core.skills.remove(id),
    skillFiles: (id: string) => skillFiles(core.settings.workspaceDir, id),
    searchSkillMarket: (q: string) => core.skills.search(q),
    cachedSkillMarket: () => core.skills.cachedPopular(),
    skillCategories: () => SKILL_CATEGORIES,
    installSkill: async (marketId: string, assignAll: boolean) => {
      const skill = await core.skills.install(marketId)
      if (assignAll) core.skills.assignToAll(skill.id)
      return skill
    },
    uploadSkill: (path: string, assignAll: boolean) => {
      const skill = core.skills.upload(path)
      if (assignAll) core.skills.assignToAll(skill.id)
      return skill
    },

    listConnectors: () => core.mcp.list(),
    connectorStatuses: () => core.mcp.statuses(),
    featuredConnectors: () => core.mcp.featured(),
    searchConnectorRegistry: (q: string) => core.mcp.searchRegistry(q),
    saveConnector: async (input: McpServerInput, assignAll: boolean) => {
      const saved = await core.mcp.saveServer(input)
      if (assignAll) core.giveConnectorToAll(saved.id)
      return saved
    },
    removeConnector: (id: string) => core.mcp.remove(id),
    setConnectorEnabled: (id: string, enabled: boolean) => core.mcp.setEnabled(id, enabled),
    reconnectConnector: (id: string) => core.mcp.connect(id),
    signInConnector: (id: string) => core.mcp.signIn(id),
    pluginMarket: (q: string) => core.plugins.market(q),
    pluginLogo: (name: string) => core.plugins.logo(name),
    installedPlugins: () => core.plugins.installed(),
    installPlugin: (name: string, assignAll: boolean) => core.plugins.install(name, assignAll),
    removePlugin: (name: string) => core.plugins.remove(name),
    signOutConnector: (id: string) => core.mcp.signOut(id),
    riskRules: () => RISK_RULES.map((r) => ({ id: r.id, category: r.category, level: r.level, label: r.label })),

    listTriggers: (teammateId?: string) => s.listTriggers(teammateId),
    saveTrigger: (t: Parameters<TeamlyCore['saveTrigger']>[0]) => core.saveTrigger(t),
    deleteTrigger: (id: string) => core.deleteTrigger(id),
    runTriggerNow: (id: string) => core.runTriggerNow(id),

    listMemories: (teammateId: string) => core.listMemories(teammateId),
    addMemory: (teammateId: string, text: string) => core.addMemory(teammateId, text),
    updateMemory: (teammateId: string, id: string, text: string) => core.updateMemory(teammateId, id, text),
    deleteMemory: (teammateId: string, id: string) => core.deleteMemory(teammateId, id),

    listDocs: () => s.listDocs(),
    addDocFiles: async (paths: string[]) => {
      const out = []
      for (const p of paths) out.push(await core.knowledge.addFile(p))
      return out
    },
    addDocText: (title: string, text: string) => core.knowledge.addText(title, text),
    deleteDoc: (id: string) => core.knowledge.deleteDoc(id),
    searchKnowledge: (q: string) => core.knowledge.search(q, 8),

    teammateFolder: (id: string) => core.workDir(id),
    attachFiles: (id: string, paths: string[]) => core.attachFiles(id, paths),
    listWorkFiles: (id: string) => core.listWorkFiles(id),
    deleteWorkFile: (id: string, rel: string) => core.deleteWorkFile(id, rel),

    listFlows: () => s.listFlows(),
    getFlow: (id: string) => s.getFlow(id),
    saveFlow: (f: Parameters<TeamlyCore['flows']['save']>[0]) => core.flows.save(f),
    deleteFlow: (id: string) => s.deleteFlow(id),
    planFlow: (request: string) => core.flows.plan(request),
    runFlow: (id: string, input: string) => core.flows.start(id, input),
    cancelFlowRun: (runId: string) => core.flows.cancel(runId),
    listFlowRuns: (flowId?: string) => s.listFlowRuns(flowId),

    avatarLearn: (input: Parameters<TeamlyCore['avatar']['learn']>[0]) => core.avatar.learn(input),
    avatarVisibility: (v: 'private' | 'team') => core.avatar.setVisibility(v),
    avatarReset: () => core.avatar.reset(),
    avatarFileTypes: () => AVATAR_FILE_TYPES,

    listRecordings: () => s.listRecordings(),
    saveRecording: (r: Parameters<typeof s.saveRecording>[0]) => {
      if (!r.name.trim()) throw new Error('Give the recording a name.')
      const clash = s.findRecording(r.name)
      if (clash && clash.id !== r.id) throw new Error(`There is already a recording called "${r.name}".`)
      if (r.steps.length === 0) throw new Error('This recording has no steps.')
      return s.saveRecording({ ...r, name: r.name.trim() })
    },
    deleteRecording: (id: string) => s.deleteRecording(id),
    startRecording: (url: string) => need(core).start(url),
    recordingGo: (url: string) => need(core).go(url),
    stopRecording: () => need(core).stop(),
    replayRecording: async (id: string, values: Record<string, string>) => {
      const rec = s.getRecording(id)
      if (!rec) throw new Error('Recording not found')
      return need(core).replay(rec, values)
    }
  }
}

type Handlers = ReturnType<typeof handlers>

/** Methods implemented in the Electron shell rather than the core (dialogs, shell). */
export interface ShellApi {
  pickFiles: () => Promise<string[]>
  openPath: (path: string) => Promise<void>
  showInFolder: (path: string) => Promise<void>
  getZoom: () => Promise<number>
  updateState: () => Promise<UpdateState>
  checkForUpdates: () => Promise<UpdateState>
  installUpdate: () => Promise<void>
  setZoom: (zoom: number) => Promise<number>
  openExternal: (url: string) => Promise<void>
  chooseWorkspace: () => Promise<string | null>
  pickFolder: (title?: string) => Promise<string | null>
  uninstallInfo: () => Promise<UninstallInfo>
  uninstall: (removeData: boolean) => Promise<{ ok: boolean; message?: string }>
}

export type TeamlyApi = {
  [K in keyof Handlers]: (...args: Parameters<Handlers[K]>) => Promise<Awaited<ReturnType<Handlers[K]>>>
} & ShellApi & {
    onEvent: (cb: (e: import('@shared/types').TeamlyEvent) => void) => () => void
  }

export const SHELL_METHODS: (keyof ShellApi)[] = ['pickFiles', 'openPath', 'showInFolder', 'getZoom', 'setZoom', 'updateState', 'checkForUpdates', 'installUpdate', 'openExternal', 'chooseWorkspace', 'pickFolder', 'uninstallInfo', 'uninstall']
