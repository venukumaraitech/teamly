import type OpenAI from 'openai'
import type { Flow, FlowRun, FlowRunStep, FlowStep, Teammate } from '@shared/types'
import type { Agent } from './agent'
import type { Store } from './store'
import { newId, truncate } from './util'

/** How much of an earlier step's output is handed to the next step. */
const HANDOFF_CHARS = 8000

export interface FlowDeps {
  store: Store
  agent: Agent
  /** A NIM client and model for planning flows, or throws a readable error (no key yet). */
  planner: () => { client: OpenAI; model: string }
}

/** Stages in run order, each holding the steps that run at the same time. */
export function stagesOf(steps: FlowStep[]): FlowStep[][] {
  const by = new Map<number, FlowStep[]>()
  for (const s of steps) by.set(s.stage, [...(by.get(s.stage) ?? []), s])
  return [...by.keys()].sort((a, b) => a - b).map((k) => by.get(k)!)
}

/** Renumbers stages 1..n with no gaps, keeping their order. */
export function normaliseStages(steps: FlowStep[]): FlowStep[] {
  const order = [...new Set(steps.map((s) => s.stage))].sort((a, b) => a - b)
  return steps.map((s) => ({ ...s, stage: order.indexOf(s.stage) + 1 }))
}

/** Pulls the first JSON object out of a model reply (models sometimes wrap it in prose or fences). */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/)
  const body = fenced ? fenced[1] : text
  const start = body.indexOf('{')
  const end = body.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('The planner did not return a flow.')
  return JSON.parse(body.slice(start, end + 1))
}

/**
 * TeamFlow: several teammates arranged into a repeatable process.
 * Stages run in order; the steps inside one stage run in parallel. Each step is an ordinary
 * teammate task (its own conversation), given the run's input and every earlier step's result.
 */
export class FlowEngine {
  private cancelled = new Set<string>()

  constructor(private readonly deps: FlowDeps) {}

  save(input: Pick<Flow, 'name' | 'description' | 'steps'> & { id?: string }): Flow {
    const name = input.name.trim()
    if (!name) throw new Error('Give the flow a name.')
    if (input.steps.length === 0) throw new Error('Add at least one step.')
    for (const s of input.steps) {
      if (!this.deps.store.getTeammate(s.teammateId)) throw new Error(`Pick a teammate for "${s.title || 'a step'}".`)
      if (!s.instruction.trim()) throw new Error(`Write what "${s.title || 'each step'}" should do.`)
    }
    const steps = normaliseStages(input.steps.map((s) => ({ ...s, id: s.id || newId(), title: s.title.trim() || 'Step' })))
    return this.deps.store.saveFlow({ ...input, name, steps })
  }

  /** Turns a plain-language request into a draft flow using the team's teammates. Not saved. */
  async plan(request: string): Promise<Pick<Flow, 'name' | 'description' | 'steps'>> {
    const ask = request.trim()
    if (!ask) throw new Error('Describe the process you want.')
    const team = this.deps.store.listTeammates().filter((t) => t.kind !== 'avatar' || t.avatarSetup?.done)
    if (team.length === 0) throw new Error('Hire a teammate first. Flows are made of teammates.')
    const { client, model } = this.deps.planner()
    const roster = team.map((t) => `- id ${t.id}: ${t.name}, ${t.role}`).join('\n')
    const res = await client.chat.completions.create({
      model,
      temperature: 0.2,
      messages: [
        {
          role: 'system',
          content:
            'You design TeamFlows: repeatable processes carried out by AI teammates. ' +
            'Split the request into 2 to 7 concrete steps. Each step is done by exactly one teammate from the roster, picked by role. ' +
            'Steps with the same stage number run at the same time, so give independent steps (for example several reviewers) the same stage. ' +
            'Later stages receive every earlier result. End with a step that combines or checks the work when that helps. ' +
            'Write each instruction as a clear brief to the teammate (what to do, what to hand on). ' +
            'Reply with JSON only: {"name": string, "description": string, "steps": [{"title": string, "teammateId": string, "instruction": string, "stage": number}]}'
        },
        { role: 'user', content: `Roster:\n${roster}\n\nRequest: ${ask}` }
      ]
    })
    const raw = extractJson(res.choices[0]?.message?.content ?? '') as {
      name?: string
      description?: string
      steps?: { title?: string; teammateId?: string; instruction?: string; stage?: number }[]
    }
    const ids = new Set(team.map((t) => t.id))
    const steps: FlowStep[] = (raw.steps ?? [])
      .filter((s) => s.instruction)
      .slice(0, 12)
      .map((s, i) => ({
        id: newId(),
        title: (s.title ?? `Step ${i + 1}`).slice(0, 80),
        teammateId: s.teammateId && ids.has(s.teammateId) ? s.teammateId : bestFit(team, `${s.title} ${s.instruction}`).id,
        instruction: String(s.instruction),
        stage: Number.isFinite(s.stage) ? Number(s.stage) : i + 1
      }))
    if (steps.length === 0) throw new Error('The planner could not split that into steps. Try describing it in more detail.')
    return { name: (raw.name ?? ask).slice(0, 80), description: raw.description ?? ask, steps: normaliseStages(steps) }
  }

