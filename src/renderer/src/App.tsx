import { Suspense, lazy, useEffect, useState } from 'react'
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { ErrorBoundary } from './components/ErrorBoundary'
import { UpdateMascot } from './components/UpdateMascot'
import { Sidebar } from './components/Sidebar'
import { api, useData } from './lib'
import { TasksPage } from './pages/Tasks'
import { Onboarding } from './pages/Onboarding'

// Pages load when first opened, so the app starts without parsing every page up front.
const ActivityPage = lazy(() => import('./pages/Activity').then((m) => ({ default: m.ActivityPage })))
const ApprovalsPage = lazy(() => import('./pages/Approvals').then((m) => ({ default: m.ApprovalsPage })))
const AutonomousPage = lazy(() => import('./pages/Autonomous').then((m) => ({ default: m.AutonomousPage })))
const BoardPage = lazy(() => import('./pages/Board').then((m) => ({ default: m.BoardPage })))
const AtTeammatePage = lazy(() => import('./pages/AtTeammate').then((m) => ({ default: m.AtTeammatePage })))
const ResourcesPage = lazy(() => import('./pages/Resources').then((m) => ({ default: m.ResourcesPage })))
const FlowPage = lazy(() => import('./pages/Flows').then((m) => ({ default: m.FlowPage })))
const NewFlowPage = lazy(() => import('./pages/Flows').then((m) => ({ default: m.NewFlowPage })))
const AvatarSetupPage = lazy(() => import('./pages/AvatarSetup').then((m) => ({ default: m.AvatarSetupPage })))
const GroupPage = lazy(() => import('./pages/Group').then((m) => ({ default: m.GroupPage })))
const NewGroupPage = lazy(() => import('./pages/Group').then((m) => ({ default: m.NewGroupPage })))
const HomePage = lazy(() => import('./pages/Home').then((m) => ({ default: m.HomePage })))
const NewTeammatePage = lazy(() => import('./pages/NewTeammate').then((m) => ({ default: m.NewTeammatePage })))
const SettingsPage = lazy(() => import('./pages/Settings').then((m) => ({ default: m.SettingsPage })))
const TalentPage = lazy(() => import('./pages/Talent').then((m) => ({ default: m.TalentPage })))
const TeammatePage = lazy(() => import('./pages/Teammate').then((m) => ({ default: m.TeammatePage })))
const TeammatesPage = lazy(() => import('./pages/Teammates').then((m) => ({ default: m.TeammatesPage })))

/** Resets the error screen when the person moves to another page. */
function RouteBoundary({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation()
  // Keyed on the path so each page plays its entrance once when opened.
  return (
    <ErrorBoundary resetKey={pathname}>
      <div key={pathname.split('/').slice(0, 3).join('/')} className="page-enter h-full">
        {children}
      </div>
    </ErrorBoundary>
  )
}

export function App() {
  const [replay, setReplay] = useState(() => location.hash.startsWith('#/welcome'))
  useEffect(() => {
    const on = (): void => setReplay(location.hash.startsWith('#/welcome'))
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  const settings = useData(
    () => api.settings(),
    [],
    (e) => e.type === 'settings'
  )
  const teammates = useData(
    () => api.listTeammates(),
    [],
    (e) => e.type === 'teammate'
  )
  const groups = useData(
    () => api.listGroups(),
    [],
    (e) => e.type === 'group' || e.type === 'teammate'
  )
  const tasks = useData(
    () => api.listTasks(),
    [],
    (e) => e.type === 'task'
  )
  const active = (tasks.data ?? []).filter((t) => t.status === 'running' || t.status === 'queued' || t.status === 'waiting_approval').length
  const pending = useData(
    () => api.listApprovals('pending'),
    [],
    (e) => e.type === 'approval'
  )

  if (!settings.data || !teammates.data) return <div className="h-full bg-white" />
  // Settings can replay onboarding; it opens over the app until finished.
  if (!settings.data.onboarded || replay)
    return (
      <Onboarding
        settings={settings.data}
        onDone={() => {
          setReplay(false)
          if (location.hash.startsWith('#/welcome')) location.hash = '#/tasks'
          settings.reload()
          teammates.reload()
        }}
      />
    )

  return (
    <HashRouter>
      <div className="flex h-full">
        <UpdateMascot />
        <Sidebar teammates={teammates.data} groups={groups.data ?? []} active={active} pending={pending.data?.length ?? 0} userName={settings.data.userName} />
        <main className="min-w-0 flex-1 overflow-y-auto">
          <div className="mx-auto h-full w-full max-w-[1440px]">
          <RouteBoundary>
            <Suspense fallback={null}>
              <Routes>
                <Route path="/" element={<Navigate to="/tasks" replace />} />
                <Route path="/tasks" element={<TasksPage />} />
                <Route path="/home" element={<HomePage />} />
                <Route path="/at-teammate" element={<AtTeammatePage />} />
                <Route path="/board" element={<BoardPage />} />
                <Route path="/autonomous" element={<AutonomousPage />} />
                <Route path="/talent" element={<TalentPage />} />
                <Route path="/teammates" element={<TeammatesPage />} />
                <Route path="/groups/new" element={<NewGroupPage />} />
                <Route path="/groups/:id" element={<GroupPage />} />
                <Route path="/approvals" element={<ApprovalsPage />} />
                <Route path="/resources" element={<Navigate to="/resources/plugins" replace />} />
                <Route path="/resources/:tab" element={<ResourcesPage />} />
                <Route path="/flows" element={<Navigate to="/resources/flows" replace />} />
                <Route path="/flows/new" element={<NewFlowPage />} />
                <Route path="/flows/:id" element={<FlowPage />} />
                <Route path="/avatar/setup" element={<AvatarSetupPage />} />
                <Route path="/knowledge" element={<Navigate to="/resources/knowledge" replace />} />
                <Route path="/skills" element={<Navigate to="/resources/skills" replace />} />
                <Route path="/connectors" element={<Navigate to="/resources/connectors" replace />} />
                <Route path="/plugins" element={<Navigate to="/resources/plugins" replace />} />
                <Route path="/activity" element={<ActivityPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="/teammates/new" element={<NewTeammatePage />} />
                <Route path="/teammates/:id" element={<TeammatePage />} />
              </Routes>
            </Suspense>
          </RouteBoundary>
          </div>
        </main>
      </div>
    </HashRouter>
  )
}
