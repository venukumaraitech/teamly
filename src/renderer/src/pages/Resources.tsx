import { ArrowRight, BookOpen, Plug, Puzzle, Sparkles, Video, Workflow } from 'lucide-react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { EmbeddedPage, cx } from '../components/ui'
import { ConnectorsPage } from './Connectors'
import { FlowsPage } from './Flows'
import { KnowledgePage } from './Knowledge'
import { PluginsPage } from './Plugins'
import { RecordingsPage } from './Recordings'
import { SkillsPage } from './Skills'

const TABS = [
  { id: 'plugins', label: 'Plugins', hint: 'Explore and extend teammate capabilities', icon: Puzzle, page: <PluginsPage /> },
  { id: 'skills', label: 'Skills', hint: 'Explore and install skills', icon: Sparkles, page: <SkillsPage /> },
  { id: 'connectors', label: 'Connector', hint: 'Connect tools and services', icon: Plug, page: <ConnectorsPage /> },
  { id: 'knowledge', label: 'Knowledge', hint: 'Capture and share knowledge', icon: BookOpen, page: <KnowledgePage /> },
  { id: 'flows', label: 'TeamFlow', hint: 'Build reusable workflows', icon: Workflow, page: <FlowsPage /> },
  { id: 'recordings', label: 'Recordings', hint: 'Show a browser routine once', icon: Video, page: <RecordingsPage /> }
] as const

/** Capabilities & Resources: one hub with a card per area, the chosen area's page below. */
export function ResourcesPage() {
  const nav = useNavigate()
  const { tab } = useParams()
  const current = TABS.find((t) => t.id === tab)
  if (!current) return <Navigate to="/resources/plugins" replace />
  return (
    <div className="min-h-full bg-white">
      <div className="drag px-10 pb-6 pt-9">
        <h1 className="no-drag text-[24px] font-semibold tracking-tight text-[#141414]">Capabilities &amp; Resources</h1>
        <p className="no-drag mt-1 text-[13px] text-[#636261]">Equip your teammates with the capabilities and resources to do more.</p>
        <div className="no-drag mt-5 grid grid-cols-3 gap-2.5 xl:grid-cols-6">
          {TABS.map((t) => {
            const on = t.id === current.id
            const Icon = t.icon
            return (
              <button
                key={t.id}
                onClick={() => nav(`/resources/${t.id}`)}
                className={cx(
                  'group flex h-[76px] flex-col justify-between rounded-lg border px-3.5 py-3 text-left transition-colors',
                  on ? 'border-mint-400/40 bg-mint-400/[0.06]' : 'border-[#ececec] bg-[#fafafa] hover:border-[#d6d6d6] hover:bg-white'
                )}
              >
                <span className="flex items-center gap-2">
                  <Icon size={16} className={on ? 'text-mint-400' : 'text-[#636261]'} />
                  <span className="text-[14px] font-medium text-[#141414]">{t.label}</span>
                </span>
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate text-[11px] text-[#8e8c8b]">{t.hint}</span>
                  <span
                    className={cx(
                      'flex h-5 w-5 shrink-0 items-center justify-center rounded-full',
                      on ? 'bg-mint-400 text-white' : 'bg-white text-[#8e8c8b] ring-1 ring-[#e6e6e6] group-hover:text-[#141414]'
                    )}
                  >
                    <ArrowRight size={11} />
                  </span>
                </span>
              </button>
            )
          })}
        </div>
      </div>
      <EmbeddedPage>{current.page}</EmbeddedPage>
    </div>
  )
}
