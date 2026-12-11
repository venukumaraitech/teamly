import { IdCard, MessageSquare, Monitor, Pause, Play, Plus, Store, Users } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Group, Task, Teammate } from '@shared/types'
import { Avatar, Button, cx } from '../components/ui'
import { STATUS_LABEL, api, timeAgo, useData } from '../lib'

const DOT: Record<string, string> = { idle: 'bg-mint-400', working: 'bg-brand-400 pulse-dot', waiting: 'bg-amber-400', paused: 'bg-ink-600' }

type Sort = 'default' | 'name' | 'recent' | 'busiest'

function Select<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: { id: T; label: string }[] }) {
  return (
    <label className="flex items-center gap-2 text-[12px] text-[#8e8c8b]">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value as T)} className="h-8 rounded-md border border-[#e6e6e6] bg-white px-2 text-[13px] text-[#141414]">
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  )
}

function TeammateCard({ t, tasks, index, onOpen, onChat }: { t: Teammate; tasks: Task[]; index: number; onOpen: () => void; onChat: () => void }) {
  const mine = tasks.filter((x) => x.teammateId === t.id)
  const last = mine[0]
  const blurb =
    t.kind === 'avatar'
      ? t.avatarSetup?.done
        ? 'Knows your work and writes in your style.'
        : 'Choose your information sources to configure your personal avatar.'
      : (t.instructions.split('\n').find((l) => l.trim().length > 12)?.replace(/^#+\s*/, '') ?? '')
  const online = t.status !== 'paused'
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => e.key === 'Enter' && onOpen()}
      style={{ ['--i' as string]: index }}
      className="card-lift group relative flex cursor-pointer flex-col items-center rounded-2xl border border-ink-700 bg-white px-5 pb-4 pt-12 text-center"
    >
      {/* Quick actions appear on hover, top left. */}
      <div className="absolute left-3 top-3 flex gap-1 opacity-0 transition-opacity duration-200 group-hover:opacity-100" onClick={(e) => e.stopPropagation()}>
        <button onClick={onChat} className="flex h-7 w-7 items-center justify-center rounded-lg text-ink-400 transition hover:bg-ink-850 hover:text-ink-100" title={`Chat with ${t.name}`}>
          <MessageSquare size={14} />
        </button>
        <button
          onClick={() => void api.setPaused(t.id, t.status !== 'paused')}
          className="flex h-7 w-7 items-center justify-center rounded-lg text-ink-400 transition hover:bg-ink-850 hover:text-ink-100"
          title={t.status === 'paused' ? 'Resume' : 'Pause'}
        >
          {t.status === 'paused' ? <Play size={14} /> : <Pause size={14} />}
        </button>
      </div>
      <div className="relative">
        <span className="block rounded-full transition-transform duration-500 ease-[var(--ease-spring)] group-hover:scale-[1.06]">
          <Avatar avatar={t.avatar} color={t.color} size={76} />
        </span>
      </div>
      <span className="absolute right-3.5 top-3.5 flex items-center gap-2 whitespace-nowrap text-[12px] text-[#636261]">
          <span className="flex items-center gap-1.5">
            <span className={cx('h-2 w-2 rounded-full', online ? (t.status === 'working' ? 'bg-brand-500 live-dot' : 'bg-[#4cc36f]') : 'bg-ink-600')} />
            {t.status === 'idle' ? 'Online' : STATUS_LABEL[t.status]}
          </span>
          <span className="flex items-center gap-1 rounded-md bg-[#ebf3ff] px-1.5 py-0.5 text-[12px] font-medium text-[#2f6fed]">
            <Monitor size={12} /> Local
          </span>
      </span>
      <div className="mt-4 flex w-full min-w-0 items-center justify-center gap-2.5">
        <span className="shrink-0 text-[19px] font-medium text-[#141414]">{t.name}</span>
        <span className="flex min-w-0 items-center gap-1.5 text-[14px] text-[#636261]">
          <IdCard size={15} className="shrink-0" />
          <span className="truncate">{t.kind === 'avatar' ? 'Personal Avatar' : t.role}</span>
        </span>
      </div>
      <p className="mt-2 line-clamp-2 min-h-[44px] text-[14px] leading-[22px] text-[#636261]">{blurb}</p>
      <div className="mt-4 grid w-full grid-cols-2 whitespace-nowrap border-t border-ink-700 pt-3 text-[13.5px]">
        <span className="text-[#636261]">
          Tasks <span className="ml-1.5 tabular-nums text-[#141414]">{mine.length}</span>
        </span>
        <span className="border-l border-ink-700 text-[#636261]">
          Last Run <span className="ml-1.5 text-[#141414]">{last ? timeAgo(last.updatedAt) : 'Never'}</span>
        </span>
      </div>
    </div>
  )
}

