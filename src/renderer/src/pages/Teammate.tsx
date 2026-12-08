import { Brain, Clock, Copy, FolderOpen, Pencil, Play, Plus, Trash2, Webhook } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import type { MemoryItem, Teammate, TeammateInput, Trigger } from '@shared/types'
import { Chat } from '../components/Chat'
import { TeammateForm } from '../components/TeammateForm'
import { Avatar, Badge, Button, Card, Empty, ErrorNote, Field, Input, Modal, SectionTitle, Tabs, Textarea, Toggle } from '../components/ui'
import { STATUS_LABEL, STATUS_TONE, api, timeAgo, useData } from '../lib'

type Tab = 'chat' | 'work' | 'memory' | 'profile'

const CRON_PRESETS = [
  { label: 'Every weekday at 9:00', value: '0 9 * * 1-5' },
  { label: 'Every hour', value: '0 * * * *' },
  { label: 'Every Monday at 10:00', value: '0 10 * * 1' },
  { label: 'Every day at 18:00', value: '0 18 * * *' }
]

function TriggerEditor({ teammate, trigger, onClose }: { teammate: Teammate; trigger: Partial<Trigger> | null; onClose: () => void }) {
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
        teammateId: teammate.id,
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

function WorkTab({ teammate }: { teammate: Teammate }) {
  const nav = useNavigate()
  const tasks = useData(() => api.listTasks(teammate.id), [teammate.id], (e) => e.type === 'task')
  const triggers = useData(() => api.listTriggers(teammate.id), [teammate.id], (e) => e.type === 'activity' && e.entry.kind === 'trigger.fired')
  const apiInfo = useData(() => api.apiInfo(), [])
  const [editing, setEditing] = useState<Partial<Trigger> | null>(null)

  const hookUrl = (t: Trigger): string => `http://127.0.0.1:${apiInfo.data?.port}/hooks/${t.id}?token=${t.token}`

  return (
    <div className="grid grid-cols-[1fr_1fr] gap-6 p-8">
      <section>
        <SectionTitle
          title="Autonomous work"
          hint="Wake this teammate on a schedule or when another system calls a webhook."
          action={
            <Button size="sm" onClick={() => setEditing({ kind: 'schedule', enabled: true })}>
              <Plus size={13} /> Trigger
            </Button>
          }
        />
        <div className="space-y-3">
          {(triggers.data ?? []).map((t) => (
            <Card key={t.id} className="p-4">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 text-ink-400">{t.kind === 'schedule' ? <Clock size={16} /> : <Webhook size={16} />}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{t.name}</p>
                  <p className="mt-0.5 text-xs text-ink-400">
                    {t.kind === 'schedule' ? <span className="font-mono">{t.schedule}</span> : 'Webhook'} · {t.lastRunAt ? `last ran ${timeAgo(t.lastRunAt)}` : 'never ran'}
                  </p>
                  <p className="mt-2 line-clamp-2 text-xs text-ink-300">{t.prompt}</p>
                  {t.kind === 'webhook' && (
                    <button onClick={() => void navigator.clipboard.writeText(hookUrl(t))} className="mt-2 flex max-w-full items-center gap-1.5 truncate rounded-md bg-ink-950 px-2 py-1 font-mono text-[11px] text-ink-400 hover:text-ink-100">
                      <Copy size={11} /> {hookUrl(t)}
                    </button>
                  )}
                </div>
                <Toggle
                  checked={t.enabled}
                  label="Enabled"
                  onChange={(v) => void api.saveTrigger({ ...t, enabled: v }).then(triggers.reload)}
                />
              </div>
              <div className="mt-3 flex gap-1.5">
                <Button size="sm" variant="ghost" onClick={() => void api.runTriggerNow(t.id).then((c) => nav(`/teammates/${teammate.id}?c=${c}`))}>
                  <Play size={12} /> Run now
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setEditing(t)}>
                  <Pencil size={12} /> Edit
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void api.deleteTrigger(t.id).then(triggers.reload)}>
                  <Trash2 size={12} /> Delete
                </Button>
              </div>
            </Card>
          ))}
          {triggers.data?.length === 0 && <Empty icon={<Clock size={20} />} title="No triggers yet">Add one so {teammate.name} starts work without being asked.</Empty>}
        </div>
      </section>
      <section>
        <SectionTitle title="Task history" />
        <Card className="divide-y divide-ink-700/60">
          {(tasks.data ?? []).map((t) => (
            <button key={t.id} onClick={() => nav(`/teammates/${teammate.id}?c=${t.conversationId}`)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-ink-850">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">{t.title}</p>
                <p className="text-[11px] text-ink-400">
                  via {t.source} · {timeAgo(t.createdAt)}
                  {t.error ? ` · ${t.error}` : ''}
                </p>
              </div>
              <Badge tone={STATUS_TONE[t.status]} dot={t.status === 'running'}>
                {STATUS_LABEL[t.status]}
              </Badge>
            </button>
          ))}
          {tasks.data?.length === 0 && <p className="px-4 py-6 text-center text-sm text-ink-400">No tasks yet.</p>}
        </Card>
      </section>
      <TriggerEditor
        teammate={teammate}
        trigger={editing}
        onClose={() => {
          setEditing(null)
          triggers.reload()
        }}
      />
    </div>
  )
}

