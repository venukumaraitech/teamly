import { ArrowLeft, ArrowUp, CheckCircle2, ChevronDown, ChevronUp, Circle, CircleSlash, Loader2, Play, Plus, Trash2, Workflow, XCircle } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import type { Flow, FlowRun, FlowStep, Teammate } from '@shared/types'
import { Avatar, Badge, Button, ErrorNote, Modal, Textarea, cx } from '../components/ui'
import { api, renderMarkdown, timeAgo, useData } from '../lib'

const EXAMPLES = [
  'Create a weekly report flow that summarizes progress, risks, and next-week plans',
  'Create a code audit flow: security, performance and readability reviews in parallel, then one combined report',
  'Create a meeting-notes flow that organizes decisions, action items, and owners'
]

type Draft = Pick<Flow, 'name' | 'description' | 'steps'> & { id?: string }

const newStepId = (): string => Math.random().toString(36).slice(2, 10)

const RUN_TONE = { running: 'brand', done: 'mint', failed: 'rose', cancelled: 'neutral' } as const

function StepIcon({ status }: { status: string }) {
  if (status === 'running') return <Loader2 size={15} className="animate-spin text-brand-400" />
  if (status === 'done') return <CheckCircle2 size={15} className="text-mint-400" />
  if (status === 'failed') return <XCircle size={15} className="text-rose-400" />
  if (status === 'skipped') return <CircleSlash size={15} className="text-[#b5b4b2]" />
  return <Circle size={15} className="text-[#cfcfcf]" />
}

