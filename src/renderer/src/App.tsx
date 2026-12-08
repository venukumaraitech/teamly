import { HashRouter, Route, Routes } from 'react-router-dom'
import { Sidebar } from './components/Sidebar'
import { api, useData } from './lib'
import { ActivityPage } from './pages/Activity'
import { ApprovalsPage } from './pages/Approvals'
import { AutonomousPage } from './pages/Autonomous'
import { BoardPage } from './pages/Board'
import { GroupPage, NewGroupPage } from './pages/Group'
import { HomePage } from './pages/Home'
import { KnowledgePage } from './pages/Knowledge'
import { NewTeammatePage } from './pages/NewTeammate'
import { Onboarding } from './pages/Onboarding'
import { SettingsPage } from './pages/Settings'
import { SkillsPage } from './pages/Skills'
import { TalentPage } from './pages/Talent'
import { TeammatePage } from './pages/Teammate'
import { TeammatesPage } from './pages/Teammates'

export function App() {
  const settings = useData(() => api.settings(), [])
  const teammates = useData(() => api.listTeammates(), [], (e) => e.type === 'teammate')
  const groups = useData(() => api.listGroups(), [], (e) => e.type === 'group' || e.type === 'teammate')
  const tasks = useData(() => api.listTasks(), [], (e) => e.type === 'task')
  const active = (tasks.data ?? []).filter((t) => t.status === 'running' || t.status === 'queued' || t.status === 'waiting_approval').length
  const pending = useData(() => api.listApprovals('pending'), [], (e) => e.type === 'approval')

  if (!settings.data || !teammates.data) return <div className="h-full bg-white" />
  if (!settings.data.onboarded) return <Onboarding settings={settings.data} onDone={() => { settings.reload(); teammates.reload() }} />

  return (
    <HashRouter>
      <div className="flex h-full">
        <Sidebar teammates={teammates.data} groups={groups.data ?? []} active={active} pending={pending.data?.length ?? 0} />
        <main className="min-w-0 flex-1 overflow-y-auto">
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/board" element={<BoardPage />} />
            <Route path="/autonomous" element={<AutonomousPage />} />
            <Route path="/talent" element={<TalentPage />} />
            <Route path="/teammates" element={<TeammatesPage />} />
            <Route path="/groups/new" element={<NewGroupPage />} />
            <Route path="/groups/:id" element={<GroupPage />} />
            <Route path="/approvals" element={<ApprovalsPage />} />
            <Route path="/knowledge" element={<KnowledgePage />} />
            <Route path="/skills" element={<SkillsPage />} />
            <Route path="/activity" element={<ActivityPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/teammates/new" element={<NewTeammatePage />} />
            <Route path="/teammates/:id" element={<TeammatePage />} />
          </Routes>
        </main>
      </div>
    </HashRouter>
  )
}
