import { AtSign, ClipboardList, Gauge, Lightbulb, MoreHorizontal, PanelLeftClose, PanelLeftOpen, Plus, Search, Settings, Sparkles, UserCog, X } from 'lucide-react'
import { useId, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import type { Group, Teammate } from '@shared/types'
import { Avatar, cx } from './ui'
import { UpdatePill } from './UpdatePill'

/** Teamly's mark: you, a teammate and the finished file on a white glass tile. Keep in sync with build/logo.svg. */
export function Logo({ size = 22 }: { size?: number }) {
  const id = useId().replace(/:/g, '')
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden style={{ flexShrink: 0, filter: 'drop-shadow(0 1px 1.5px rgba(20,20,19,.14)) drop-shadow(0 3px 8px rgba(20,20,19,.06))' }}>
      <defs>
        <linearGradient id={`${id}t`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" /><stop offset="1" stopColor="#e9ebef" /></linearGradient>
        <linearGradient id={`${id}r`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
        <linearGradient id={`${id}y`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ff9e7d" /><stop offset="1" stopColor="#f4703f" /></linearGradient>
        <linearGradient id={`${id}m`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#5ee89f" /><stop offset="1" stopColor="#1fbf66" /></linearGradient>
        <linearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#beb4ff" /><stop offset="1" stopColor="#8b7cf6" /></linearGradient>
      </defs>
      <rect width="100" height="100" rx="22" fill={`url(#${id}t)`} />
      <rect x=".75" y=".75" width="98.5" height="98.5" rx="21.25" fill="none" stroke="#141413" strokeOpacity=".14" strokeWidth="1.5" />
      <rect x="2.25" y="2.25" width="95.5" height="95.5" rx="19.75" fill="none" stroke={`url(#${id}r)`} strokeWidth="1.5" />
      <g transform="translate(-2 2)">
        <circle cx="35" cy="59" r="19" fill={`url(#${id}y)`} fillOpacity=".94" />
        <rect x="44" y="22" width="22" height="46" rx="11" fill={`url(#${id}m)`} fillOpacity=".9" />
        <rect x="57" y="49" width="27" height="27" rx="7" transform="rotate(14 70.5 62.5)" fill={`url(#${id}f)`} fillOpacity=".9" />
      </g>
    </svg>
  )
}

/** One line under a teammate's name: the first sentence of their instructions, else their role. */
function summary(t: Teammate): string {
  if (t.kind === 'avatar' && !t.avatarSetup?.done) return 'Choose your information sources to configure your personal avatar.'
  if (t.kind === 'avatar') return 'Your personal avatar'
  const line = t.instructions
    .replace(/^#+\s*/gm, '')
    .split(/\n|(?<=\.)\s/)
    .map((l) => l.trim())
    .find((l) => l.length > 12)
  return line ?? t.role
}

const DOT: Record<string, string> = {
  idle: 'bg-mint-400',
  working: 'bg-brand-400 pulse-dot',
  waiting: 'bg-amber-400',
  paused: 'bg-ink-600'
}

/** A main navigation row: 32px tall, 16px icon, 13px label, grey fill when active. */
function Item({ to, icon, label, badge, collapsed, also }: { to: string; icon: React.ReactNode; label: string; badge?: number; collapsed: boolean; also?: string[] }) {
  const { pathname } = useLocation()
  const on = pathname === to || pathname.startsWith(`${to}/`) || (also ?? []).some((p) => pathname === p || pathname.startsWith(`${p}/`))
  return (
    <NavLink
      to={to}
      title={collapsed ? label : undefined}
      className={cx(
        'no-drag group/item relative flex h-9 items-center gap-3 rounded-[10px] px-3 text-[14px] transition-all duration-200',
        on
          ? 'bg-white font-medium text-[#141414] shadow-[0_1px_2px_rgba(16,24,40,0.06),0_0_0_1px_rgba(16,24,40,0.04)]'
          : 'text-[#55545a] hover:bg-white/70 hover:text-[#141414]',
        collapsed && 'justify-center px-0'
      )}
    >
      {on && !collapsed && <span className="absolute -left-2 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-full bg-brand-500" />}
      <span className={cx('flex w-4 justify-center transition-transform duration-300 group-hover/item:scale-110', on ? 'text-brand-300' : 'text-[#838280]')}>{icon}</span>
      {!collapsed && <span className="flex-1 truncate">{label}</span>}
      {!collapsed && badge ? <span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-mint-400 px-1 text-[10px] font-semibold text-white">{badge}</span> : null}
    </NavLink>
  )
}

const Heading = ({ children, collapsed }: { children: string; collapsed: boolean }) =>
  collapsed ? <div className="mx-2 my-3 border-t border-[#e6e6e6]" /> : <h2 className="px-2.5 pb-1.5 pt-5 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#9a9895]">{children}</h2>

/** Rows in the teammate / group list: avatar, bold name, one-line description, "More" on hover. */
function ListRow({ to, title, subtitle, avatar, onMore }: { to: string; title: string; subtitle: string; avatar: React.ReactNode; onMore: () => void }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) => cx('no-drag group flex items-center gap-2.5 rounded px-1.5 py-1.5 transition-colors', isActive ? 'bg-[#efefef]' : 'hover:bg-[#f1f1f1]')}
    >
      {avatar}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-semibold leading-5 text-[#141414]">{title}</span>
        <span className="block truncate text-[12px] leading-[18px] text-[#8e8c8b]">{subtitle}</span>
      </span>
      <button
        type="button"
        aria-label="More"
        onClick={(e) => {
          e.preventDefault()
          onMore()
        }}
        className="rounded p-0.5 text-[#838280] opacity-0 hover:bg-white hover:text-[#141414] group-hover:opacity-100"
      >
        <MoreHorizontal size={14} />
      </button>
    </NavLink>
  )
}

export function Sidebar({ teammates, groups, active, pending, userName }: { teammates: Teammate[]; groups: Group[]; active: number; pending: number; userName: string }) {
  const nav = useNavigate()
  const [collapsed, setCollapsed] = useState(false)
  const [tab, setTab] = useState<'teammates' | 'groups'>('teammates')
  const [searching, setSearching] = useState(false)
  const [q, setQ] = useState('')
  const byId = new Map(teammates.map((t) => [t.id, t]))
  const term = q.trim().toLowerCase()
  const shownTeammates = teammates.filter((t) => !term || `${t.name} ${t.role} ${t.instructions}`.toLowerCase().includes(term))
  const shownGroups = groups.filter((g) => !term || `${g.name} ${g.description ?? ''}`.toLowerCase().includes(term))

  return (
    <aside className={cx('drag flex shrink-0 flex-col bg-[#f9f9f9] transition-[width]', collapsed ? 'w-[60px]' : 'w-[240px]')}>
      <div className={cx('flex h-[60px] items-center gap-2.5 px-3.5', window.teamly.platform === 'darwin' && 'mt-6', collapsed && 'justify-center px-0')}>
        {!collapsed && (
          <>
            <Logo size={32} />
            <span className="flex-1 text-[17px] font-semibold tracking-tight text-[#141414]">Teamly</span>
          </>
        )}
        <button onClick={() => setCollapsed(!collapsed)} className="no-drag rounded p-0.5 text-[#838280] hover:bg-[#efefef] hover:text-[#141414]" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
          {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
        </button>
      </div>

      <nav className="space-y-1 px-3">
        <Heading collapsed={collapsed}>Work Management</Heading>
        <Item to="/tasks" icon={<ClipboardList size={16} />} label="Tasks" badge={pending || undefined} collapsed={collapsed} also={['/board', '/approvals']} />
        <Item to="/at-teammate" icon={<AtSign size={16} />} label="@Teammate" collapsed={collapsed} />
        <Item to="/autonomous" icon={<Lightbulb size={16} />} label="Autonomous Work" badge={active || undefined} collapsed={collapsed} />
        <Heading collapsed={collapsed}>Teammates &amp; Capabilities</Heading>
        <Item to="/teammates" icon={<UserCog size={16} />} label="Teammate Management" collapsed={collapsed} also={['/talent']} />
        <Item to="/resources" icon={<Sparkles size={16} />} label="Capabilities & Resources" collapsed={collapsed} />
      </nav>

      {!collapsed && (
        <div className="mt-3 px-3">
          <div className="no-drag grid grid-cols-2 border-b border-[#e6e6e6]">
            {(['teammates', 'groups'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={cx('-mb-px h-[34px] border-b-2 text-[12px] font-medium', tab === t ? 'border-[#141414] text-[#141414]' : 'border-transparent text-[#636261] hover:text-[#141414]')}
              >
                {t === 'teammates' ? `Teammate (${teammates.length})` : `Group (${groups.length})`}
              </button>
            ))}
          </div>
          <div className="no-drag mt-2 flex items-center gap-1">
            {searching ? (
              <div className="flex h-8 flex-1 items-center gap-1.5 rounded border border-[#e6e6e6] bg-white px-2">
                <Search size={14} className="text-[#838280]" />
                <input
                  autoFocus
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder={tab === 'teammates' ? 'Search teammate' : 'Search group'}
                  className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-[#a3a2a0]"
                />
                <button
                  aria-label="Close search"
                  onClick={() => {
                    setSearching(false)
                    setQ('')
                  }}
                  className="text-[#838280] hover:text-[#141414]"
                >
                  <X size={14} />
                </button>
              </div>
            ) : (
              <>
                <button
                  onClick={() => nav(tab === 'teammates' ? '/teammates/new' : '/groups/new')}
                  className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded border border-[#e6e6e6] bg-white text-[13px] text-[#838280] hover:text-[#141414]"
                >
                  <Plus size={16} /> {tab === 'teammates' ? 'New Teammate' : 'New Group'}
                </button>
                <button onClick={() => setSearching(true)} aria-label="Search" className="flex h-8 w-8 items-center justify-center rounded text-[#838280] hover:bg-[#efefef] hover:text-[#141414]">
                  <Search size={16} />
                </button>
              </>
            )}
          </div>
        </div>
      )}

      <div className="mt-2 flex-1 space-y-1 overflow-y-auto px-3 pb-3">
        {(collapsed || tab === 'teammates') &&
          shownTeammates.map((t) =>
            collapsed ? (
              <NavLink key={t.id} to={`/teammates/${t.id}`} title={t.name} className="no-drag flex justify-center py-1">
                <Avatar avatar={t.avatar} color={t.color} size={30} />
              </NavLink>
            ) : (
              <ListRow
                key={t.id}
                to={`/teammates/${t.id}`}
                title={t.name}
                subtitle={summary(t)}
                onMore={() => nav(`/teammates/${t.id}`)}
                avatar={
                  <span className="relative shrink-0">
                    <Avatar avatar={t.avatar} color={t.color} size={30} />
                    <span className={cx('absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#f9f9f9]', DOT[t.status])} />
                  </span>
                }
              />
            )
          )}
        {!collapsed &&
          tab === 'groups' &&
          shownGroups.map((g) => (
            <ListRow
              key={g.id}
              to={`/groups/${g.id}`}
              title={g.name}
              subtitle={g.description || `${g.memberIds.length} teammates`}
              onMore={() => nav(`/groups/${g.id}`)}
              avatar={
                <span className="flex w-[30px] shrink-0 -space-x-3">
                  {g.memberIds.slice(0, 2).map((id) => {
                    const m = byId.get(id)
                    return m ? (
                      <span key={id} className="rounded-full ring-2 ring-[#f9f9f9]">
                        <Avatar avatar={m.avatar} color={m.color} size={22} />
                      </span>
                    ) : null
                  })}
                </span>
              }
            />
          ))}
        {!collapsed && tab === 'teammates' && shownTeammates.length === 0 && <p className="px-1.5 py-2 text-[12px] text-[#8e8c8b]">{term ? 'No teammate matches.' : 'No teammates yet.'}</p>}
        {!collapsed && tab === 'groups' && shownGroups.length === 0 && <p className="px-1.5 py-2 text-[12px] text-[#8e8c8b]">{term ? 'No group matches.' : 'No groups yet. A group is a team chat with several teammates.'}</p>}
      </div>

      <UpdatePill collapsed={collapsed} />
      <div className={cx('flex items-center gap-2 px-3 py-3', collapsed && 'flex-col')}>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#e9e9e9] text-[13px] font-medium text-[#141414]">{userName.slice(0, 1).toUpperCase()}</span>
        {!collapsed && (
          <span className="min-w-0 flex-1">
            <strong className="block truncate text-[13px] font-medium text-[#141414]">{userName}</strong>
            <span className="block text-[12px] text-[#8e8c8b]">Free · Local</span>
          </span>
        )}
        <button onClick={() => nav('/activity')} aria-label="Usage" title="Usage" className="no-drag flex h-7 w-7 items-center justify-center rounded text-[#636261] hover:bg-[#efefef] hover:text-[#141414]">
          <Gauge size={16} />
        </button>
        <button onClick={() => nav('/settings')} aria-label="Settings" title="Settings" className="no-drag flex h-7 w-7 items-center justify-center rounded text-[#636261] hover:bg-[#efefef] hover:text-[#141414]">
          <Settings size={16} />
        </button>
      </div>
    </aside>
  )
}
