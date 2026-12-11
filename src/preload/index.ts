import { contextBridge, ipcRenderer, webUtils } from 'electron'

// Must match the handler names in src/main/ipc.ts.
const METHODS = [
  'dashboard', 'settings', 'updateSettings', 'listModels', 'testModel', 'connectors', 'apiInfo',
  'templates', 'tools', 'listTeammates', 'getTeammate', 'createTeammate', 'updateTeammate', 'deleteTeammate', 'setPaused', 'setTeammateListening',
  'listGroups', 'getGroup', 'saveGroup', 'deleteGroup', 'setGroupListening', 'listGroupConversations', 'sendGroupMessage', 'listGroupTasks',
  'listConversations', 'listMessages', 'sendMessage', 'deleteConversation',
  'listTasks', 'listApprovals', 'decideApproval', 'listActivity',
  'listSkills', 'saveSkill', 'deleteSkill', 'skillFiles', 'searchSkillMarket', 'cachedSkillMarket', 'skillCategories', 'installSkill', 'uploadSkill',
  'listConnectors', 'connectorStatuses', 'featuredConnectors', 'searchConnectorRegistry', 'saveConnector', 'removeConnector', 'setConnectorEnabled', 'reconnectConnector', 'signInConnector', 'signOutConnector', 'pluginMarket', 'pluginLogo', 'installedPlugins', 'installPlugin', 'removePlugin', 'riskRules',
  'listTriggers', 'saveTrigger', 'deleteTrigger', 'runTriggerNow',
  'listMemories', 'addMemory', 'updateMemory', 'deleteMemory',
  'listDocs', 'addDocFiles', 'addDocText', 'deleteDoc', 'searchKnowledge',
  'teammateFolder', 'attachFiles', 'listWorkFiles', 'deleteWorkFile',
  'listFlows', 'getFlow', 'saveFlow', 'deleteFlow', 'planFlow', 'runFlow', 'cancelFlowRun', 'listFlowRuns',
  'avatarLearn', 'avatarVisibility', 'avatarReset', 'avatarFileTypes',
  'listRecordings', 'saveRecording', 'deleteRecording', 'startRecording', 'recordingGo', 'stopRecording', 'replayRecording',
  'pickFiles', 'openPath', 'showInFolder', 'getZoom', 'setZoom', 'updateState', 'checkForUpdates', 'installUpdate', 'openExternal', 'chooseWorkspace', 'pickFolder', 'uninstallInfo', 'uninstall'
] as const

const api: Record<string, unknown> = {}
for (const m of METHODS) api[m] = (...args: unknown[]) => ipcRenderer.invoke(`teamly:${m}`, ...args)
api.onEvent = (cb: (e: unknown) => void) => {
  const listener = (_: unknown, e: unknown): void => cb(e)
  ipcRenderer.on('teamly:event', listener)
  return () => ipcRenderer.removeListener('teamly:event', listener)
}
api.platform = process.platform
// Dropped files carry no path in a sandboxed page; this recovers it.
api.pathForFile = (f: File) => webUtils.getPathForFile(f)

contextBridge.exposeInMainWorld('teamly', api)
