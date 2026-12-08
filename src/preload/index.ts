import { contextBridge, ipcRenderer } from 'electron'

// Must match the handler names in src/main/ipc.ts.
const METHODS = [
  'dashboard', 'settings', 'updateSettings', 'listModels', 'connectors', 'apiInfo',
  'templates', 'tools', 'listTeammates', 'getTeammate', 'createTeammate', 'updateTeammate', 'deleteTeammate', 'setPaused', 'setTeammateListening',
  'listGroups', 'getGroup', 'saveGroup', 'deleteGroup', 'setGroupListening', 'listGroupConversations', 'sendGroupMessage', 'listGroupTasks',
  'listConversations', 'listMessages', 'sendMessage', 'deleteConversation',
  'listTasks', 'listApprovals', 'decideApproval', 'listActivity',
  'listSkills', 'saveSkill', 'deleteSkill',
  'listTriggers', 'saveTrigger', 'deleteTrigger', 'runTriggerNow',
  'listMemories', 'addMemory', 'updateMemory', 'deleteMemory',
  'listDocs', 'addDocFiles', 'addDocText', 'deleteDoc', 'searchKnowledge',
  'teammateFolder',
  'pickFiles', 'openPath', 'openExternal', 'chooseWorkspace'
] as const

const api: Record<string, unknown> = {}
for (const m of METHODS) api[m] = (...args: unknown[]) => ipcRenderer.invoke(`teamly:${m}`, ...args)
api.onEvent = (cb: (e: unknown) => void) => {
  const listener = (_: unknown, e: unknown): void => cb(e)
  ipcRenderer.on('teamly:event', listener)
  return () => ipcRenderer.removeListener('teamly:event', listener)
}
api.platform = process.platform

contextBridge.exposeInMainWorld('teamly', api)
