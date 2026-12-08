import { HashRouter, Route, Routes } from 'react-router-dom'
import { Sidebar } from './components/Sidebar'
import { api, useData } from './lib'
import { ActivityPage } from './pages/Activity'
import { ApprovalsPage } from './pages/Approvals'
import { HomePage } from './pages/Home'
import { KnowledgePage } from './pages/Knowledge'
import { NewTeammatePage } from './pages/NewTeammate'
import { Onboarding } from './pages/Onboarding'
import { SettingsPage } from './pages/Settings'
import { SkillsPage } from './pages/Skills'
import { TeammatePage } from './pages/Teammate'

export function App() {
  const settings = useData(() => api.settings(), [])
  const teammates = useData(() => api.listTeammates(), [], (e) => e.type === 'teammate')
  const pending = useData(() => api.listApprovals('pending'), [], (e) => e.type === 'approval')

  if (!settings.data || !teammates.data) return <div className="h-full bg-ink-950" />
  if (!settings.data.onboarded) return <Onboarding settings={settings.data} onDone={() => { settings.reload(); teammates.reload() }} />

  return (
    <HashRouter>
      <div className="flex h-full">
        <Sidebar teammates={teammates.data} pending={pending.data?.length ?? 0} />
        <main className="min-w-0 flex-1 overflow-y-auto">
          <Routes>
            <Route path="/" element={<HomePage />} />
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
