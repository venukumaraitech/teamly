import { Clock, Webhook } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Teammate, Trigger } from '@shared/types'
import { api } from '../lib'
import { Button, ErrorNote, Field, Input, Modal, Textarea } from './ui'

const CRON_PRESETS = [
  { label: 'Every weekday at 9:00', value: '0 9 * * 1-5' },
  { label: 'Every hour', value: '0 * * * *' },
  { label: 'Every Monday at 10:00', value: '0 10 * * 1' },
  { label: 'Every day at 18:00', value: '0 18 * * *' }
]

/** Create or edit a schedule or webhook trigger. Pass teammates to let the person pick who it wakes. */
export function TriggerEditor({ teammate, teammates, trigger, onClose }: { teammate?: Teammate; teammates?: Teammate[]; trigger: Partial<Trigger> | null; onClose: () => void }) {
  const [t, setT] = useState<Partial<Trigger>>(trigger ?? {})
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    setT(trigger ?? {})
  }, [trigger])
  if (!trigger) return null
  const save = async (): Promise<void> => {
    try {
      await api.saveTrigger({
        id: t.id,
        teammateId: t.teammateId ?? teammate?.id ?? '',
        name: t.name || 'Untitled',
        kind: t.kind ?? 'schedule',
        schedule: t.kind === 'webhook' ? null : t.schedule ?? '',
        prompt: t.prompt ?? '',
        enabled: t.enabled ?? true
      })
      onClose()
    } catch (e) {
      setErr((e as Error).message)
    }
  }
  return (
    <Modal open onClose={onClose} title={t.id ? 'Edit trigger' : 'New trigger'}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          {(['schedule', 'webhook'] as const).map((k) => (
            <button
              key={k}
              disabled={!!t.id}
              onClick={() => setT({ ...t, kind: k })}
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm ${(t.kind ?? 'schedule') === k ? 'border-brand-500 bg-brand-500/10' : 'border-ink-700'}`}
            >
              {k === 'schedule' ? <Clock size={15} /> : <Webhook size={15} />}
              {k === 'schedule' ? 'On a schedule' : 'From a webhook'}
            </button>
          ))}
        </div>
        {teammates && !t.id && (
          <Field label="Teammate">
            <select
              value={t.teammateId ?? ''}
              onChange={(e) => setT({ ...t, teammateId: e.target.value })}
              className="h-9 w-full rounded-lg border border-ink-700 bg-white px-2.5 text-sm focus:border-brand-500 focus:outline-none"
            >
              <option value="">Choose a teammate…</option>
              {teammates.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} · {m.role}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Name">
          <Input value={t.name ?? ''} onChange={(e) => setT({ ...t, name: e.target.value })} placeholder="e.g. Morning issue triage" />
        </Field>
        {(t.kind ?? 'schedule') === 'schedule' && (
          <Field label="Schedule (cron)" hint="Runs while Teamly is open or in the tray.">
            <Input value={t.schedule ?? ''} onChange={(e) => setT({ ...t, schedule: e.target.value })} placeholder="0 9 * * 1-5" className="font-mono" />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {CRON_PRESETS.map((p) => (
                <button key={p.value} onClick={() => setT({ ...t, schedule: p.value })} className="rounded-full border border-ink-700 px-2 py-0.5 text-[11px] text-ink-300 hover:border-ink-600">
                  {p.label}
                </button>
              ))}
            </div>
          </Field>
        )}
        <Field label="What should the teammate do?" hint={(t.kind ?? 'schedule') === 'webhook' ? 'The webhook body is added after this text.' : undefined}>
          <Textarea rows={4} value={t.prompt ?? ''} onChange={(e) => setT({ ...t, prompt: e.target.value })} placeholder="Check new issues in acme/app, triage them, and post a summary in #eng." />
        </Field>
        <ErrorNote>{err}</ErrorNote>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => void save()}>
            Save trigger
          </Button>
        </div>
      </div>
    </Modal>
  )
}

