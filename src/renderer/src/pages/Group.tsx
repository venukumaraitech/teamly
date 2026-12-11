import { Check, Crown, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import type { Group, GroupInput, Teammate } from '@shared/types'
import { Chat } from '../components/Chat'
import { DetailHeader } from '../components/DetailHeader'
import { ChatAppCards, MembersTable } from '../components/Overview'
import { Timeline } from '../components/Timeline'
import { Avatar, Badge, Button, Card, ErrorNote, Field, Input, Modal, PageHeader, SectionTitle, Tabs, Textarea, cx } from '../components/ui'
import { STATUS_LABEL, STATUS_TONE, api, timeAgo, useData } from '../lib'
import { MemoryTab } from './Teammate'

function GroupForm({ value, onChange, teammates }: { value: GroupInput; onChange: (v: GroupInput) => void; teammates: Teammate[] }) {
  const toggle = (id: string): void => {
    if (id === value.leaderId) return
    onChange({ ...value, memberIds: value.memberIds.includes(id) ? value.memberIds.filter((m) => m !== id) : [...value.memberIds, id] })
  }
  return (
    <div className="space-y-5">
      <Field label="Group name">
        <Input value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} placeholder="e.g. Product spec review" />
      </Field>
      <Field label="What this group works on" hint="The leader reads this before splitting up work.">
        <Textarea rows={3} value={value.description} onChange={(e) => onChange({ ...value, description: e.target.value })} />
      </Field>
      <div>
        <p className="mb-1.5 text-xs font-medium text-ink-300">Teammates</p>
        <p className="mb-3 text-xs text-ink-400">Pick who's in the group, and crown the leader who takes requests and hands out work.</p>
        <div className="grid grid-cols-2 gap-2">
          {teammates.map((t) => {
            const isLeader = value.leaderId === t.id
            const isMember = isLeader || value.memberIds.includes(t.id)
            return (
              <div key={t.id} className={cx('flex items-center gap-3 rounded-xl border p-3', isMember ? 'border-ink-100' : 'border-ink-700')}>
                <button onClick={() => toggle(t.id)} className="flex flex-1 items-center gap-3 text-left">
                  <span className={cx('flex h-5 w-5 items-center justify-center rounded-md border', isMember ? 'border-brand-500 bg-brand-500 text-white' : 'border-ink-600')}>
                    {isMember && <Check size={12} />}
                  </span>
                  <Avatar avatar={t.avatar} color={t.color} size={30} />
                  <span>
                    <span className="block text-sm font-medium">{t.name}</span>
                    <span className="block text-xs text-ink-400">{t.role}</span>
                  </span>
                </button>
                <button
                  onClick={() => onChange({ ...value, leaderId: t.id, memberIds: [...new Set([...value.memberIds, t.id])] })}
                  className={cx('rounded-md p-1.5', isLeader ? 'text-amber-400' : 'text-ink-600 hover:bg-ink-800 hover:text-ink-300')}
                  title={isLeader ? 'Leader' : 'Make leader'}
                >
                  <Crown size={16} />
                </button>
              </div>
            )
          })}
        </div>
      </div>
      <Field label="Slack channel ID (optional)" hint="Only if you also use Slack: mentions of the Teamly bot in this channel go to the group's leader. The group chat in Teamly works without it.">
        <Input value={value.slackChannel ?? ''} onChange={(e) => onChange({ ...value, slackChannel: e.target.value.trim() || null })} placeholder="C0123456789" className="font-mono" />
      </Field>
    </div>
  )
}

export function NewGroupPage() {
  const nav = useNavigate()
  const teammates = useData(() => api.listTeammates(), [])
  const [form, setForm] = useState<GroupInput>({ name: '', description: '', leaderId: '', memberIds: [], slackChannel: null })
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    if (!form.leaderId && teammates.data?.[0]) setForm((f) => ({ ...f, leaderId: teammates.data![0].id, memberIds: [teammates.data![0].id] }))
  }, [teammates.data])
  return (
    <div className="mx-auto w-full max-w-[960px]">
      <PageHeader
        title="New group"
        subtitle="Put several teammates on one workspace. The leader takes requests, hands parts to the others and brings the results together."
        actions={
          <>
            <Button variant="ghost" onClick={() => nav(-1)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => void api.saveGroup(form).then((g) => nav(`/groups/${g.id}`), (e: Error) => setErr(e.message))}>
              Create group
            </Button>
          </>
        }
      />
      <div className="px-10 pb-10">
        <ErrorNote>{err}</ErrorNote>
        <GroupForm value={form} onChange={setForm} teammates={teammates.data ?? []} />
      </div>
    </div>
  )
}