/** The TeamFlow tab inside Capabilities & Resources: every flow, with its last run. */
export function FlowsPage() {
  const nav = useNavigate()
  const flows = useData(() => api.listFlows(), [], (e) => e.type === 'flow')
  const runs = useData(() => api.listFlowRuns(), [], (e) => e.type === 'flowRun')
  const teammates = useData(() => api.listTeammates(), [], (e) => e.type === 'teammate')
  const byId = new Map((teammates.data ?? []).map((t) => [t.id, t]))
  const lastRun = (id: string): FlowRun | undefined => (runs.data ?? []).find((r) => r.flowId === id)

  return (
    <div className="px-10 pb-12">
      <div className="mb-5 flex items-end justify-between">
        <div>
          <h2 className="text-[16px] font-semibold text-[#141414]">TeamFlow</h2>
          <p className="mt-1 text-[13px] text-[#636261]">Arrange several teammates into a repeatable process for complex work such as code audits, bulk operations, and cross-checking.</p>
        </div>
        {(flows.data?.length ?? 0) > 0 && (
          <Button variant="primary" onClick={() => nav('/flows/new')}>
            <Plus size={15} /> New TeamFlow
          </Button>
        )}
      </div>
      {flows.data && flows.data.length === 0 ? (
        <div className="flex flex-col items-center rounded-lg border border-dashed border-[#e0e0e0] py-16 text-center">
          <Workflow size={28} className="text-[#b5b4b2]" />
          <p className="mt-3 text-[13px] text-[#636261]">Click “New TeamFlow” to generate your first runnable workflow with natural language.</p>
          <Button variant="primary" className="mt-4" onClick={() => nav('/flows/new')}>
            <Plus size={15} /> New TeamFlow
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
          {(flows.data ?? []).map((f) => {
            const run = lastRun(f.id)
            const people = [...new Set(f.steps.map((s) => s.teammateId))].map((id) => byId.get(id)).filter((t): t is Teammate => !!t)
            return (
              <button key={f.id} onClick={() => nav(`/flows/${f.id}`)} className="flex flex-col rounded-lg border border-[#ececec] bg-white p-4 text-left transition-colors hover:border-[#d6d6d6]">
                <div className="flex w-full items-start justify-between gap-2">
                  <p className="text-[14px] font-medium text-[#141414]">{f.name}</p>
                  {run && <Badge tone={RUN_TONE[run.status]}>{run.status === 'done' ? 'Last run done' : run.status}</Badge>}
                </div>
                <p className="mt-1 line-clamp-2 text-[12px] text-[#8e8c8b]">{f.description}</p>
                <div className="mt-3 flex items-center justify-between text-[12px] text-[#8e8c8b]">
                  <span className="flex -space-x-2">
                    {people.slice(0, 5).map((t) => (
                      <span key={t.id} className="rounded-full ring-2 ring-white" title={t.name}>
                        <Avatar avatar={t.avatar} color={t.color} size={22} />
                      </span>
                    ))}
                  </span>
                  <span>
                    {f.steps.length} steps · {new Set(f.steps.map((s) => s.stage)).size} stages
                  </span>
                </div>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

/** New TeamFlow: describe the process in plain words; the planner drafts the steps. */
export function NewFlowPage() {
  const nav = useNavigate()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const plan = async (ask: string): Promise<void> => {
    if (!ask.trim() || busy) return
    setBusy(true)
    setError(null)
    try {
      const draft = await api.planFlow(ask)
      nav('/flows/draft', { state: { draft } })
    } catch (e) {
      setError((e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-full flex-col bg-white">
      <header className="drag flex h-[52px] items-center gap-2 border-b border-[#f0f0f0] px-6">
        <button onClick={() => nav('/resources/flows')} className="no-drag flex items-center gap-1.5 text-[13px] text-[#636261] hover:text-[#141414]">
          <ArrowLeft size={15} /> New TeamFlow
        </button>
      </header>
      <div className="mx-auto flex w-full max-w-[720px] flex-1 flex-col justify-center px-6 py-10">
        <div className="text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-mint-400/10 text-mint-400">
            <Workflow size={26} />
          </span>
          <h1 className="mt-4 text-[22px] font-semibold text-[#141414]">
            Welcome to <span className="text-mint-400">TeamFlow</span>
          </h1>
          <p className="mt-1 text-[13px] text-[#636261]">
            Orchestrate teammates for complex tasks.
            <br />
            More deterministic, more reliable.
          </p>
        </div>
        <div className="mt-6 space-y-2">
          {EXAMPLES.map((ex) => (
            <button
              key={ex}
              disabled={busy}
              onClick={() => {
                setText(ex)
                void plan(ex)
              }}
              className="block w-full rounded-lg border border-[#ececec] px-3.5 py-2.5 text-left text-[13px] text-[#636261] hover:border-[#d6d6d6] hover:text-[#141414]"
            >
              {ex}
            </button>
          ))}
        </div>
        <div className="mt-5 rounded-xl border border-[#e6e6e6] p-3 shadow-[0_2px_12px_rgba(0,0,0,0.04)]">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                void plan(text)
              }
            }}
            rows={3}
            placeholder="Describe the process: who does what, in which order, and what comes out at the end."
            className="w-full resize-none bg-transparent px-1 text-[14px] outline-none placeholder:text-[#a3a2a0]"
          />
          <div className="flex items-center justify-between">
            <span className="text-[12px] text-[#8e8c8b]">{busy ? 'Designing the steps…' : 'Uses your NVIDIA NIM model and your current teammates.'}</span>
            <button
              onClick={() => void plan(text)}
              disabled={!text.trim() || busy}
              aria-label="Generate"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-500 text-white shadow-[0_4px_12px_-4px_rgba(22,163,74,0.55)] disabled:bg-[#d9d9d9] disabled:shadow-none"
            >
              {busy ? <Loader2 size={15} className="animate-spin" /> : <ArrowUp size={16} />}
            </button>
          </div>
        </div>
        {error && (
          <div className="mt-3">
            <ErrorNote>{error}</ErrorNote>
          </div>
        )}
        <button onClick={() => nav('/flows/draft', { state: { draft: { name: '', description: '', steps: [] } } })} className="mt-4 text-center text-[12px] text-[#8e8c8b] hover:text-[#141414]">
          Or build the steps yourself →
        </button>
      </div>
    </div>
  )
}

/** Edit a flow's steps, run it, and follow its runs. Also used for an unsaved draft. */
export function FlowPage() {
  const nav = useNavigate()
  const { id } = useParams()
  const location = useLocation()
  const isDraft = id === 'draft'
  const stored = useData(() => (isDraft ? Promise.resolve(null) : api.getFlow(id!)), [id], (e) => e.type === 'flow')
  const teammates = useData(() => api.listTeammates(), [], (e) => e.type === 'teammate')
  const runs = useData(() => (isDraft ? Promise.resolve([]) : api.listFlowRuns(id!)), [id], (e) => e.type === 'flowRun')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [dirty, setDirty] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [runOpen, setRunOpen] = useState(false)
  const [input, setInput] = useState('')
  const [openRun, setOpenRun] = useState<string | null>(null)

  useEffect(() => {
    if (isDraft) {
      const st = (location.state ?? {}) as { draft?: Draft }
      setDraft(st.draft ?? { name: '', description: '', steps: [] })
      setDirty(true)
    } else if (stored.data && !dirty) setDraft(stored.data)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDraft, stored.data])

  const team = (teammates.data ?? []).filter((t) => t.kind !== 'avatar' || t.avatarSetup?.done)
  const byId = useMemo(() => new Map((teammates.data ?? []).map((t) => [t.id, t])), [teammates.data])
  if (!draft) return <div className="h-full bg-white" />

  const stages = [...new Set(draft.steps.map((s) => s.stage))].sort((a, b) => a - b)
  const update = (patch: Partial<Draft>): void => {
    setDraft({ ...draft, ...patch })
    setDirty(true)
  }
  const setStep = (sid: string, patch: Partial<FlowStep>): void => update({ steps: draft.steps.map((s) => (s.id === sid ? { ...s, ...patch } : s)) })
  const addStep = (stage: number): void =>
    update({ steps: [...draft.steps, { id: newStepId(), title: '', teammateId: team[0]?.id ?? '', instruction: '', stage }] })
  const moveStage = (stage: number, dir: -1 | 1): void => {
    const other = stages[stages.indexOf(stage) + dir]
    if (other === undefined) return
    update({ steps: draft.steps.map((s) => (s.stage === stage ? { ...s, stage: other } : s.stage === other ? { ...s, stage } : s)) })
  }

  const save = async (): Promise<Flow | null> => {
    setError(null)
    try {
      const saved = await api.saveFlow({ ...draft, id: isDraft ? undefined : id })
      setDirty(false)
      setDraft(saved)
      if (isDraft) nav(`/flows/${saved.id}`, { replace: true })
      return saved
    } catch (e) {
      setError((e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
      return null
    }
  }

  const run = async (): Promise<void> => {
    const saved = dirty || isDraft ? await save() : (draft as Flow)
    if (!saved) return
    const r = await api.runFlow(saved.id, input)
    setRunOpen(false)
    setInput('')
    setOpenRun(r.id)
  }

  const remove = async (): Promise<void> => {
    if (!isDraft) await api.deleteFlow(id!)
    nav('/resources/flows')
  }

  return (
    <div className="min-h-full bg-white">
      <header className="drag sticky top-0 z-10 flex h-[52px] items-center gap-3 border-b border-[#f0f0f0] bg-white/90 px-6 backdrop-blur">
        <button onClick={() => nav('/resources/flows')} className="no-drag flex items-center gap-1.5 text-[13px] text-[#636261] hover:text-[#141414]">
          <ArrowLeft size={15} /> TeamFlow
        </button>
        <span className="flex-1" />
        <div className="no-drag flex gap-2">
          <Button variant="ghost" onClick={() => void remove()}>
            <Trash2 size={14} /> {isDraft ? 'Discard' : 'Delete'}
          </Button>
          <Button onClick={() => void save()} disabled={!dirty}>
            {dirty ? 'Save' : 'Saved'}
          </Button>
          <Button variant="primary" onClick={() => setRunOpen(true)} disabled={draft.steps.length === 0}>
            <Play size={14} /> Run
          </Button>
        </div>
      </header>

      <div className="mx-auto grid max-w-[1200px] grid-cols-[minmax(0,1fr)_340px] gap-8 px-8 py-8">
        <div>
          <input
            value={draft.name}
            onChange={(e) => update({ name: e.target.value })}
            placeholder="Name this flow"
            className="w-full bg-transparent text-[22px] font-semibold text-[#141414] outline-none placeholder:text-[#c4c3c1]"
          />
          <textarea
            value={draft.description}
            onChange={(e) => update({ description: e.target.value })}
            placeholder="What is this flow for?"
            rows={2}
            className="mt-1 w-full resize-none bg-transparent text-[13px] text-[#636261] outline-none placeholder:text-[#c4c3c1]"
          />
          {error && (
            <div className="mb-3">
              <ErrorNote>{error}</ErrorNote>
            </div>
          )}

          <div className="mt-4 space-y-3">
            {stages.map((stage, i) => {
              const steps = draft.steps.filter((s) => s.stage === stage)
              return (
                <div key={stage}>
                  {i > 0 && <div className="mx-auto h-4 w-px bg-[#e0e0e0]" />}
                  <div className="rounded-xl border border-[#ececec] bg-[#fafafa] p-3">
                    <div className="mb-2 flex items-center justify-between px-1">
                      <p className="font-mono text-[11px] text-[#8e8c8b]">
                        Stage {i + 1}
                        {steps.length > 1 ? ' · runs together' : ''}
                      </p>
                      <div className="flex items-center gap-1">
                        <button onClick={() => moveStage(stage, -1)} disabled={i === 0} className="rounded p-1 text-[#8e8c8b] hover:bg-white disabled:opacity-30" aria-label="Move stage up">
                          <ChevronUp size={14} />
                        </button>
                        <button onClick={() => moveStage(stage, 1)} disabled={i === stages.length - 1} className="rounded p-1 text-[#8e8c8b] hover:bg-white disabled:opacity-30" aria-label="Move stage down">
                          <ChevronDown size={14} />
                        </button>
                        <button onClick={() => addStep(stage)} className="ml-1 rounded px-1.5 py-0.5 text-[12px] text-[#636261] hover:bg-white">
                          + Parallel step
                        </button>
                      </div>
                    </div>
                    <div className={cx('grid gap-3', steps.length > 1 && 'md:grid-cols-2')}>
                      {steps.map((s) => (
                        <div key={s.id} className="rounded-lg border border-[#ececec] bg-white p-3">
                          <div className="flex items-center gap-2">
                            <input
                              value={s.title}
                              onChange={(e) => setStep(s.id, { title: e.target.value })}
                              placeholder="Step name"
                              className="min-w-0 flex-1 bg-transparent text-[14px] font-medium outline-none placeholder:text-[#c4c3c1]"
                            />
                            <button onClick={() => update({ steps: draft.steps.filter((x) => x.id !== s.id) })} className="rounded p-1 text-[#b5b4b2] hover:text-rose-400" aria-label="Remove step">
                              <Trash2 size={13} />
                            </button>
                          </div>
                          <div className="mt-2 flex items-center gap-2">
                            {byId.get(s.teammateId) && <Avatar avatar={byId.get(s.teammateId)!.avatar} color={byId.get(s.teammateId)!.color} size={22} />}
                            <select
                              value={s.teammateId}
                              onChange={(e) => setStep(s.id, { teammateId: e.target.value })}
                              className="h-8 min-w-0 flex-1 rounded-md border border-[#e6e6e6] bg-white px-2 text-[13px]"
                            >
                              {!byId.get(s.teammateId) && <option value="">Choose a teammate</option>}
                              {(team.some((t) => t.id === s.teammateId) || !byId.get(s.teammateId) ? team : [...team, byId.get(s.teammateId)!]).map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.name} · {t.role}
                                </option>
                              ))}
                            </select>
                          </div>
                          <Textarea
                            value={s.instruction}
                            onChange={(e) => setStep(s.id, { instruction: e.target.value })}
                            rows={3}
                            placeholder="What this teammate should do and hand on."
                            className="mt-2 text-[13px]"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )
            })}
            <button
              onClick={() => addStep((stages.at(-1) ?? 0) + 1)}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#e0e0e0] py-3 text-[13px] text-[#8e8c8b] hover:border-[#cfcfcf] hover:text-[#141414]"
            >
              <Plus size={14} /> Add a stage
            </button>
          </div>
        </div>

        <aside>
          <h3 className="text-[13px] font-semibold text-[#141414]">Runs</h3>
          {(runs.data ?? []).length === 0 && <p className="mt-2 text-[12px] text-[#8e8c8b]">No runs yet. Press Run to start one.</p>}
          <div className="mt-2 space-y-2">
            {(runs.data ?? []).map((r) => {
              const open = openRun === r.id
              return (
                <div key={r.id} className="rounded-lg border border-[#ececec] bg-white">
                  <button onClick={() => setOpenRun(open ? null : r.id)} className="flex w-full items-center gap-2 px-3 py-2.5 text-left">
                    <Badge tone={RUN_TONE[r.status]}>{r.status}</Badge>
                    <span className="min-w-0 flex-1 truncate text-[12px] text-[#636261]">{r.input || 'No input'}</span>
                    <span className="text-[11px] text-[#a3a2a0]">{timeAgo(r.createdAt)}</span>
                  </button>
                  {open && (
                    <div className="border-t border-[#f0f0f0] px-3 py-2.5">
                      <ul className="space-y-1.5">
                        {r.steps.map((rs) => {
                          const step = draft.steps.find((s) => s.id === rs.stepId)
                          const who = byId.get(step?.teammateId ?? '')
                          return (
                            <li key={rs.stepId} className="flex items-center gap-2 text-[12px]">
                              <StepIcon status={rs.status} />
                              <span className="min-w-0 flex-1 truncate">{step?.title ?? 'Removed step'}</span>
                              {rs.conversationId && who && (
                                <button onClick={() => nav(`/teammates/${who.id}?c=${rs.conversationId}`)} className="text-[#8e8c8b] hover:text-[#141414]">
                                  {who.name} →
                                </button>
                              )}
                            </li>
                          )
                        })}
                      </ul>
                      {r.status === 'running' && (
                        <Button size="sm" className="mt-2" onClick={() => void api.cancelFlowRun(r.id)}>
                          Stop run
                        </Button>
                      )}
                      {r.error && <p className="mt-2 text-[12px] text-rose-400">{r.error}</p>}
                      {r.result && <div className="prose-chat mt-2 max-h-80 overflow-y-auto rounded-md bg-[#fafafa] p-2.5 text-[12px]" dangerouslySetInnerHTML={{ __html: renderMarkdown(r.result) }} />}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </aside>
      </div>

      <Modal open={runOpen} onClose={() => setRunOpen(false)} title={`Run “${draft.name || 'this flow'}”`}>
        <p className="mb-2 text-sm text-ink-300">Give this run its input: a topic, a link, a folder, a list. Every step sees it.</p>
        <Textarea value={input} onChange={(e) => setInput(e.target.value)} rows={5} placeholder="e.g. The repo at C:\code\shop, focus on the checkout module" />
        <div className="mt-4 flex justify-end gap-2">
          <Button onClick={() => setRunOpen(false)}>Cancel</Button>
          <Button variant="primary" onClick={() => void run()}>
            <Play size={14} /> {dirty || isDraft ? 'Save and run' : 'Run'}
          </Button>
        </div>
      </Modal>
    </div>
  )
}

