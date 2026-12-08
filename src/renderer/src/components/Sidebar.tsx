import { AtSign, BookOpen, ChevronRight, Clock, History, Inbox, KanbanSquare, PanelLeftClose, PanelLeftOpen, Settings, Sparkles, Store } from 'lucide-react'
import { useState } from 'react'
import { Link, NavLink } from 'react-router-dom'
import type { Group, Teammate } from '@shared/types'
import { Avatar, cx } from './ui'

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <defs>
        <linearGradient id="tg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8B6CFF" />
          <stop offset="1" stopColor="#5432E6" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="28" height="28" rx="9" fill="url(#tg)" />
      <circle cx="20.5" cy="12.5" r="3.4" fill="#fff" opacity=".7" />
      <path d="M14.6 24.5a5.9 5.9 0 0 1 11.8 0z" fill="#fff" opacity=".7" />
      <circle cx="12" cy="12.5" r="3.6" fill="#fff" />
      <path d="M5.6 24.5a6.4 6.4 0 0 1 12.8 0z" fill="#fff" />
    </svg>
  )
}

const DOT: Record<string, string> = {
  idle: 'bg-mint-400',
  working: 'bg-brand-400 pulse-dot',
  waiting: 'bg-amber-400',
  paused: 'bg-ink-600'
}