/** The first card: a little stack of ID cards that fans out on hover. */
function NewTeammateCard({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="group relative flex min-h-[290px] flex-col items-center justify-center overflow-hidden rounded-2xl border border-dashed border-ink-600 bg-[radial-gradient(120%_80%_at_50%_0%,#f6fbf7_0%,#ffffff_60%)] transition-[border-color,box-shadow] duration-300 hover:border-brand-500 hover:shadow-[var(--shadow-lift)]"
    >
      <svg className="pointer-events-none absolute inset-0 h-full w-full text-ink-700" viewBox="0 0 400 300" preserveAspectRatio="none" aria-hidden>
        <path d="M-20 240 C 120 120, 260 330, 420 150" fill="none" stroke="currentColor" strokeWidth="26" opacity="0.35" />
      </svg>
      <span className="relative mb-6 h-[130px] w-[120px]">
        {[-10, -5, 0].map((r, i) => (
          <span
            key={r}
            className="absolute inset-0 rounded-xl border border-ink-700 bg-white shadow-[var(--shadow-card)] transition-transform duration-500 ease-[var(--ease-spring)]"
            style={{ transform: `rotate(${r}deg) translateX(${(i - 2) * 4}px)` }}
          />
        ))}
        <span className="absolute inset-0 flex flex-col items-center rounded-xl border border-ink-700 bg-white p-2 shadow-[var(--shadow-card)] transition-transform duration-500 ease-[var(--ease-spring)] group-hover:-translate-y-2 group-hover:rotate-3">
          <span className="flex h-[78px] w-full items-end justify-center overflow-hidden rounded-lg bg-[#c4ecd0]">
            <Avatar avatar="face:New" color="#45c26a" size={64} />
          </span>
          <span className="mt-1.5 text-[8px] font-medium text-[#141414]">Your next teammate</span>
          <span className="text-[7px] text-ink-400">ID: new</span>
        </span>
      </span>
      <span className="relative flex items-center gap-2 text-[18px] text-[#141414] transition-colors group-hover:text-brand-300">
        <Plus size={20} className="transition-transform duration-300 group-hover:rotate-90" /> New Teammate
      </span>
    </button>
  )
}

function GroupCard({ g, byId, onOpen }: { g: Group; byId: Map<string, Teammate>; onOpen: () => void }) {
  return (
    <button onClick={onOpen} className="card-lift flex flex-col rounded-2xl border border-ink-700 bg-white p-5 text-left">
      <span className="flex -space-x-2.5">
        {g.memberIds.slice(0, 5).map((id) => {
          const m = byId.get(id)
          return m ? (
            <span key={id} className="rounded-full ring-2 ring-white">
              <Avatar avatar={m.avatar} color={m.color} size={34} />
            </span>
          ) : null
        })}
      </span>
      <span className="mt-3 text-[15px] font-semibold text-[#141414]">{g.name}</span>
      <span className="mt-1 line-clamp-2 text-[12px] text-[#8e8c8b]">{g.description || 'A team chat where the leader splits work across members.'}</span>
      <span className="mt-3 text-[12px] text-[#636261]">
        {g.memberIds.length} teammates · led by {byId.get(g.leaderId)?.name ?? 'nobody'}
      </span>
    </button>
  )
}