function MemoryTab({ teammate }: { teammate: Teammate }) {
  const mem = useData(() => api.listMemories(teammate.id), [teammate.id], (e) => e.type === 'activity' && e.entry.kind.startsWith('memory'))
  const [adding, setAdding] = useState('')
  const [edit, setEdit] = useState<MemoryItem | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const run = (p: Promise<unknown>): void => {
    p.then(mem.reload, (e: Error) => setErr(e.message))
  }
  return (
    <div className="mx-auto max-w-3xl p-8">
      <SectionTitle title={`What ${teammate.name} remembers`} hint="Powered by Mem0 and stored on this computer. Teammates learn from each task; you can correct or delete anything." />
      <div className="mb-4 flex gap-2">
        <Input value={adding} onChange={(e) => setAdding(e.target.value)} placeholder="Teach a fact, e.g. “Releases go out on Tuesdays”" onKeyDown={(e) => e.key === 'Enter' && adding.trim() && (run(api.addMemory(teammate.id, adding.trim())), setAdding(''))} />
        <Button variant="primary" disabled={!adding.trim()} onClick={() => { run(api.addMemory(teammate.id, adding.trim())); setAdding('') }}>
          Add
        </Button>
      </div>
      <ErrorNote>{err ?? mem.error}</ErrorNote>
      <div className="mt-3 space-y-2">
        {(mem.data ?? []).map((m) => (
          <div key={m.id} className="group flex items-start gap-3 rounded-xl border border-ink-700/70 bg-ink-900 px-4 py-3">
            <Brain size={15} className="mt-0.5 shrink-0 text-brand-300" />
            <div className="min-w-0 flex-1">
              <p className="text-sm">{m.memory}</p>
              {m.updatedAt || m.createdAt ? <p className="mt-0.5 text-[11px] text-ink-400">{timeAgo(m.updatedAt ?? m.createdAt)}</p> : null}
            </div>
            <div className="hidden gap-1 group-hover:flex">
              <button onClick={() => setEdit(m)} className="rounded p-1 text-ink-400 hover:text-ink-100" aria-label="Edit">
                <Pencil size={13} />
              </button>
              <button onClick={() => run(api.deleteMemory(teammate.id, m.id))} className="rounded p-1 text-ink-400 hover:text-rose-400" aria-label="Delete">
                <Trash2 size={13} />
              </button>
            </div>
          </div>
        ))}
        {mem.data?.length === 0 && <Empty icon={<Brain size={20} />} title="Nothing remembered yet">Memories appear here as {teammate.name} works with you.</Empty>}
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title="Edit memory">
        <Textarea rows={3} value={edit?.memory ?? ''} onChange={(e) => edit && setEdit({ ...edit, memory: e.target.value })} />
        <div className="mt-4 flex justify-end">
          <Button variant="primary" onClick={() => { if (edit) run(api.updateMemory(teammate.id, edit.id, edit.memory)); setEdit(null) }}>
            Save
          </Button>
        </div>
      </Modal>
    </div>
  )
}

