import { PageHeader } from '../components/ui'
import { api, timeAgo, useData } from '../lib'

const KIND_COLOR: Record<string, string> = {
  'task.failed': 'bg-rose-400',
  'tool.error': 'bg-rose-400',
  'slack.error': 'bg-rose-400',
  'memory.error': 'bg-rose-400',
  'approval.requested': 'bg-amber-400',
  'approval.approved': 'bg-mint-400',
  'approval.rejected': 'bg-rose-400',
  'task.finished': 'bg-mint-400',
  'trigger.fired': 'bg-brand-400',
  'memory.learned': 'bg-brand-300'
}

export function ActivityPage() {
  const log = useData(() => api.listActivity(), [], (e) => e.type === 'activity')
  const teammates = useData(() => api.listTeammates(), [])
  const names = new Map((teammates.data ?? []).map((t) => [t.id, t.name]))
  return (
    <div className="mx-auto w-full max-w-[960px]">
      <PageHeader title="Activity" subtitle="Every action teammates take is recorded here, on this computer." />
      <div className="px-10 py-6">
        <div className="overflow-hidden rounded-xl border border-ink-700">
          <table className="w-full text-sm">
            <thead className="bg-ink-900 text-left text-[11px] uppercase tracking-wider text-ink-400">
              <tr>
                <th className="px-4 py-2 font-medium">When</th>
                <th className="px-4 py-2 font-medium">Who</th>
                <th className="px-4 py-2 font-medium">What happened</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-700">
              {(log.data ?? []).map((a) => (
                <tr key={a.id} className="hover:bg-ink-900/60">
                  <td className="whitespace-nowrap px-4 py-2.5 text-xs text-ink-400" title={new Date(a.createdAt).toLocaleString()}>
                    {timeAgo(a.createdAt)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-xs text-ink-300">{a.teammateId ? names.get(a.teammateId) ?? '—' : 'Teamly'}</td>
                  <td className="px-4 py-2.5">
                    <span className="flex items-center gap-2">
                      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${KIND_COLOR[a.kind] ?? 'bg-ink-600'}`} />
                      <span className="text-ink-100">{a.message}</span>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {log.data?.length === 0 && <p className="py-8 text-center text-sm text-ink-400">Nothing has happened yet.</p>}
        </div>
      </div>
    </div>
  )
}