function Item({ to, icon, label, badge, collapsed }: { to: string; icon: React.ReactNode; label: string; badge?: number; collapsed: boolean }) {
  return (
    <NavLink
      to={to}
      end={to === '/'}
      title={collapsed ? label : undefined}
      className={({ isActive }) =>
        cx(
          'no-drag flex items-center gap-3 rounded-lg px-3 py-2 text-[15px] transition-colors',
          isActive ? 'bg-white font-medium text-ink-100 shadow-[0_1px_2px_rgba(0,0,0,0.06)]' : 'text-ink-300 hover:bg-white/70 hover:text-ink-100',
          collapsed && 'justify-center px-0'
        )
      }
    >
      <span className="text-ink-300">{icon}</span>
      {!collapsed && <span className="flex-1">{label}</span>}
      {!collapsed && badge ? <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-mint-400 px-1.5 text-[11px] font-semibold text-white">{badge}</span> : null}
    </NavLink>
  )
}

const Label = ({ children, collapsed }: { children: string; collapsed: boolean }) =>
  collapsed ? <div className="mx-3 my-3 border-t border-ink-700" /> : <p className="px-3 pb-1.5 pt-5 font-mono text-[12px] tracking-wide text-ink-400">{children}</p>

export function Sidebar({ teammates, groups, active, pending }: { teammates: Teammate[]; groups: Group[]; active: number; pending: number }) {
  const [collapsed, setCollapsed] = useState(false)
  const [tab, setTab] = useState<'teammates' | 'groups'>('teammates')
  const byId = new Map(teammates.map((t) => [t.id, t]))

  return (
    <aside className={cx('drag flex shrink-0 flex-col border-r border-ink-700 bg-side transition-[width]', collapsed ? 'w-[68px]' : 'w-[280px]')}>
      <div className={cx('flex items-center gap-2.5 px-4 pb-2', window.teamly.platform === 'darwin' ? 'pt-11' : 'pt-5', collapsed && 'flex-col')}>
        <Logo />
        {!collapsed && <span className="flex-1 text-[17px] font-semibold tracking-tight">Teamly</span>}
        <button onClick={() => setCollapsed(!collapsed)} className="no-drag rounded-md p-1 text-ink-400 hover:bg-white hover:text-ink-100" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
          {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
        </button>
      </div>
      <nav className="space-y-0.5 px-3">
        <Label collapsed={collapsed}>Work</Label>
        <Item to="/board" icon={<KanbanSquare size={18} />} label="Task Board" badge={active} collapsed={collapsed} />
        <Item to="/" icon={<AtSign size={18} />} label="Teammates" collapsed={collapsed} />
        <Item to="/autonomous" icon={<Clock size={18} />} label="Autonomous Work" collapsed={collapsed} />
        <Item to="/approvals" icon={<Inbox size={18} />} label="Approvals" badge={pending} collapsed={collapsed} />
        <Label collapsed={collapsed}>Resources</Label>
        <Item to="/talent" icon={<Store size={18} />} label="Talent Market" collapsed={collapsed} />
        <Item to="/skills" icon={<Sparkles size={18} />} label="Skills" collapsed={collapsed} />
        <Item to="/knowledge" icon={<BookOpen size={18} />} label="Knowledge" collapsed={collapsed} />
        <Item to="/activity" icon={<History size={18} />} label="Activity" collapsed={collapsed} />
      </nav>

      {!collapsed && (
        <>
          <div className="no-drag mx-3 mt-5 flex border-b border-ink-700">
            {(['teammates', 'groups'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={cx('-mb-px flex-1 border-b-2 py-2 text-sm', tab === t ? 'border-ink-100 font-medium text-ink-100' : 'border-transparent text-ink-400 hover:text-ink-100')}
              >
                {t === 'teammates' ? `Teammates (${teammates.length})` : `Groups (${groups.length})`}
              </button>
            ))}
          </div>
          <Link
            to={tab === 'teammates' ? '/teammates' : '/groups/new'}
            className="no-drag mx-3 mt-2 flex items-center justify-between rounded-lg px-3 py-2 text-[15px] text-ink-300 hover:bg-white hover:text-ink-100"
          >
            {tab === 'teammates' ? 'Manage all teammates' : 'Create a group'}
            <ChevronRight size={16} />
          </Link>
        </>
      )}

      <div className={cx('flex-1 space-y-0.5 overflow-y-auto px-3 pb-3', collapsed && 'mt-2')}>
        {(collapsed || tab === 'teammates') &&
          teammates.map((t) => (
            <NavLink
              key={t.id}
              to={`/teammates/${t.id}`}
              title={collapsed ? t.name : undefined}
              className={({ isActive }) =>
                cx('no-drag flex items-center gap-3 rounded-lg px-2 py-2 transition-colors', isActive ? 'bg-white shadow-[0_1px_2px_rgba(0,0,0,0.06)]' : 'hover:bg-white/70', collapsed && 'justify-center')
              }
            >
              <span className="relative">
                <Avatar avatar={t.avatar} color={t.color} size={38} />
                <span className={cx('absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-side', DOT[t.status])} />
              </span>
              {!collapsed && (
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-medium text-ink-100">{t.name}</span>
                  <span className="block truncate text-[13px] text-ink-400">{t.role}</span>
                </span>
              )}
            </NavLink>
          ))}
        {!collapsed &&
          tab === 'groups' &&
          groups.map((g) => (
            <NavLink
              key={g.id}
              to={`/groups/${g.id}`}
              className={({ isActive }) => cx('no-drag flex items-center gap-3 rounded-lg px-2 py-2', isActive ? 'bg-white shadow-[0_1px_2px_rgba(0,0,0,0.06)]' : 'hover:bg-white/70')}
            >
              <span className="flex -space-x-3">
                {g.memberIds.slice(0, 3).map((id) => {
                  const m = byId.get(id)
                  return m ? (
                    <span key={id} className="rounded-full ring-2 ring-side">
                      <Avatar avatar={m.avatar} color={m.color} size={28} />
                    </span>
                  ) : null
                })}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-medium text-ink-100">{g.name}</span>
                <span className="block truncate text-[13px] text-ink-400">{g.memberIds.length} teammates</span>
              </span>
            </NavLink>
          ))}
        {!collapsed && tab === 'teammates' && teammates.length === 0 && <p className="px-2 py-2 text-xs text-ink-400">No teammates yet. Hire one from the Talent Market.</p>}
        {!collapsed && tab === 'groups' && groups.length === 0 && <p className="px-2 py-2 text-xs text-ink-400">No groups yet.</p>}
      </div>
      <div className="border-t border-ink-700 p-3">
        <Item to="/settings" icon={<Settings size={18} />} label="Settings" collapsed={collapsed} />
      </div>
    </aside>
  )
}
