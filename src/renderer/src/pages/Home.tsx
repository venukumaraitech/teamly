import { Bot, CheckCircle2, Inbox, Loader2, Plus } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { ApprovalCard } from '../components/ApprovalCard'
import { Avatar, Badge, Button, Card, Empty, PageHeader, SectionTitle } from '../components/ui'
import { STATUS_LABEL, STATUS_TONE, api, timeAgo, useData } from '../lib'

function Stat({ label, value, icon, tone }: { label: string; value: number; icon: React.ReactNode; tone: string }) {
  return (
    <Card className="flex items-center gap-3 p-4">
      <span className={`flex h-9 w-9 items-center justify-center rounded-lg ${tone}`}>{icon}</span>
      <div>
        <p className="text-xl font-semibold tabular-nums">{value}</p>
        <p className="text-xs text-ink-400">{label}</p>
      </div>
    </Card>
  )
}

export function HomePage() {
  const nav = useNavigate()
  const dash = useData(() => api.dashboard(), [], (e) => e.type !== 'delta' && e.type !== 'message')
  const approvals = useData(() => api.listApprovals('pending'), [], (e) => e.type === 'approval')
  const connectors = useData(() => api.connectors(), [], (e) => e.type === 'connectors')
  const settings = useData(() => api.settings(), [])
  const d = dash.data
  const byId = new Map((d?.teammates ?? []).map((t) => [t.id, t]))
  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'

  const setupHints: { text: string; to: string }[] = []
  if (settings.data && !settings.data.hasNimKey) setupHints.push({ text: 'Add your NVIDIA NIM key so teammates can think.', to: '/settings' })
  if (connectors.data?.embedder === 'missing') setupHints.push({ text: 'The local embedding model is missing, so memory and knowledge search are off. Run "npm run fetch-model".', to: '/settings' })

  return (
    <div>
      <PageHeader
        title={greeting}
        subtitle="Here's what your teammates are up to."
        actions={
          <Button variant="primary" onClick={() => nav('/teammates/new')}>
            <Plus size={15} /> New teammate
          </Button>
        }
      />
      <div className="space-y-8 px-8 py-6">
        {setupHints.map((h) => (
          <Link key={h.text} to={h.to} className="block rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-400 hover:bg-amber-400/15">
            {h.text}
          </Link>
        ))}
        <div className="grid grid-cols-4 gap-4">
          <Stat label="Teammates" value={d?.teammates.length ?? 0} icon={<Bot size={18} />} tone="bg-brand-500/15 text-brand-300" />
          <Stat label="Working now" value={d?.runningTasks ?? 0} icon={<Loader2 size={18} />} tone="bg-brand-500/15 text-brand-300" />
          <Stat label="Need your approval" value={d?.pendingApprovals ?? 0} icon={<Inbox size={18} />} tone="bg-amber-400/15 text-amber-400" />
          <Stat label="Tasks today" value={d?.tasksToday ?? 0} icon={<CheckCircle2 size={18} />} tone="bg-mint-400/15 text-mint-400" />
        </div>

        <div className="grid grid-cols-[1.4fr_1fr] gap-6">
          <div className="space-y-8">
            <section>
              <SectionTitle title="Needs your action" hint="Risky actions wait here until you approve them." />
              {approvals.data && approvals.data.length > 0 ? (
                <div className="space-y-3">
                  {approvals.data.slice(0, 5).map((a) => (
                    <ApprovalCard key={a.id} approval={a} teammate={byId.get(a.teammateId)} />
                  ))}
                </div>
              ) : (
                <Empty icon={<CheckCircle2 size={22} />} title="You're all caught up" />
              )}
            </section>

            <section>
              <SectionTitle title="Recent work" />
              <Card className="divide-y divide-ink-700/60">
                {(d?.recentTasks ?? []).map((t) => {
                  const tm = byId.get(t.teammateId)
                  return (
                    <Link key={t.id} to={`/teammates/${t.teammateId}?c=${t.conversationId}`} className="flex items-center gap-3 px-4 py-3 hover:bg-ink-850">
                      {tm && <Avatar emoji={tm.avatar} color={tm.color} size={28} />}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm">{t.title}</p>
                        <p className="text-[11px] text-ink-400">
                          {tm?.name} · via {t.source} · {timeAgo(t.createdAt)}
                        </p>
                      </div>
                      <Badge tone={STATUS_TONE[t.status]} dot={t.status === 'running'}>
                        {STATUS_LABEL[t.status]}
                      </Badge>
                    </Link>
                  )
                })}
                {d && d.recentTasks.length === 0 && <p className="px-4 py-6 text-center text-sm text-ink-400">No tasks yet. Say hi to a teammate to get started.</p>}
              </Card>
            </section>
          </div>

          <div className="space-y-8">
            <section>
              <SectionTitle title="Team" />
              <div className="space-y-2">
                {(d?.teammates ?? []).map((t) => (
                  <Link key={t.id} to={`/teammates/${t.id}`} className="flex items-center gap-3 rounded-xl border border-ink-700/70 bg-ink-900 p-3 hover:border-ink-600">
                    <Avatar emoji={t.avatar} color={t.color} size={34} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{t.name}</p>
                      <p className="truncate text-xs text-ink-400">{t.role}</p>
                    </div>
                    <Badge tone={STATUS_TONE[t.status]} dot>
                      {STATUS_LABEL[t.status]}
                    </Badge>
                  </Link>
                ))}
              </div>
            </section>
            <section>
              <SectionTitle title="Activity" action={<Link to="/activity" className="text-xs text-brand-300 hover:underline">See all</Link>} />
              <ol className="space-y-2.5 border-l border-ink-700 pl-4">
                {(d?.recentActivity ?? []).slice(0, 10).map((a) => (
                  <li key={a.id} className="relative text-xs">
                    <span className="absolute -left-[21px] top-1 h-2 w-2 rounded-full bg-ink-600" />
                    <p className="text-ink-300">{a.message}</p>
                    <p className="text-[11px] text-ink-400">{timeAgo(a.createdAt)}</p>
                  </li>
                ))}
              </ol>
            </section>
          </div>
        </div>
      </div>
    </div>
  )
}
