import type { Task } from '@shared/types'
import { cx } from './ui'

const WEEKS = 53
const DAY = 86_400_000
const SHADES = ['bg-[#efefef]', 'bg-mint-400/30', 'bg-mint-400/55', 'bg-mint-400/80', 'bg-mint-400']

const key = (d: Date): string => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`

/** A year of work as a grid of days (one column per week), like a contribution chart. */
export function WorkLog({ tasks, pending }: { tasks: Task[]; pending: number }) {
  const counts = new Map<string, number>()
  for (const t of tasks) counts.set(key(new Date(t.createdAt)), (counts.get(key(new Date(t.createdAt))) ?? 0) + 1)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  // Start on the Sunday WEEKS-1 weeks back so the last column holds this week.
  const start = new Date(today.getTime() - (today.getDay() + (WEEKS - 1) * 7) * DAY)
  const weeks: Date[][] = Array.from({ length: WEEKS }, (_, w) => Array.from({ length: 7 }, (_, d) => new Date(start.getTime() + (w * 7 + d) * DAY)))
  const max = Math.max(1, ...counts.values())
  const shade = (n: number): string => (n === 0 ? SHADES[0] : SHADES[Math.min(4, Math.ceil((n / max) * 4))])
  const months = weeks.map((w, i) => (i === 0 || w[0].getMonth() !== weeks[i - 1][0].getMonth() ? w[0].toLocaleString(undefined, { month: 'short' }) : ''))
  const activeDays = counts.size
  const running = tasks.filter((t) => t.status === 'running' || t.status === 'queued').length
  const done = tasks.filter((t) => t.status === 'done').length

  return (
    <div className="rounded-xl border border-[#ececec] p-5">
      <div className="flex items-baseline justify-between">
        <h3 className="text-[14px] font-semibold text-[#141414]">Work Log</h3>
        <span className="text-[12px] text-[#8e8c8b]">Last 12 months</span>
      </div>
      <div className="mt-4 grid grid-cols-4 gap-4">
        {[
          { n: activeDays, unit: 'days', label: 'Active days' },
          { n: running, label: 'In progress' },
          { n: done, label: 'Completed' },
          { n: pending, label: 'Action required' }
        ].map((s) => (
          <div key={s.label}>
            <p className="text-[22px] font-semibold tabular-nums text-[#141414]">
              {s.n}
              {s.unit && <span className="ml-1 text-[12px] font-normal text-[#8e8c8b]">{s.unit}</span>}
            </p>
            <p className="text-[12px] text-[#8e8c8b]">{s.label}</p>
          </div>
        ))}
      </div>
      <div className="mt-5 overflow-x-auto">
        <div className="inline-flex gap-[3px] pl-7">
          {months.map((m, i) => (
            <span key={i} className="w-[11px] text-[10px] text-[#8e8c8b]">
              {m}
            </span>
          ))}
        </div>
        <div className="flex gap-[3px]">
          <div className="flex w-6 flex-col gap-[3px] text-[10px] leading-[11px] text-[#8e8c8b]">
            {['', 'Mon', '', 'Wed', '', 'Fri', ''].map((d, i) => (
              <span key={i} className="h-[11px]">
                {d}
              </span>
            ))}
          </div>
          {weeks.map((w, i) => (
            <div key={i} className="flex flex-col gap-[3px]">
              {w.map((d) => {
                const n = counts.get(key(d)) ?? 0
                const future = d > today
                return (
                  <span
                    key={d.getTime()}
                    title={future ? undefined : `${d.toDateString()}: ${n} task${n === 1 ? '' : 's'}`}
                    className={cx('h-[11px] w-[11px] rounded-[2px]', future ? 'bg-transparent' : shade(n))}
                  />
                )
              })}
            </div>
          ))}
        </div>
        <div className="mt-2 flex items-center justify-end gap-1 text-[10px] text-[#8e8c8b]">
          Less
          {SHADES.map((s) => (
            <span key={s} className={cx('h-[11px] w-[11px] rounded-[2px]', s)} />
          ))}
          More
        </div>
      </div>
    </div>
  )
}
