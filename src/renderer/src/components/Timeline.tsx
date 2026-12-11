import { AlertTriangle, Brain, CheckCircle2, Clock, GitBranch, Inbox, ListTodo, Pause, Play, Sparkles, UserPlus, Users, XCircle } from 'lucide-react'
import type { ActivityEntry } from '@shared/types'
import { timeAgo } from '../lib'
import { cx } from './ui'

const KIND: Record<string, { label: string; icon: React.ReactNode; tone: string }> = {
  'task.started': { label: 'Task started', icon: <ListTodo size={16} />, tone: 'bg-brand-50 text-brand-300' },
  'task.finished': { label: 'Task done', icon: <CheckCircle2 size={16} />, tone: 'bg-mint-400/10 text-mint-400' },
  'task.failed': { label: 'Task failed', icon: <XCircle size={16} />, tone: 'bg-rose-400/10 text-rose-400' },
  'memory.learned': { label: 'Memory added', icon: <Brain size={16} />, tone: 'bg-mint-400/10 text-mint-400' },
  'memory.edited': { label: 'Memory edited', icon: <Brain size={16} />, tone: 'bg-mint-400/10 text-mint-400' },
  'trigger.fired': { label: 'Automation run', icon: <Clock size={16} />, tone: 'bg-brand-50 text-brand-300' },
  'approval.requested': { label: 'Approval requested', icon: <Inbox size={16} />, tone: 'bg-amber-400/10 text-amber-400' },
  'approval.approved': { label: 'Approved', icon: <CheckCircle2 size={16} />, tone: 'bg-mint-400/10 text-mint-400' },
  'group.handoff': { label: 'Hand-off', icon: <GitBranch size={16} />, tone: 'bg-sky-50 text-sky-700' },
  'approval.rejected': { label: 'Rejected', icon: <XCircle size={16} />, tone: 'bg-rose-400/10 text-rose-400' },
  'memory.error': { label: 'Memory issue', icon: <AlertTriangle size={16} />, tone: 'bg-amber-400/10 text-amber-400' },
  'tool.error': { label: 'Tool error', icon: <AlertTriangle size={16} />, tone: 'bg-rose-400/10 text-rose-400' },
  'slack.error': { label: 'Slack issue', icon: <AlertTriangle size={16} />, tone: 'bg-rose-400/10 text-rose-400' },
  'group.created': { label: 'Group created', icon: <Users size={16} />, tone: 'bg-sky-50 text-sky-700' },
  'teammate.created': { label: 'Teammate hired', icon: <UserPlus size={16} />, tone: 'bg-brand-50 text-brand-300' },
  'teammate.paused': { label: 'Paused', icon: <Pause size={16} />, tone: 'bg-ink-800 text-ink-300' },
  'teammate.resumed': { label: 'Resumed', icon: <Play size={16} />, tone: 'bg-mint-400/10 text-mint-400' },
  'skill.learned': { label: 'New skill learned', icon: <Sparkles size={16} />, tone: 'bg-mint-400/10 text-mint-400' },
  'skill.installed': { label: 'Skill added', icon: <Sparkles size={16} />, tone: 'bg-brand-50 text-brand-300' },
  'skill.used': { label: 'Skill used', icon: <Sparkles size={16} />, tone: 'bg-brand-50 text-brand-300' },
  'skill.error': { label: 'Skill issue', icon: <AlertTriangle size={16} />, tone: 'bg-amber-400/10 text-amber-400' },
  'connector.connected': { label: 'Connector ready', icon: <CheckCircle2 size={16} />, tone: 'bg-mint-400/10 text-mint-400' },
  'connector.error': { label: 'Connector issue', icon: <AlertTriangle size={16} />, tone: 'bg-rose-400/10 text-rose-400' },
  tool: { label: 'Tool used', icon: <Sparkles size={16} />, tone: 'bg-amber-400/10 text-amber-400' }
}

/** Horizontal activity timeline: events alternate above and below a dashed line. */
export function Timeline({ entries }: { entries: ActivityEntry[] }) {
  const items = entries.slice(0, 12).reverse()
  if (items.length === 0) return <p className="text-sm text-ink-400">Nothing yet. Activity shows up here as work happens.</p>
  return (
    <div className="overflow-x-auto pb-2">
      <div className="relative flex min-w-max">
        <div className="absolute left-0 right-0 top-1/2 border-t border-dashed border-ink-600" />
        {items.map((e, i) => {
          const k = KIND[e.kind] ?? { label: e.kind, icon: <Sparkles size={16} />, tone: 'bg-ink-800 text-ink-300' }
          const text = (
            <div className="w-56 border-l border-ink-700 pl-3">
              <p className="text-[13px] text-ink-400">
                {k.label} · {timeAgo(e.createdAt)}
              </p>
              <p className="line-clamp-2 text-[14px] text-ink-100">{e.message}</p>
            </div>
          )
          return (
            <div key={e.id} className="relative flex w-60 flex-col items-start">
              <div className={cx('flex h-24 items-end pb-3 pl-5', i % 2 === 1 && 'invisible')}>{text}</div>
              <span className={cx('relative z-10 ml-1 flex h-10 w-10 items-center justify-center rounded-full ring-4 ring-white', k.tone)}>{k.icon}</span>
              <div className={cx('flex h-24 items-start pl-5 pt-3', i % 2 === 0 && 'invisible')}>{text}</div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