  /** Starts a run and returns at once; progress arrives as flowRun events. */
  start(flowId: string, input: string): FlowRun {
    const flow = this.deps.store.getFlow(flowId)
    if (!flow) throw new Error('Flow not found')
    const run = this.deps.store.createFlowRun(
      flow.id,
      input.trim(),
      flow.steps.map((s) => ({ stepId: s.id, status: 'pending', conversationId: null, output: null }))
    )
    this.deps.store.log('flow.started', `TeamFlow "${flow.name}" started`, null, { flowId: flow.id, runId: run.id })
    void this.execute(flow, run.id).catch((e: Error) => {
      this.deps.store.updateFlowRun(run.id, { status: 'failed', error: e.message })
    })
    return run
  }

  cancel(runId: string): void {
    this.cancelled.add(runId)
    const run = this.deps.store.getFlowRun(runId)
    if (run?.status === 'running') {
      this.deps.store.updateFlowRun(runId, {
        status: 'cancelled',
        steps: run.steps.map((s) => (s.status === 'pending' ? { ...s, status: 'skipped' } : s))
      })
    }
  }

  /** Runs a flow to the end and waits for it. Used by tests and the local API. */
  async runToEnd(flowId: string, input: string): Promise<FlowRun> {
    const flow = this.deps.store.getFlow(flowId)
    if (!flow) throw new Error('Flow not found')
    const run = this.deps.store.createFlowRun(
      flow.id,
      input.trim(),
      flow.steps.map((s) => ({ stepId: s.id, status: 'pending', conversationId: null, output: null }))
    )
    await this.execute(flow, run.id)
    return this.deps.store.getFlowRun(run.id)!
  }

  private async execute(flow: Flow, runId: string): Promise<void> {
    const { store, agent } = this.deps
    const done: { step: FlowStep; teammate: Teammate; output: string }[] = []
    const patchStep = (stepId: string, patch: Partial<FlowRunStep>): void => {
      const cur = store.getFlowRun(runId)!
      store.updateFlowRun(runId, { steps: cur.steps.map((s) => (s.stepId === stepId ? { ...s, ...patch } : s)) })
    }
    const input = store.getFlowRun(runId)!.input

    for (const stage of stagesOf(flow.steps)) {
      if (this.cancelled.has(runId)) return
      const results = await Promise.all(
        stage.map(async (step) => {
          const teammate = store.getTeammate(step.teammateId)
          if (!teammate) {
            patchStep(step.id, { status: 'failed', output: 'This step has no teammate (they were removed).' })
            return { ok: false as const, step }
          }
          const conv = store.createConversation(teammate.id, `${flow.name} · ${step.title}`, 'flow')
          patchStep(step.id, { status: 'running', conversationId: conv.id })
          const brief = [
            `You are doing one step of the TeamFlow "${flow.name}".`,
            flow.description && `What the flow is for: ${flow.description}`,
            `Input for this run:\n${input || '(none given)'}`,
            `## Your step: ${step.title}\n${step.instruction}`,
            done.length > 0 &&
              `## Results from earlier steps\n${done.map((d) => `### ${d.step.title} (${d.teammate.name})\n${truncate(d.output, HANDOFF_CHARS)}`).join('\n\n')}`,
            'Do only your step. End with the result the next step needs, written out in full.'
          ]
            .filter(Boolean)
            .join('\n\n')
          const task = await agent.run({ teammateId: teammate.id, conversationId: conv.id, text: brief, source: 'flow', title: `${flow.name}: ${step.title}` })
          const output = task.result ?? task.error ?? ''
          const ok = task.status !== 'failed'
          patchStep(step.id, { status: ok ? 'done' : 'failed', output })
          if (ok) done.push({ step, teammate, output })
          return { ok, step }
        })
      )
      const failed = results.find((r) => !r.ok)
      if (failed) {
        const cur = store.getFlowRun(runId)!
        store.updateFlowRun(runId, {
          status: 'failed',
          error: `"${failed.step.title}" did not finish.`,
          steps: cur.steps.map((s) => (s.status === 'pending' ? { ...s, status: 'skipped' } : s))
        })
        store.log('flow.failed', `TeamFlow "${flow.name}" stopped at "${failed.step.title}"`, null, { flowId: flow.id, runId })
        return
      }
    }
    if (this.cancelled.has(runId)) return
    const last = stagesOf(flow.steps).at(-1) ?? []
    const result = done
      .filter((d) => last.some((s) => s.id === d.step.id))
      .map((d) => (last.length > 1 ? `### ${d.step.title}\n${d.output}` : d.output))
      .join('\n\n')
    store.updateFlowRun(runId, { status: 'done', result })
    store.log('flow.done', `TeamFlow "${flow.name}" finished`, null, { flowId: flow.id, runId })
  }
}

/** The teammate whose role shares the most words with the step, else the first one. */
function bestFit(team: Teammate[], text: string): Teammate {
  const words = new Set(text.toLowerCase().split(/\W+/).filter((w) => w.length > 3))
  let best = team[0]
  let score = -1
  for (const t of team) {
    const s = `${t.role} ${t.name}`.toLowerCase().split(/\W+/).filter((w) => words.has(w)).length
    if (s > score) {
      best = t
      score = s
    }
  }
  return best
}