function ConfigTab({ group, teammates }: { group: Group; teammates: Teammate[] }) {
  const nav = useNavigate()
  const [form, setForm] = useState<GroupInput>(group)
  const [saved, setSaved] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [confirm, setConfirm] = useState(false)
  useEffect(() => setForm(group), [group.id])
  return (
    <div className="max-w-3xl px-10 pb-10">
      <div className="sticky top-0 z-10 -mx-10 mb-5 flex items-center justify-end gap-2 bg-white/95 px-10 py-3 backdrop-blur">
        <Button variant="danger" onClick={() => setConfirm(true)}>
          <Trash2 size={14} /> Delete group
        </Button>
        <Button variant="primary" disabled={saved} onClick={() => void api.saveGroup({ ...form, id: group.id }).then(() => setSaved(true), (e: Error) => setErr(e.message))}>
          {saved ? 'Saved' : 'Save changes'}
        </Button>
      </div>
      <ErrorNote>{err}</ErrorNote>
      <GroupForm value={form} onChange={(v) => { setForm(v); setSaved(false) }} teammates={teammates} />
      <Modal open={confirm} onClose={() => setConfirm(false)} title={`Delete ${group.name}?`}>
        <p className="text-sm text-ink-300">The teammates stay. Only the group and its settings are removed.</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirm(false)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={() => void api.deleteGroup(group.id).then(() => nav('/'))}>
            Delete
          </Button>
        </div>
      </Modal>
    </div>
  )
}

type Tab = 'overview' | 'chat' | 'memory' | 'tasks' | 'config'

export function GroupPage() {
  const { id = '' } = useParams()
  const [params] = useSearchParams()
  const conv = params.get('c')
  const nav = useNavigate()
  const [tab, setTab] = useState<Tab>(conv ? 'chat' : 'overview')
  const group = useData(() => api.getGroup(id), [id], (e) => e.type === 'group' && e.id === id)
  const teammates = useData(() => api.listTeammates(), [id], (e) => e.type === 'teammate')
  const settings = useData(() => api.settings(), [])
  const status = useData(() => api.connectors(), [], (e) => e.type === 'connectors')
  const tasks = useData(() => api.listGroupTasks(id), [id], (e) => e.type === 'task')
  const activity = useData(() => api.listActivity(), [id], (e) => e.type === 'activity')
  useEffect(() => setTab(conv ? 'chat' : 'overview'), [id, conv])

  const g = group.data
  if (!g || !teammates.data) return null
  const byId = new Map(teammates.data.map((t) => [t.id, t]))
  const members = g.memberIds.map((m) => byId.get(m)).filter((m): m is Teammate => !!m)
  const leader = byId.get(g.leaderId)
  if (!leader) return null
  const groupActivity = (activity.data ?? []).filter((a) => (a.teammateId && g.memberIds.includes(a.teammateId)) || (a.data ?? '').includes(g.id))

  return (
    <div className="flex h-full flex-col">
      <DetailHeader
        kind="Group"
        title={g.name}
        subtitle={g.description || undefined}
        listening={g.listening}
        onListening={(v) => void api.setGroupListening(g.id, v)}
        onEdit={() => setTab('config')}
        tabs={
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'overview', label: 'Overview' },
              { id: 'chat', label: 'Chat' },
              { id: 'memory', label: 'Memory' },
              { id: 'tasks', label: 'Tasks' },
              { id: 'config', label: 'Configuration' }
            ]}
          />
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === 'overview' && (
          <div className="space-y-9 px-10 py-7">
            <section>
              <SectionTitle title="Assigned teammates" />
              <MembersTable members={members} leaderId={g.leaderId} defaultModel={settings.data?.defaultModel ?? ''} />
            </section>
            <section>
              <SectionTitle title="Chat apps" />
              <ChatAppCards status={status.data} group={g} />
            </section>
            <section>
              <SectionTitle title="Recent activity" />
              <Timeline entries={groupActivity} />
            </section>
          </div>
        )}
        {tab === 'chat' && <Chat teammate={leader} group={{ id: g.id, name: g.name }} initialConversation={conv} />}
        {tab === 'memory' && <MemoryTab scopeId={g.id} name={g.name} />}
        {tab === 'tasks' && (
          <div className="px-10 py-7">
            <Card className="divide-y divide-ink-700">
              {(tasks.data ?? []).map((t) => {
                const m = byId.get(t.teammateId)
                return (
                  <button key={t.id} onClick={() => nav(t.source === 'group' ? `/teammates/${t.teammateId}?c=${t.conversationId}` : `/groups/${g.id}?c=${t.conversationId}`)} className="flex w-full items-center gap-3 px-5 py-3.5 text-left hover:bg-ink-850">
                    {m && <Avatar avatar={m.avatar} color={m.color} size={28} />}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px]">{t.title}</p>
                      <p className="text-[13px] text-ink-400">
                        {m?.name} · {t.source === 'group' ? 'hand-off' : `via ${t.source}`} · {timeAgo(t.createdAt)}
                      </p>
                    </div>
                    <Badge tone={STATUS_TONE[t.status]} dot={t.status === 'running'}>
                      {STATUS_LABEL[t.status]}
                    </Badge>
                  </button>
                )
              })}
              {tasks.data?.length === 0 && <p className="px-5 py-8 text-center text-sm text-ink-400">No group tasks yet. Start one in Chat.</p>}
            </Card>
          </div>
        )}
        {tab === 'config' && <ConfigTab group={g} teammates={teammates.data} />}
      </div>
    </div>
  )
}