/** Teammate Management: every teammate and group as cards, with filters like QoderWake's. */
export function TeammatesPage() {
  const nav = useNavigate()
  const list = useData(() => api.listTeammates(), [], (e) => e.type === 'teammate')
  const groups = useData(() => api.listGroups(), [], (e) => e.type === 'group' || e.type === 'teammate')
  const tasks = useData(() => api.listTasks(), [], (e) => e.type === 'task')
  const [tab, setTab] = useState<'teammates' | 'groups'>('teammates')
  const [status, setStatus] = useState<'all' | 'online' | 'working' | 'paused'>('all')
  const [role, setRole] = useState('all')
  const [sort, setSort] = useState<Sort>('default')
  const byId = useMemo(() => new Map((list.data ?? []).map((t) => [t.id, t])), [list.data])
  const roles = [...new Set((list.data ?? []).map((t) => (t.kind === 'avatar' ? 'Personal Avatar' : t.role)))].sort()
  const all = tasks.data ?? []
  const count = (id: string): number => all.filter((x) => x.teammateId === id).length
  const lastAt = (id: string): number => new Date(all.find((x) => x.teammateId === id)?.updatedAt ?? 0).getTime()

  const shown = (list.data ?? [])
    .filter((t) => status === 'all' || (status === 'online' ? t.status !== 'paused' : status === 'working' ? t.status === 'working' || t.status === 'waiting' : t.status === 'paused'))
    .filter((t) => role === 'all' || (t.kind === 'avatar' ? 'Personal Avatar' : t.role) === role)
    .sort((a, b) =>
      sort === 'name' ? a.name.localeCompare(b.name) : sort === 'recent' ? lastAt(b.id) - lastAt(a.id) : sort === 'busiest' ? count(b.id) - count(a.id) : (a.kind === 'avatar' ? -1 : 0) - (b.kind === 'avatar' ? -1 : 0)
    )

  return (
    <div className="min-h-full bg-white px-10 pb-12 pt-9">
      <div className="drag flex items-start justify-between gap-6">
        <div className="no-drag">
          <h1 className="text-[24px] font-semibold tracking-tight text-[#141414]">Teammate Management</h1>
          <p className="mt-1 text-[13px] text-[#636261]">Select a teammate to start a task, or create a new one to get to work.</p>
        </div>
        <div className="no-drag flex gap-2">
          <Button onClick={() => nav('/talent')}>
            <Store size={15} /> Talent Market
          </Button>
          <Button onClick={() => nav('/groups/new')}>
            <Users size={15} /> New Group
          </Button>
          <Button variant="primary" onClick={() => nav('/teammates/new')}>
            <Plus size={15} /> New Teammate
          </Button>
        </div>
      </div>

      <div className="mt-6 flex items-center gap-5 border-b border-[#ececec]">
        {(['teammates', 'groups'] as const).map((k) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={cx('-mb-px border-b-2 pb-2.5 text-[14px]', tab === k ? 'border-[#141414] font-medium text-[#141414]' : 'border-transparent text-[#8e8c8b] hover:text-[#141414]')}
          >
            {k === 'teammates' ? 'Teammate' : 'Group'}
          </button>
        ))}
      </div>

      {tab === 'teammates' ? (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <Select
              label="Runtime status"
              value={status}
              onChange={setStatus}
              options={[
                { id: 'all', label: 'All' },
                { id: 'online', label: 'Online' },
                { id: 'working', label: 'Working' },
                { id: 'paused', label: 'Paused' }
              ]}
            />
            <Select label="Role" value={role} onChange={setRole} options={[{ id: 'all', label: 'All roles' }, ...roles.map((r) => ({ id: r, label: r }))]} />
            <Select
              label="Sort by"
              value={sort}
              onChange={setSort}
              options={[
                { id: 'default', label: 'Default' },
                { id: 'name', label: 'Name' },
                { id: 'recent', label: 'Last run' },
                { id: 'busiest', label: 'Most tasks' }
              ]}
            />
            <span className="ml-auto text-[12px] text-[#8e8c8b]">{shown.length} Teammates</span>
          </div>
          <div className="stagger mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            <NewTeammateCard onClick={() => nav('/teammates/new')} />
            {shown.map((t, i) => (
              <TeammateCard key={t.id} t={t} tasks={all} index={i + 1} onOpen={() => nav(`/teammates/${t.id}`)} onChat={() => nav(`/teammates/${t.id}?tab=chat`)} />
            ))}
          </div>
        </>
      ) : (
        <div className="stagger mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          <button
            onClick={() => nav('/groups/new')}
            className="flex min-h-[170px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[#e0e0e0] text-[13px] text-[#8e8c8b] hover:border-[#cfcfcf] hover:text-[#141414]"
          >
            <Plus size={20} /> New Group
          </button>
          {(groups.data ?? []).map((g) => (
            <GroupCard key={g.id} g={g} byId={byId} onOpen={() => nav(`/groups/${g.id}`)} />
          ))}
        </div>
      )}
    </div>
  )
}
