import { ArrowRight, AtSign, Bot, CheckCircle2, Inbox, Link2, Loader2, MessagesSquare, Plus, Users } from 'lucide-react'
import { Fragment } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ApprovalCard } from '../components/ApprovalCard'
import { Avatar, Badge, Button, Card, Empty, SectionTitle } from '../components/ui'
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

  const connected = connectors.data?.slack === 'connected'
  const STEPS = [
    { title: 'Connect Slack', hint: connected ? 'Connected' : 'Add bot and app tokens in Settings', to: '/settings', icon: <MessagesSquare size={18} />, done: connected },
    { title: 'Bind a channel or DM', hint: 'Give a group its own channel', to: (d?.groups[0] ? `/groups/${d.groups[0].id}` : '/groups/new'), icon: <Link2 size={18} />, done: !!d?.groups.some((g) => g.slackChannel) },
    { title: 'Teammates collaborate', hint: 'The leader hands work to the others', to: '/board', icon: <Users size={18} />, done: (d?.runningTasks ?? 0) > 0 }
  ]
  const setupHints: { text: string; to: string }[] = []
  if (settings.data && !settings.data.hasNimKey) setupHints.push({ text: 'Add your NVIDIA NIM key so teammates can think.', to: '/settings' })
  if (connectors.data?.embedder === 'missing') setupHints.push({ text: 'The local embedding model is missing, so memory and knowledge search are off. Run "npm run fetch-model".', to: '/settings' })

  return (
    <div>
      <div className="px-10 pb-2 pt-9">
        <div className="flex items-start justify-between gap-6">
          <div>
            <p className="text-[14px] text-ink-400">{greeting}</p>
            <h1 className="mt-1 text-[32px] font-semibold tracking-tight">
              Put <span className="text-brand-500">@Teammates</span> to work in your team chat
            </h1>
            <p className="mt-2 max-w-2xl text-[15px] text-ink-400">Mention a teammate in Slack or here, and it picks up the task, uses its tools and memory, and asks you before anything risky.</p>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button onClick={() => nav('/groups/new')}>
              <Users size={15} /> New group
            </Button>
            <Button variant="primary" onClick={() => nav(connected ? '/teammates/new' : '/settings')}>
              {connected ? <><Plus size={15} /> New teammate</> : <><AtSign size={15} /> Enable @Teammates</>}
            </Button>
          </div>
        </div>
        <div className="mt-7 grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-3 rounded-2xl border border-ink-700 bg-ink-850 p-4">
          {STEPS.map((st, i) => (
            <Fragment key={st.title}>
              {i > 0 && <ArrowRight size={16} className="text-ink-600" />}
              <Link to={st.to} className="flex items-center gap-3 rounded-xl bg-white p-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] hover:shadow-[0_2px_8px_rgba(0,0,0,0.06)]">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-500">{st.icon}</span>
                <span className="min-w-0">
                  <span className="block text-[14px] font-medium">
                    {i + 1}. {st.title}
                    {st.done && <CheckCircle2 size={14} className="ml-1.5 inline text-mint-400" />}
                  </span>
                  <span className="block truncate text-[12px] text-ink-400">{st.hint}</span>
                </span>
              </Link>
            </Fragment>
          ))}
        </div>
      </div>
      <div className="space-y-8 px-10 py-6">
        {setupHints.map((h) => (
          <Link key={h.text} to={h.to} className="block rounded-xl border border-amber-400/30 bg-amber-400/5 px-4 py-3 text-sm text-amber-400 hover:bg-amber-400/10">
            {h.text}
          </Link>
        ))}
        <div className="grid grid-cols-4 gap-4">
          <Stat label="Teammates" value={d?.teammates.length ?? 0} icon={<Bot size={18} />} tone="bg-brand-50 text-brand-500" />
          <Stat label="Working now" value={d?.runningTasks ?? 0} icon={<Loader2 size={18} />} tone="bg-brand-50 text-brand-500" />
          <Stat label="Need your approval" value={d?.pendingApprovals ?? 0} icon={<Inbox size={18} />} tone="bg-amber-400/10 text-amber-400" />
          <Stat label="Tasks today" value={d?.tasksToday ?? 0} icon={<CheckCircle2 size={18} />} tone="bg-mint-400/10 text-mint-400" />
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
              <Card className="divide-y divide-ink-700">
                {(d?.recentTasks ?? []).map((t) => {
                  const tm = byId.get(t.teammateId)
                  return (
                    <Link key={t.id} to={`/teammates/${t.teammateId}?c=${t.conversationId}`} className="flex items-center gap-3 px-4 py-3 hover:bg-ink-850">
                      {tm && <Avatar avatar={tm.avatar} color={tm.color} size={28} />}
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
                  <Link key={t.id} to={`/teammates/${t.id}`} className="flex items-center gap-3 rounded-xl border border-ink-700 bg-white p-3 hover:border-ink-600">
                    <Avatar avatar={t.avatar} color={t.color} size={34} />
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
