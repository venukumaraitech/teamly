import { Pause, Pencil, Play } from 'lucide-react'
import type { ReactNode } from 'react'
import { Toggle, cx } from './ui'

/** Header for a teammate or group page: kind badge, name, @mention switch, edit and pause controls, tabs below. */
export function DetailHeader({
  kind,
  title,
  subtitle,
  avatar,
  listening,
  onListening,
  paused,
  onPause,
  onEdit,
  tabs
}: {
  kind: 'Teammate' | 'Group' | 'Personal Avatar'
  title: string
  subtitle?: ReactNode
  avatar?: ReactNode
  listening: boolean
  onListening: (v: boolean) => void
  paused?: boolean
  onPause?: () => void
  onEdit: () => void
  tabs: ReactNode
}) {
  return (
    <div className="drag border-b border-ink-700 px-10 pt-8">
      <div className="no-drag flex items-center gap-3">
        {avatar}
        <span className={cx('rounded-md px-2 py-0.5 text-[12px]', kind === 'Group' ? 'bg-sky-50 text-sky-700' : 'bg-brand-50 text-brand-300')}>{kind}</span>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[22px] font-semibold tracking-tight text-[#141414]">{title}</h1>
        </div>
        <div className="flex items-center gap-1 text-ink-300">
          <label className="flex items-center gap-2 pr-3 text-[13px]" title="When off, Slack @mentions are ignored. Teamly chats always reach them.">
            <Toggle checked={listening} onChange={onListening} label="@mention" />
            @mention
          </label>
          <span className="mx-1 h-5 w-px bg-ink-700" />
          <button onClick={onEdit} className="rounded-md p-2 hover:bg-ink-800 hover:text-ink-100" title="Edit" aria-label="Edit">
            <Pencil size={16} />
          </button>
          {onPause && (
            <button onClick={onPause} className="rounded-md p-2 hover:bg-ink-800 hover:text-ink-100" title={paused ? 'Resume' : 'Pause'} aria-label={paused ? 'Resume' : 'Pause'}>
              {paused ? <Play size={16} /> : <Pause size={16} />}
            </button>
          )}
        </div>
      </div>
      {subtitle && <div className="no-drag mt-1 text-[13px] text-ink-400">{subtitle}</div>}
      <div className="no-drag mt-5">{tabs}</div>
    </div>
  )
}
