import { ArrowUp, CheckCircle2, ChevronDown, Loader2, XCircle } from 'lucide-react'
import { Glyph, ShapesEmpty, type ShapeKind } from '../components/Shapes'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Task, Teammate } from '@shared/types'
import { ApprovalCard } from '../components/ApprovalCard'
import { Avatar, cx } from '../components/ui'
import { api, timeAgo, useData } from '../lib'

const PERIODS = [
  { id: 7, label: 'One week' },
  { id: 30, label: 'One month' },
  { id: 90, label: 'Three months' },
  { id: 0, label: 'All time' }
] as const

const SEEN_KEY = 'teamly.seenTasks'
const seen = (): Set<string> => new Set(JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]') as string[])
const markSeen = (id: string): void => localStorage.setItem(SEEN_KEY, JSON.stringify([...seen(), id].slice(-500)))

/** A column on the Tasks page: title, count, then its items or an empty line. */
function Column({ title, shape, count, children, empty, emptyText, tabs }: { title: string; shape: ShapeKind; count?: number; children: React.ReactNode; empty: string; emptyText?: string; tabs?: React.ReactNode }) {
  const has = Array.isArray(children) ? children.length > 0 : !!children
  return (
    <section className="flex min-h-[260px] flex-col rounded-lg border border-[#ececec] bg-white">
      <header className="flex h-11 items-center justify-between border-b border-[#f0f0f0] px-4">
        <h3 className="flex items-center gap-2 text-[13px] font-medium text-[#141414]">
          <Glyph s={shape} size={10} />
          {title} {count !== undefined && <span className="text-[#8e8c8b]">{count}</span>}
        </h3>
        {tabs}
      </header>
      <div className="flex-1 space-y-2 overflow-y-auto p-3">{has ? children : <ShapesEmpty focus={shape} title={empty} text={emptyText} />}</div>
    </section>
  )
}

