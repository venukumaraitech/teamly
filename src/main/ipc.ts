import type { TeamlyCore } from './core'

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
    deleteSkill: (id: string) => s.deleteSkill(id),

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

    teammateFolder: (id: string) => core.filesDir(id)
  }
}

type Handlers = ReturnType<typeof handlers>

/** Methods implemented in the Electron shell rather than the core (dialogs, shell). */
export interface ShellApi {
  pickFiles: () => Promise<string[]>
  openPath: (path: string) => Promise<void>
  openExternal: (url: string) => Promise<void>
  chooseWorkspace: () => Promise<string | null>
}

export type TeamlyApi = {
  [K in keyof Handlers]: (...args: Parameters<Handlers[K]>) => Promise<Awaited<ReturnType<Handlers[K]>>>
} & ShellApi & {
    onEvent: (cb: (e: import('@shared/types').TeamlyEvent) => void) => () => void
  }

export const SHELL_METHODS: (keyof ShellApi)[] = ['pickFiles', 'openPath', 'openExternal', 'chooseWorkspace']
