import { Pause, Play, Plus } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { Avatar, Button, Empty, PageHeader, Toggle, cx } from '../components/ui'
import { STATUS_LABEL, api, timeAgo, useData } from '../lib'

const DOT: Record<string, string> = { idle: 'bg-mint-400', working: 'bg-brand-400 pulse-dot', waiting: 'bg-amber-400', paused: 'bg-ink-600' }

export function TeammatesPage() {
  const nav = useNavigate()
  const list = useData(() => api.listTeammates(), [], (e) => e.type === 'teammate')
  const settings = useData(() => api.settings(), [])
  return (
    <div>
      <PageHeader
        title="All teammates"
        subtitle="Pause a teammate to stop all their work, or turn off @mention so they ignore Slack."
        actions={
          <>
            <Button onClick={() => nav('/talent')}>Talent Market</Button>
            <Button variant="primary" onClick={() => nav('/teammates/new')}>
              <Plus size={15} /> New teammate
            </Button>
          </>
        }
      />
      <div className="px-10 pb-10">
        {list.data?.length === 0 && <Empty title="No teammates yet">Hire one from the Talent Market.</Empty>}
        {list.data && list.data.length > 0 && (
          <div className="overflow-hidden rounded-xl border border-ink-700">
            <table className="w-full text-[15px]">
              <thead className="bg-ink-850 text-left text-[14px] text-ink-400">
                <tr>
                  <th className="px-5 py-3 font-normal">Teammate</th>
                  <th className="px-5 py-3 font-normal">Role</th>
                  <th className="px-5 py-3 font-normal">Status</th>
                  <th className="px-5 py-3 font-normal">Model</th>
                  <th className="px-5 py-3 font-normal">Joined</th>
                  <th className="px-5 py-3 font-normal">@mention</th>
                  <th className="px-5 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-700">
                {list.data.map((t) => (
                  <tr key={t.id} className="hover:bg-ink-850/60">
                    <td className="px-5 py-3.5">
                      <Link to={`/teammates/${t.id}`} className="flex items-center gap-2.5 font-medium hover:underline">
                        <Avatar avatar={t.avatar} color={t.color} size={30} />
                        {t.name}
                      </Link>
                    </td>
                    <td className="px-5 py-3.5">{t.role}</td>
                    <td className="px-5 py-3.5">
                      <span className="flex items-center gap-2 text-ink-400">
                        <span className={cx('h-1.5 w-1.5 rounded-full', DOT[t.status])} />
                        {t.status === 'idle' ? 'Online' : STATUS_LABEL[t.status]}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-ink-300">{(t.model ?? settings.data?.defaultModel ?? '').split('/').pop()}</td>
                    <td className="px-5 py-3.5 text-ink-400">{timeAgo(t.createdAt)}</td>
                    <td className="px-5 py-3.5">
                      <Toggle checked={t.listening} label="@mention" onChange={(v) => void api.setTeammateListening(t.id, v)} />
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <Button size="sm" variant="ghost" onClick={() => void api.setPaused(t.id, t.status !== 'paused')}>
                        {t.status === 'paused' ? <><Play size={13} /> Resume</> : <><Pause size={13} /> Pause</>}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