function TaskRow({ task, teammate, onOpen, unread }: { task: Task; teammate?: Teammate; onOpen: () => void; unread?: boolean }) {
  return (
    <button onClick={onOpen} className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left hover:bg-[#f6f6f6]">
      {teammate ? <Avatar avatar={teammate.avatar} color={teammate.color} size={28} /> : <span className="h-7 w-7 rounded-full bg-[#eee]" />}
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          {unread && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-mint-400" />}
          <span className="truncate text-[13px] text-[#141414]">{task.title || 'Untitled task'}</span>
        </span>
        <span className="block truncate text-[12px] text-[#8e8c8b]">
          {teammate?.name ?? 'Teammate'} · {timeAgo(task.updatedAt)}
        </span>
      </span>
      {task.status === 'running' || task.status === 'queued' ? (
        <Loader2 size={14} className="animate-spin text-brand-400" />
      ) : task.status === 'done' ? (
        <CheckCircle2 size={14} className="text-mint-400" />
      ) : task.status === 'failed' ? (
        <XCircle size={14} className="text-rose-400" />
      ) : null}
    </button>
  )
}

export function TasksPage() {
  const nav = useNavigate()
  const teammates = useData(() => api.listTeammates(), [], (e) => e.type === 'teammate')
  const groups = useData(() => api.listGroups(), [], (e) => e.type === 'group')
  const tasks = useData(() => api.listTasks(), [], (e) => e.type === 'task')
  const approvals = useData(() => api.listApprovals('pending'), [], (e) => e.type === 'approval')
  const settings = useData(() => api.settings(), [])
  const [period, setPeriod] = useState<number>(30)
  const [deliveredTab, setDeliveredTab] = useState<'unread' | 'all'>('unread')
  const [target, setTarget] = useState<string>('')
  const [text, setText] = useState('')
  const [picking, setPicking] = useState(false)
  const [, bump] = useState(0)

  const byId = useMemo(() => new Map((teammates.data ?? []).map((t) => [t.id, t])), [teammates.data])
  const since = period ? Date.now() - period * 86_400_000 : 0
  const inPeriod = (tasks.data ?? []).filter((t) => new Date(t.updatedAt).getTime() >= since)
  const running = inPeriod.filter((t) => t.status === 'running' || t.status === 'queued')
  const waiting = approvals.data ?? []
  const delivered = inPeriod.filter((t) => t.status === 'done' || t.status === 'failed')
  const seenSet = seen()
  const unread = delivered.filter((t) => !seenSet.has(t.id))
  const shownDelivered = deliveredTab === 'unread' ? unread : delivered

  const options = [
    ...(teammates.data ?? []).map((t) => ({ id: `t:${t.id}`, label: t.name, sub: t.role, avatar: <Avatar avatar={t.avatar} color={t.color} size={20} /> })),
    ...(groups.data ?? []).map((g) => ({ id: `g:${g.id}`, label: g.name, sub: `${g.memberIds.length} teammates`, avatar: <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#eee] text-[10px]">#</span> }))
  ]
  const chosen = options.find((o) => o.id === target)

  const open = (t: Task): void => {
    markSeen(t.id)
    bump((n) => n + 1)
    nav(t.groupId ? `/groups/${t.groupId}` : `/teammates/${t.teammateId}?c=${t.conversationId}`)
  }

  const send = async (): Promise<void> => {
    const body = text.trim()
    if (!body || !chosen) return
    if (target.startsWith('t:')) {
      const id = target.slice(2)
      const conv = await api.sendMessage(id, null, body)
      nav(`/teammates/${id}?c=${conv}`)
    } else {
      nav(`/groups/${target.slice(2)}`, { state: { draft: body } })
    }
    setText('')
  }

  return (
    <div className="min-h-full bg-white px-10 pb-12 pt-10">
      {settings.data && !settings.data.hasNimKey && (
        <button onClick={() => nav('/settings')} className="mb-6 w-full rounded-lg border border-amber-400/30 bg-amber-400/5 px-4 py-2.5 text-left text-[13px] text-amber-400">
          Add your NVIDIA NIM key in Settings so teammates can think. →
        </button>
      )}

      <div className="mx-auto max-w-[760px] text-center">
        <h1 className="flex items-center justify-center gap-3 text-[28px] font-semibold tracking-tight text-[#141414]">
          <span className="inline-flex items-end gap-1" aria-hidden>
            <Glyph s="you" size={18} />
            <Glyph s="mate" size={18} />
            <Glyph s="file" size={18} />
          </span>
          Hand it off. <span className="text-brand-500">Get the file back.</span>
        </h1>
        <div className="mt-6 rounded-xl border border-[#e6e6e6] bg-white p-3 text-left shadow-[0_2px_12px_rgba(0,0,0,0.04)]">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                void send()
              }
            }}
            rows={3}
            placeholder={chosen ? `Message ${chosen.label}…` : 'Choose a teammate, then say what you need, like "Turn this sheet into a board deck".'}
            className="w-full resize-none bg-transparent px-1 text-[14px] outline-none placeholder:text-[#a3a2a0]"
          />
          <div className="mt-1 flex items-center justify-between">
            <div className="relative">
              <button onClick={() => setPicking(!picking)} className="flex h-8 items-center gap-2 rounded-md border border-[#e6e6e6] px-2.5 text-[13px] text-[#636261] hover:text-[#141414]">
                {chosen ? (
                  <>
                    {chosen.avatar} {chosen.label}
                  </>
                ) : (
                  'Choose a Teammate'
                )}
                <ChevronDown size={14} />
              </button>
              {picking && (
                <div className="absolute left-0 top-9 z-20 max-h-72 w-64 overflow-y-auto rounded-lg border border-[#e6e6e6] bg-white p-1 shadow-lg">
                  {options.length === 0 && <p className="px-2 py-2 text-[12px] text-[#8e8c8b]">No teammates yet.</p>}
                  {options.map((o) => (
                    <button
                      key={o.id}
                      onClick={() => {
                        setTarget(o.id)
                        setPicking(false)
                      }}
                      className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-[#f4f4f4]"
                    >
                      {o.avatar}
                      <span className="min-w-0">
                        <span className="block truncate text-[13px]">{o.label}</span>
                        <span className="block truncate text-[11px] text-[#8e8c8b]">{o.sub}</span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button
              onClick={() => void send()}
              disabled={!text.trim() || !chosen}
              aria-label="Send"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-500 text-white shadow-[0_4px_12px_-4px_rgba(22,163,74,0.55)] disabled:bg-[#d9d9d9] disabled:shadow-none"
            >
              <ArrowUp size={16} />
            </button>
          </div>
        </div>
        <p className="mt-2 text-[12px] text-[#8e8c8b]">Your teammate does the whole job and hands back the finished file. Risky steps wait for you.</p>
      </div>

      <div className="mx-auto mt-12 max-w-[1200px]">
        <div className="mb-3 flex items-end justify-between">
          <div>
            <h2 className="text-[16px] font-semibold text-[#141414]">Current tasks</h2>
            <p className="mt-0.5 text-[12px] text-[#8e8c8b]">
              {waiting.length} need your input · {running.length} running
            </p>
          </div>
          <label className="flex items-center gap-2 text-[12px] text-[#8e8c8b]">
            Data period
            <select value={period} onChange={(e) => setPeriod(Number(e.target.value))} className="h-8 rounded-md border border-[#e6e6e6] bg-white px-2 text-[13px] text-[#141414]">
              {PERIODS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="grid grid-cols-3 gap-4">
          <Column title="Needs your action" shape="you" count={waiting.length} empty="Nothing needs you" emptyText="Risky steps wait here for your Approve.">
            {waiting.map((a) => (
              <ApprovalCard key={a.id} approval={a} teammate={byId.get(a.teammateId)} />
            ))}
          </Column>
          <Column title="Running" shape="mate" count={running.length} empty="No one is working right now" emptyText="Hand off a task and it shows up here.">
            {running.map((t) => (
              <TaskRow key={t.id} task={t} teammate={byId.get(t.teammateId)} onOpen={() => open(t)} />
            ))}
          </Column>
          <Column
            title="Recently delivered"
            shape="file"
            emptyText="Finished work and files land here."
            empty={deliveredTab === 'unread' ? 'Nothing new delivered' : 'Nothing delivered yet'}
            tabs={
              <div className="flex gap-3 text-[12px]">
                {(['unread', 'all'] as const).map((k) => (
                  <button key={k} onClick={() => setDeliveredTab(k)} className={cx(deliveredTab === k ? 'font-medium text-[#141414]' : 'text-[#8e8c8b] hover:text-[#141414]')}>
                    {k === 'unread' ? `Unread tasks${unread.length ? ` ${unread.length}` : ''}` : 'All tasks'}
                  </button>
                ))}
              </div>
            }
          >
            {shownDelivered.slice(0, 30).map((t) => (
              <TaskRow key={t.id} task={t} teammate={byId.get(t.teammateId)} onOpen={() => open(t)} unread={!seenSet.has(t.id)} />
            ))}
          </Column>
        </div>
        <div className="mt-4 flex gap-4 text-[12px] text-[#8e8c8b]">
          <button onClick={() => nav('/board')} className="hover:text-[#141414]">
            Open the task board →
          </button>
          <button onClick={() => nav('/approvals')} className="hover:text-[#141414]">
            All approvals →
          </button>
        </div>
      </div>
    </div>
  )
}
