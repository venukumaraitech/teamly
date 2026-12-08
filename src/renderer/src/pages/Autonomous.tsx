import { Clock, Copy, Pencil, Play, Plus, Trash2, Webhook } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Trigger } from '@shared/types'
import { TriggerEditor } from '../components/TriggerEditor'
import { Avatar, Button, Empty, PageHeader, Toggle } from '../components/ui'
import { api, timeAgo, useData } from '../lib'

export function AutonomousPage() {
  const nav = useNavigate()
  const triggers = useData(() => api.listTriggers(), [], (e) => e.type === 'activity' && e.entry.kind === 'trigger.fired')
  const teammates = useData(() => api.listTeammates(), [])
  const info = useData(() => api.apiInfo(), [])
  const [editing, setEditing] = useState<Partial<Trigger> | null>(null)
  const byId = new Map((teammates.data ?? []).map((t) => [t.id, t]))
  const hook = (t: Trigger): string => `http://127.0.0.1:${info.data?.port}/hooks/${t.id}?token=${t.token}`

  return (
    <div>
      <PageHeader
        title="Autonomous Work"
        subtitle="Teammates start work on their own: on a schedule, or when another system calls a webhook. Runs while Teamly is open or in the tray."
        actions={
          <Button variant="primary" onClick={() => setEditing({ kind: 'schedule', enabled: true })}>
            <Plus size={15} /> New automation
          </Button>
        }
      />
      <div className="px-10 pb-10">
        {triggers.data && triggers.data.length > 0 ? (
          <div className="overflow-hidden rounded-xl border border-ink-700">
            <table className="w-full text-[15px]">
              <thead className="bg-ink-850 text-left text-[14px] text-ink-400">
                <tr>
                  <th className="px-5 py-3 font-normal">Automation</th>
                  <th className="px-5 py-3 font-normal">Teammate</th>
                  <th className="px-5 py-3 font-normal">When</th>
                  <th className="px-5 py-3 font-normal">Last run</th>
                  <th className="px-5 py-3 font-normal">On</th>
                  <th className="px-5 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-700">
                {triggers.data.map((t) => {
                  const m = byId.get(t.teammateId)
                  return (
                    <tr key={t.id} className="align-top hover:bg-ink-850/60">
                      <td className="px-5 py-3.5">
                        <p className="flex items-center gap-2 font-medium">
                          {t.kind === 'schedule' ? <Clock size={15} className="text-ink-400" /> : <Webhook size={15} className="text-ink-400" />}
                          {t.name}
                        </p>
                        <p className="mt-0.5 line-clamp-1 max-w-md text-[13px] text-ink-400">{t.prompt}</p>
                      </td>
                      <td className="px-5 py-3.5">{m && <span className="flex items-center gap-2"><Avatar avatar={m.avatar} color={m.color} size={24} />{m.name}</span>}</td>
                      <td className="px-5 py-3.5">
                        {t.kind === 'schedule' ? (
                          <span className="font-mono text-[13px]">{t.schedule}</span>
                        ) : (
                          <button onClick={() => void navigator.clipboard.writeText(hook(t))} className="flex items-center gap-1.5 text-[13px] text-brand-300 hover:underline">
                            <Copy size={12} /> Copy webhook URL
                          </button>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-[14px] text-ink-400">{t.lastRunAt ? timeAgo(t.lastRunAt) : 'Never'}</td>
                      <td className="px-5 py-3.5">
                        <Toggle checked={t.enabled} label="Enabled" onChange={(v) => void api.saveTrigger({ ...t, enabled: v }).then(triggers.reload)} />
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex justify-end gap-1 text-ink-400">
                          <button className="rounded p-1.5 hover:bg-ink-800 hover:text-ink-100" title="Run now" onClick={() => void api.runTriggerNow(t.id).then((c) => nav(`/teammates/${t.teammateId}?c=${c}`))}>
                            <Play size={15} />
                          </button>
                          <button className="rounded p-1.5 hover:bg-ink-800 hover:text-ink-100" title="Edit" onClick={() => setEditing(t)}>
                            <Pencil size={15} />
                          </button>
                          <button className="rounded p-1.5 hover:bg-ink-800 hover:text-rose-400" title="Delete" onClick={() => void api.deleteTrigger(t.id).then(triggers.reload)}>
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty icon={<Clock size={22} />} title="No automations yet">Have a teammate triage issues every morning, or react when your monitoring sends a webhook.</Empty>
        )}
      </div>
      <TriggerEditor
        teammates={teammates.data ?? []}
        teammate={editing?.teammateId ? byId.get(editing.teammateId) : undefined}
        trigger={editing}
        onClose={() => {
          setEditing(null)
          triggers.reload()
        }}
      />
    </div>
  )
}
