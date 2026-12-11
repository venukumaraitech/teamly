import { Brain, Clock, Copy, FolderOpen, Pencil, Play, Plus, Trash2, Webhook } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import type { MemoryItem, Teammate, TeammateInput, Trigger } from '@shared/types'
import { AvatarMaker } from '../avatar/AvatarMaker'
import { AvatarPanel } from '../components/AvatarPanel'
import { Chat } from '../components/Chat'
import { FilesTab } from '../components/FilesTab'
import { WorkLog } from '../components/WorkLog'
import { TriggerEditor } from '../components/TriggerEditor'
import { DetailHeader } from '../components/DetailHeader'
import { ChatAppCards, Facts, MembersTable } from '../components/Overview'
import { Timeline } from '../components/Timeline'
import { TeammateForm } from '../components/TeammateForm'
import { ModelSelect } from '../components/ModelPicker'
import { Avatar, Badge, Button, Card, Empty, ErrorNote, Field, Input, Modal, SectionTitle, Tabs, Textarea, Toggle } from '../components/ui'
import { STATUS_LABEL, STATUS_TONE, api, timeAgo, useData } from '../lib'


export function WorkTab({ teammate }: { teammate: Teammate }) {
  const nav = useNavigate()
  const tasks = useData(() => api.listTasks(teammate.id), [teammate.id], (e) => e.type === 'task')
  const triggers = useData(() => api.listTriggers(teammate.id), [teammate.id], (e) => e.type === 'activity' && e.entry.kind === 'trigger.fired')
  const apiInfo = useData(() => api.apiInfo(), [])
  const [editing, setEditing] = useState<Partial<Trigger> | null>(null)

  const hookUrl = (t: Trigger): string => `http://127.0.0.1:${apiInfo.data?.port}/hooks/${t.id}?token=${t.token}`

  return (
    <div className="grid grid-cols-[1fr_1fr] gap-8 px-10 py-7">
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
        <Card className="divide-y divide-ink-700">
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

export function MemoryTab({ scopeId, name }: { scopeId: string; name: string }) {
  const teammate = { id: scopeId, name }
  const mem = useData(() => api.listMemories(teammate.id), [teammate.id], (e) => e.type === 'activity' && e.entry.kind.startsWith('memory'))
  const [adding, setAdding] = useState('')
  const [edit, setEdit] = useState<MemoryItem | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const run = (p: Promise<unknown>): void => {
    p.then(mem.reload, (e: Error) => setErr(e.message))
  }
  return (
    <div className="px-10 py-7">
      <SectionTitle title={`What ${teammate.name} remembers`} hint="Powered by Mem0 and stored on this computer. They learn from each finished task; you can correct or delete anything." />
      <div className="mb-4 flex gap-2">
        <Input value={adding} onChange={(e) => setAdding(e.target.value)} placeholder="Teach a fact, e.g. “Releases go out on Tuesdays”" onKeyDown={(e) => e.key === 'Enter' && adding.trim() && (run(api.addMemory(teammate.id, adding.trim())), setAdding(''))} />
        <Button variant="primary" disabled={!adding.trim()} onClick={() => { run(api.addMemory(teammate.id, adding.trim())); setAdding('') }}>
          Add
        </Button>
      </div>
      <ErrorNote>{err ?? mem.error}</ErrorNote>
      <div className="mt-3 space-y-2">
        {(mem.data ?? []).map((m) => (
          <div key={m.id} className="group flex items-start gap-3 rounded-xl border border-ink-700 bg-ink-900 px-4 py-3">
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
  const { id: _i, status: _s, createdAt: _c, listening: _l, ...initial } = teammate
  const [form, setForm] = useState<TeammateInput>(initial)
  const [saved, setSaved] = useState(false)
  const [confirm, setConfirm] = useState(false)
  useEffect(() => {
    const { id: _a, status: _b, createdAt: _d, listening: _e, ...rest } = teammate
    setForm(rest)
  }, [teammate.id])
  return (
    <div className="px-10 pb-10">
      {/* Actions sit at the top right and stay there while scrolling. */}
      <div className="sticky top-0 z-10 -mx-10 mb-5 flex items-center justify-end gap-2 bg-white/95 px-10 py-3 backdrop-blur">
        <Button variant="ghost" onClick={() => void api.teammateFolder(teammate.id).then((p) => api.openPath(p))}>
          <FolderOpen size={14} /> Open working folder
        </Button>
        <Button variant="danger" onClick={() => setConfirm(true)}>
          <Trash2 size={14} /> Remove
        </Button>
        <Button variant="primary" disabled={saved} onClick={() => void api.updateTeammate(teammate.id, form).then(() => setSaved(true))}>
          {saved ? 'Saved' : 'Save changes'}
        </Button>
      </div>
      <TeammateForm value={form} onChange={(v) => { setForm(v); setSaved(false) }} />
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

function OverviewTab({ teammate }: { teammate: Teammate }) {
  const settings = useData(() => api.settings(), [])
  const status = useData(() => api.connectors(), [], (e) => e.type === 'connectors')
  const activity = useData(() => api.listActivity(teammate.id), [teammate.id], (e) => e.type === 'activity')
  const tasks = useData(() => api.listTasks(teammate.id), [teammate.id], (e) => e.type === 'task')
  const triggers = useData(() => api.listTriggers(teammate.id), [teammate.id])
  const skills = useData(() => api.listSkills(), [])
  const approvals = useData(() => api.listApprovals('pending'), [], (e) => e.type === 'approval')
  const done = (tasks.data ?? []).filter((t) => t.status === 'done').length
  const mySkills = (skills.data ?? []).filter((s) => teammate.skillIds.includes(s.id))
  return (
    <div className="space-y-9 px-10 py-7">
      {teammate.kind === 'avatar' && <AvatarPanel teammate={teammate} />}
      <WorkLog tasks={tasks.data ?? []} pending={(approvals.data ?? []).filter((a) => a.teammateId === teammate.id).length} />
      <section>
        <SectionTitle title="Profile" />
        <MembersTable members={[teammate]} defaultModel={settings.data?.defaultModel ?? ''} />
      </section>
      <Facts
        items={[
          { label: 'Tasks done', value: done },
          { label: 'Automations', value: (triggers.data ?? []).length },
          { label: 'Tools', value: teammate.tools.length },
          { label: 'Need approval', value: teammate.approvalTools.length }
        ]}
      />
      {mySkills.length > 0 && (
        <section>
          <SectionTitle title="Skills" />
          <div className="flex flex-wrap gap-2">
            {mySkills.map((s) => (
              <span key={s.id} className="rounded-full border border-ink-700 bg-ink-850 px-3 py-1 text-[14px]" title={s.description}>
                {s.name}
              </span>
            ))}
          </div>
        </section>
      )}
      <section>
        <SectionTitle title="Chat apps" />
        <ChatAppCards status={status.data} />
      </section>
      <section>
        <SectionTitle title="Recent activity" />
        <Timeline entries={activity.data ?? []} />
      </section>
    </div>
  )
}

type Tab = 'overview' | 'chat' | 'files' | 'memory' | 'tasks' | 'config'

export function TeammatePage() {
  const { id = '' } = useParams()
  const [params] = useSearchParams()
  const conv = params.get('c')
  const asked = params.get('tab') as Tab | null
  const [tab, setTab] = useState<Tab>(conv ? 'chat' : asked ?? 'overview')
  const [making, setMaking] = useState(false)
  const tm = useData(() => api.getTeammate(id), [id], (e) => e.type === 'teammate' && e.teammate.id === id)
  const pending = useData(() => api.listApprovals('pending'), [id], (e) => e.type === 'approval')
  useEffect(() => {
    setTab(conv ? 'chat' : asked ?? 'overview')
  }, [id, conv, asked])
  const t = tm.data
  if (!t) return null
  const myPending = (pending.data ?? []).filter((a) => a.teammateId === t.id).length

  return (
    <div className="flex h-full flex-col">
      <DetailHeader
        kind={t.kind === 'avatar' ? 'Personal Avatar' : 'Teammate'}
        avatar={
          <button onClick={() => setMaking(true)} title="Change avatar" className="rounded-full hover:opacity-90">
            <Avatar avatar={t.avatar} color={t.color} size={44} />
          </button>
        }
        title={t.name}
        subtitle={
          <span className="flex items-center gap-2">
            {t.role} ·
            <Badge tone={STATUS_TONE[t.status]} dot>
              {STATUS_LABEL[t.status]}
            </Badge>
            <span className="text-ink-600">·</span>
            <ModelSelect value={t.model} onChange={(m) => void api.updateTeammate(t.id, { model: m })} />
          </span>
        }
        listening={t.listening}
        onListening={(v) => void api.setTeammateListening(t.id, v)}
        paused={t.status === 'paused'}
        onPause={() => void api.setPaused(t.id, t.status !== 'paused')}
        onEdit={() => setTab('config')}
        tabs={
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'overview', label: 'Overview' },
              { id: 'chat', label: 'Chat' },
              { id: 'files', label: 'Files' },
              { id: 'memory', label: 'Memory' },
              { id: 'tasks', label: 'Tasks', count: myPending },
              { id: 'config', label: 'Configuration' }
            ]}
          />
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === 'overview' && <OverviewTab teammate={t} />}
        {tab === 'chat' && <Chat teammate={t} initialConversation={conv} />}
        {tab === 'files' && <FilesTab teammate={t} />}
        {tab === 'tasks' && <WorkTab teammate={t} />}
        {tab === 'memory' && <MemoryTab scopeId={t.id} name={t.name} />}
        {tab === 'config' && <ProfileTab teammate={t} />}
      </div>
      <AvatarMaker open={making} value={t.avatar} color={t.color} name={t.name} onClose={() => setMaking(false)} onSave={(a) => void api.updateTeammate(t.id, { avatar: a })} />
    </div>
  )
}
