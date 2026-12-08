import { Link } from 'react-router-dom'
import type { Task, TaskStatus } from '@shared/types'
import { Avatar, PageHeader, cx } from '../components/ui'
import { api, timeAgo, useData } from '../lib'

const COLUMNS: { id: TaskStatus; label: string; dot: string }[] = [
  { id: 'running', label: 'In progress', dot: 'bg-brand-400' },
  { id: 'waiting_approval', label: 'Needs approval', dot: 'bg-amber-400' },
  { id: 'done', label: 'Done', dot: 'bg-mint-400' },
  { id: 'failed', label: 'Failed', dot: 'bg-rose-400' }
]

const linkFor = (t: Task): string => (t.groupId && t.source !== 'group' ? `/groups/${t.groupId}?c=${t.conversationId}` : `/teammates/${t.teammateId}?c=${t.conversationId}`)

export function BoardPage() {
  const tasks = useData(() => api.listTasks(), [], (e) => e.type === 'task')
  const teammates = useData(() => api.listTeammates(), [], (e) => e.type === 'teammate')
  const byId = new Map((teammates.data ?? []).map((t) => [t.id, t]))
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Task Board" subtitle="Every task your teammates picked up, from chat, Slack, schedules, webhooks and hand-offs." />
      <div className="grid min-h-0 flex-1 grid-cols-4 gap-4 px-10 pb-8">
        {COLUMNS.map((col) => {
          const items = (tasks.data ?? []).filter((t) => t.status === col.id || (col.id === 'running' && t.status === 'queued'))
          return (
            <div key={col.id} className="flex min-h-0 flex-col rounded-xl bg-ink-850 p-3">
              <div className="mb-3 flex items-center gap-2 px-1">
                <span className={cx('h-2 w-2 rounded-full', col.dot)} />
                <span className="text-[15px] font-medium">{col.label}</span>
                <span className="text-[13px] text-ink-400">{items.length}</span>
              </div>
              <div className="min-h-0 flex-1 space-y-2 overflow-y-auto">
                {items.map((t) => {
                  const m = byId.get(t.teammateId)
                  return (
                    <Link key={t.id} to={linkFor(t)} className="block rounded-lg border border-ink-700 bg-white p-3 shadow-[0_1px_2px_rgba(0,0,0,0.04)] hover:border-ink-600">
                      <p className="line-clamp-3 text-[14px] text-ink-100">{t.title}</p>
                      {t.error && <p className="mt-1 line-clamp-2 text-[12px] text-rose-400">{t.error}</p>}
                      <div className="mt-2.5 flex items-center gap-2 text-[12px] text-ink-400">
                        {m && <Avatar avatar={m.avatar} color={m.color} size={20} />}
                        <span className="truncate">{m?.name}</span>
                        <span>·</span>
                        <span>{t.source === 'group' ? 'hand-off' : t.source}</span>
                        <span className="ml-auto">{timeAgo(t.updatedAt)}</span>
                      </div>
                    </Link>
                  )
                })}
                {items.length === 0 && <p className="px-1 py-4 text-center text-[13px] text-ink-400">Nothing here</p>}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