function ProfileTab({ teammate }: { teammate: Teammate }) {
  const nav = useNavigate()
  const { id: _i, status: _s, createdAt: _c, ...initial } = teammate
  const [form, setForm] = useState<TeammateInput>(initial)
  const [saved, setSaved] = useState(false)
  const [confirm, setConfirm] = useState(false)
  useEffect(() => {
    const { id: _a, status: _b, createdAt: _d, ...rest } = teammate
    setForm(rest)
  }, [teammate.id])
  return (
    <div className="mx-auto max-w-3xl p-8">
      <TeammateForm value={form} onChange={(v) => { setForm(v); setSaved(false) }} />
      <div className="mt-8 flex items-center justify-between border-t border-ink-700/60 pt-5">
        <div className="flex gap-2">
          <Button variant="ghost" onClick={() => void api.teammateFolder(teammate.id).then((p) => api.openPath(p))}>
            <FolderOpen size={14} /> Open working folder
          </Button>
          <Button variant="danger" onClick={() => setConfirm(true)}>
            <Trash2 size={14} /> Remove teammate
          </Button>
        </div>
        <Button variant="primary" onClick={() => void api.updateTeammate(teammate.id, form).then(() => setSaved(true))}>
          {saved ? 'Saved' : 'Save changes'}
        </Button>
      </div>
      <Modal open={confirm} onClose={() => setConfirm(false)} title={`Remove ${teammate.name}?`}>
        <p className="text-sm text-ink-300">Their conversations, tasks and triggers are deleted. Files in their working folder stay on disk.</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirm(false)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={() => void api.deleteTeammate(teammate.id).then(() => nav('/'))}>
            Remove
          </Button>
        </div>
      </Modal>
    </div>
  )
}

export function TeammatePage() {
  const { id = '' } = useParams()
  const [params] = useSearchParams()
  const conv = params.get('c')
  const [tab, setTab] = useState<Tab>('chat')
  const tm = useData(() => api.getTeammate(id), [id], (e) => e.type === 'teammate' && e.teammate.id === id)
  const pending = useData(() => api.listApprovals('pending'), [id], (e) => e.type === 'approval')
  useEffect(() => {
    if (conv) setTab('chat')
  }, [conv])
  const t = tm.data
  if (!t) return null
  const myPending = (pending.data ?? []).filter((a) => a.teammateId === t.id).length

  return (
    <div className="flex h-full flex-col">
      <div className="drag border-b border-ink-700/60 px-8 pt-7">
        <div className="no-drag flex items-center gap-4">
          <Avatar emoji={t.avatar} color={t.color} size={48} />
          <div className="flex-1">
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl font-semibold tracking-tight">{t.name}</h1>
              <Badge tone={STATUS_TONE[t.status]} dot>
                {STATUS_LABEL[t.status]}
              </Badge>
            </div>
            <p className="text-sm text-ink-400">
              {t.role} · {t.model ?? 'default model'} · joined {timeAgo(t.createdAt)}
            </p>
          </div>
        </div>
        <div className="no-drag mt-5">
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'chat', label: 'Chat' },
              { id: 'work', label: 'Work', count: myPending },
              { id: 'memory', label: 'Memory' },
              { id: 'profile', label: 'Profile & abilities' }
            ]}
          />
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === 'chat' && <Chat teammate={t} initialConversation={conv} />}
        {tab === 'work' && <WorkTab teammate={t} />}
        {tab === 'memory' && <MemoryTab teammate={t} />}
        {tab === 'profile' && <ProfileTab teammate={t} />}
      </div>
    </div>
  )
}
