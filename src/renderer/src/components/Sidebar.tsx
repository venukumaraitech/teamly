import { Activity, BookOpen, Home, Inbox, Plus, Settings, Sparkles } from 'lucide-react'
import { NavLink, useNavigate } from 'react-router-dom'
import type { Teammate } from '@shared/types'
import { Avatar, cx } from './ui'

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <defs>
        <linearGradient id="tg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#9A82FF" />
          <stop offset="1" stopColor="#5B3FE0" />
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
  paused: 'bg-ink-400'
}

function Item({ to, icon, label, badge }: { to: string; icon: React.ReactNode; label: string; badge?: number }) {
  return (
    <NavLink
      to={to}
      end={to === '/'}
      className={({ isActive }) =>
        cx(
          'no-drag flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm transition-colors',
          isActive ? 'bg-ink-800 text-ink-100' : 'text-ink-300 hover:bg-ink-850 hover:text-ink-100'
        )
      }
    >
      <span className="text-ink-400">{icon}</span>
      <span className="flex-1">{label}</span>
      {badge ? <span className="rounded-full bg-amber-400 px-1.5 text-[11px] font-semibold text-ink-950">{badge}</span> : null}
    </NavLink>
  )
}

export function Sidebar({ teammates, pending }: { teammates: Teammate[]; pending: number }) {
  const nav = useNavigate()
  return (
    <aside className="drag flex w-60 shrink-0 flex-col border-r border-ink-700/60 bg-ink-900/70">
      <div className={cx('flex items-center gap-2.5 px-4 pb-4', window.teamly.platform === 'darwin' ? 'pt-11' : 'pt-5')}>
        <Logo />
        <span className="text-[15px] font-semibold tracking-tight">Teamly</span>
      </div>
      <nav className="space-y-0.5 px-2">
        <Item to="/" icon={<Home size={16} />} label="Home" />
        <Item to="/approvals" icon={<Inbox size={16} />} label="Approvals" badge={pending} />
        <Item to="/knowledge" icon={<BookOpen size={16} />} label="Knowledge" />
        <Item to="/skills" icon={<Sparkles size={16} />} label="Skills" />
        <Item to="/activity" icon={<Activity size={16} />} label="Activity" />
      </nav>
      <div className="mt-6 flex items-center justify-between px-4 pb-1.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-400">Teammates</span>
        <button onClick={() => nav('/teammates/new')} className="no-drag rounded p-0.5 text-ink-400 hover:bg-ink-800 hover:text-ink-100" aria-label="Add teammate">
          <Plus size={14} />
        </button>
      </div>
      <div className="flex-1 space-y-0.5 overflow-y-auto px-2">
        {teammates.map((t) => (
          <NavLink
            key={t.id}
            to={`/teammates/${t.id}`}
            className={({ isActive }) =>
              cx('no-drag flex items-center gap-2.5 rounded-lg px-2 py-1.5 transition-colors', isActive ? 'bg-ink-800' : 'hover:bg-ink-850')
            }
          >
            <span className="relative">
              <Avatar emoji={t.avatar} color={t.color} size={26} />
              <span className={cx('absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-ink-900', DOT[t.status])} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm text-ink-100">{t.name}</span>
              <span className="block truncate text-[11px] text-ink-400">{t.role}</span>
            </span>
          </NavLink>
        ))}
        {teammates.length === 0 && <p className="px-2 py-2 text-xs text-ink-400">No teammates yet.</p>}
      </div>
      <div className="border-t border-ink-700/60 p-2">
        <Item to="/settings" icon={<Settings size={16} />} label="Settings" />
      </div>
    </aside>
  )
}
