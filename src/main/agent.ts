import { EventEmitter } from 'node:events'
import type OpenAI from 'openai'
import type { ChatCompletionMessageParam, ChatCompletionTool } from 'openai/resources/chat/completions'
import { z } from 'zod'
import type { Approval, ChatMessage, Conversation, ConversationSource, Group, Task, Teammate } from '@shared/types'
import { connectorKey, type McpManager } from './mcp'
import type { MemoryBackend } from './memory'
import type { SkillLibrary } from './skills'
import type { Store } from './store'
import { TOOL_MAP, placeholders, type ToolContext } from './tools'
import { parseJson, truncate } from './util'

export const MAX_STEPS = 25
/** Seconds without any output from the model before a run gives up, unless the teammate sets its own. */
const DOC_TOOLS = ['create_presentation', 'create_document', 'create_spreadsheet', 'create_pdf', 'convert_file']
/** Tools that write one whole file per call. */
const MAKE_TOOLS = ['create_presentation', 'create_document', 'create_spreadsheet', 'create_pdf']

/** The file a document tool call writes, normalised so "Deck.pptx" and "./deck.pptx" count as one. */
function targetPath(args: string): { path: string; append: boolean } | null {
  const a = parseJson<{ path?: unknown; append?: unknown }>(args, {})
  if (typeof a?.path !== 'string' || !a.path.trim()) return null
  return { path: a.path.trim().replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase(), append: a.append === true }
}

export const DEFAULT_TIMEOUT_SEC = 90
const HISTORY_LIMIT = 60
const MAX_DELEGATION_DEPTH = 2

/** Only a group's leader gets this tool. It hands a sub-task to a member and waits for the result. */
export const DELEGATE_TOOL = 'delegate_to_teammate'
const REPLAY_TOOL = 'replay_recording'
const delegateSchema = z.object({ teammate: z.string().min(1), task: z.string().min(1) })
const delegateTool: ChatCompletionTool = {
  type: 'function',
  function: {
    name: DELEGATE_TOOL,
    description:
      'Hand a self-contained piece of work to another teammate in your group and wait for their result. Give them everything they need in the task text; they cannot see this conversation.',
    parameters: {
      type: 'object',
      properties: {
        teammate: { type: 'string', description: 'Name of the group member.' },
        task: { type: 'string', description: 'What they should do and what to hand back.' }
      },
      required: ['teammate', 'task'],
      additionalProperties: false
    }
  }
}

/** Every teammate with skills gets these two: skills are listed by name and loaded only when needed. */
const USE_SKILL = 'use_skill'
const READ_SKILL_FILE = 'read_skill_file'
const skillTools: ChatCompletionTool[] = [
  {
    type: 'function',
    function: {
      name: USE_SKILL,
      description: 'Load the full instructions of one of your skills. Do this before starting work the skill covers.',
      parameters: { type: 'object', properties: { name: { type: 'string', description: 'The skill name, exactly as listed.' } }, required: ['name'], additionalProperties: false }
    }
  },
  {
    type: 'function',
    function: {
      name: READ_SKILL_FILE,
      description: 'Read a file bundled with a skill (references, templates, scripts).',
      parameters: {
        type: 'object',
        properties: { skill: { type: 'string', description: 'The skill name.' }, path: { type: 'string', description: 'File path inside the skill, as listed by use_skill.' } },
        required: ['skill', 'path'],
        additionalProperties: false
      }
    }
  }
]
/** A task this long is worth turning into a reusable skill. */
const SELF_EVOLVE_MIN_TOOL_CALLS = 5

export interface AgentDeps {
  store: Store
  skills: SkillLibrary
  mcp: () => McpManager | null
  prefs: () => { responseLanguage: string; selfEvolve: boolean }
  /** Returns a ready NIM client and the model to use, or throws a readable error. */
  llm: (teammate: Teammate) => { client: OpenAI; model: string }
  toolContext: (teammate: Teammate) => ToolContext
  memory: () => MemoryBackend | null
}

export interface RunInput {
  teammateId: string
  conversationId: string
  text: string
  source: ConversationSource
  /** Shown on the dashboard. Defaults to the first line of text. */
  title?: string
  /** How deep in a chain of hand-offs this run is (0 = asked by a person or trigger). */
  depth?: number
}

interface StoredToolCall {
  id: string
  name: string
  arguments: string
}

/**
 * The teammate runtime: a tool-calling loop against NVIDIA NIM (OpenAI-compatible API).
 * Every step is written to the local database first, so the dashboard, chat view and
 * activity log always show what a teammate is doing. Risky tools pause for approval.
 */
export class Agent extends EventEmitter {
  private queues = new Map<string, Promise<unknown>>()

  constructor(private readonly deps: AgentDeps) {
    super()
  }

  /** Runs are queued per conversation so messages in one thread never interleave. */
  run(input: RunInput): Promise<Task> {
    const prev = this.queues.get(input.conversationId) ?? Promise.resolve()
    const next = prev.catch(() => undefined).then(() => this.runNow(input))
    this.queues.set(input.conversationId, next)
    void next.finally(() => {
      if (this.queues.get(input.conversationId) === next) this.queues.delete(input.conversationId)
    })
    return next
  }

  private systemPrompt(t: Teammate, memories: string[], group: Group | null, canDelegate: boolean, available: string[]): string {
    const { store } = this.deps
    const members = group ? group.memberIds.map((id) => store.getTeammate(id)).filter((m): m is Teammate => !!m && m.id !== t.id) : []
    const skills = store.getSkills(t.skillIds)
    const tools = available
    const approval = t.approvalTools.filter((n) => tools.includes(n))
    const mcp = this.deps.mcp()
    const connectors = mcp ? mcp.list().filter((s) => t.tools.includes(connectorKey(s.id)) && mcp.status(s.id).state === 'connected') : []
    const lang = this.deps.prefs().responseLanguage
    const parts = [
      `You are ${t.name}, an AI teammate working for a team through the Teamly desktop app. Your role: ${t.role}.`,
      `Today is ${new Date().toDateString()}.`,
      t.instructions && `## How you work\n${t.instructions}`,
      t.boundaries && `## Boundaries (never cross these)\n${t.boundaries}`,
      skills.length > 0 &&
        `## Skills\nYou have these skills. When a task matches one, call ${USE_SKILL} with its name first and follow it.\n${skills.map((s) => `- ${s.name}: ${s.description || 'no description'}`).join('\n')}`,
      connectors.length > 0 &&
        `## Connectors\nYou can also use tools from these connected services (their tool names start with mcp__): ${connectors.map((c) => c.name).join(', ')}.` +
          (connectors.some((c) => t.approvalTools.includes(connectorKey(c.id))) ? ' Their actions that change things may need approval.' : ''),
      tools.includes(REPLAY_TOOL) &&
        `## Browser recordings\nThe person recorded these browser routines. Replay one with ${REPLAY_TOOL} when a task needs it:\n${(this.deps.toolContext(t).recordings?.() ?? [])
          .map((r) => `- ${r.name}${r.description ? `: ${r.description}` : ''}${placeholders(r).length ? ` (needs: ${placeholders(r).join(', ')})` : ''}`)
          .join('\n')}`,
      this.aboutPerson(t),
      `## Tools\nYou can use these tools: ${tools.join(', ') || 'none'}.` +
        (approval.length
          ? `\nThese actions need a human's approval before they run: ${approval.join(', ')}. When you call one, it is queued for approval and you get a note saying so. Do not call it again; carry on with the rest of the work and tell the person it is waiting for their approval.`
          : ''),
      `Your working folder is ${this.deps.toolContext(t).filesDir}; file paths and commands run relative to it. Use write_file for longer text deliverables such as reports. When you make a file, tell the person its name and that it is in your working folder.` +
        (DOC_TOOLS.some((d) => tools.includes(d))
          ? ` You can make and convert files of any kind: ${[
              tools.includes('create_presentation') && 'create_presentation for PowerPoint',
              tools.includes('create_document') && 'create_document for Word',
              tools.includes('create_spreadsheet') && 'create_spreadsheet for Excel',
              tools.includes('create_pdf') && 'create_pdf for PDF',
              tools.includes('convert_file') && 'convert_file to change a file from one format to another (for example PDF to Word)'
            ]
              .filter(Boolean)
              .join(', ')}, and write_file for everything else. These work without installing anything, so do not write generator scripts for them, even if a skill describes one. Files the person attaches are in uploads/; read_file reads PDF, Word, Excel and PowerPoint as text.`
          : '') +
        (tools.includes('run_command') ? ` Shell commands run in ${process.platform === 'win32' ? 'PowerShell on Windows' : 'sh'}.${t.riskCheck ? ' Risky commands (deleting, admin rights, downloading and running code) wait for a person to approve.' : ''}` : ''),
      group &&
        (canDelegate
          ? `## Your group: ${group.name}\nYou lead this group. ${group.description}\nMembers you can hand work to with ${DELEGATE_TOOL}:\n${members.map((m) => `- ${m.name}: ${m.role}${m.status === 'paused' ? ' (paused)' : ''}`).join('\n') || '- (no other members yet)'}\nSplit work where a member's role fits better, run independent hand-offs, then combine their results into one answer. Do small things yourself.`
          : `## Your group: ${group.name}\nYou are working on a part of a larger task for the group's leader. Do your part and report back clearly.`),
      memories.length > 0 && `## What you remember\n${memories.map((m) => `- ${m}`).join('\n')}`,
      `## Style\nBe direct and concise. Lead with the result. If something failed, say so plainly and say what you need.` +
        (lang && lang !== 'auto' ? `\nAlways reply in ${lang}.` : '\nReply in the language the person wrote in.')
    ]
    return parts.filter(Boolean).join('\n\n')
  }

  /**
   * What the personal avatar learned about the person, for other teammates — only when the
   * person chose to share it with the team. The avatar itself has it in its own instructions.
   */
  private aboutPerson(t: Teammate): string | false {
    if (t.kind === 'avatar') return false
    const avatar = this.deps.store.listTeammates().find((m) => m.kind === 'avatar' && m.avatarSetup?.done && m.avatarSetup.visibility === 'team')
    const profile = avatar?.avatarSetup?.profile
    return !!profile && `## About the person you work for\nTheir personal avatar shared this with the team:\n${truncate(profile, 4000)}`
  }

  private toParams(history: ChatMessage[]): ChatCompletionMessageParam[] {
    const out: ChatCompletionMessageParam[] = []
    for (const m of history) {
      if (m.role === 'user') out.push({ role: 'user', content: m.content })
      else if (m.role === 'assistant') {
        const calls = parseJson<StoredToolCall[]>(m.toolCalls, [])
        out.push(
          calls.length
            ? {
                role: 'assistant',
                content: m.content || null,
                tool_calls: calls.map((c) => ({ id: c.id, type: 'function' as const, function: { name: c.name, arguments: c.arguments } }))
              }
            : { role: 'assistant', content: m.content }
        )
      } else if (m.role === 'tool' && m.toolCallId) out.push({ role: 'tool', tool_call_id: m.toolCallId, content: m.content })
    }
    // Drop a leading orphan tool result if history was cut mid-exchange.
    while (out.length && (out[0].role === 'tool' || out[0].role === 'assistant')) out.shift()
    return out
  }

  private async runNow(input: RunInput): Promise<Task> {
    const { store } = this.deps
    const teammate = store.getTeammate(input.teammateId)
    if (!teammate) throw new Error('Teammate not found')
    const conversation = store.getConversation(input.conversationId)
    if (!conversation) throw new Error('Conversation not found')
    const group = conversation.groupId ? store.getGroup(conversation.groupId) : null
    const depth = input.depth ?? 0
    const canDelegate = !!group && group.leaderId === teammate.id && depth < MAX_DELEGATION_DEPTH

    store.addMessage({ conversationId: conversation.id, role: 'user', content: input.text })
    const task = store.createTask(teammate.id, conversation.id, truncate(input.title ?? input.text.split('\n')[0], 120), input.source, group?.id ?? null)
    if (teammate.status === 'paused') {
      const msg = `${teammate.name} is paused. Resume them to hand over work.`
      store.addMessage({ conversationId: conversation.id, role: 'assistant', content: msg })
      this.emit('reply', conversation, msg)
      return store.updateTask(task.id, { status: 'failed', error: msg })
    }
    store.setTeammateStatus(teammate.id, 'working')
    store.log('task.started', `${teammate.name} started: ${task.title}`, teammate.id, { taskId: task.id, source: input.source })

    let approvalsQueued = 0
    try {
      const { client, model } = this.deps.llm(teammate)
      const memory = this.deps.memory()
      let memories: string[] = []
      if (memory) {
        try {
          memories = (await memory.search(teammate.id, input.text, 6)).map((m) => m.memory).filter(Boolean)
          if (group) memories.push(...(await memory.search(group.id, input.text, 4)).map((m) => m.memory).filter(Boolean))
        } catch (err) {
          store.log('memory.error', `Memory search failed: ${(err as Error).message}`, teammate.id)
        }
      }
      const ctx = this.deps.toolContext(teammate)
      // Slack and GitHub tools are offered only once those services are connected; Teamly's own chat needs neither.
      const toolNames = teammate.tools.filter((n) => {
        const d = TOOL_MAP.get(n)
        if (!d) return false
        if (d.group === 'Slack') return !!ctx.slackPost
        if (d.group === 'GitHub') return !!ctx.github()
        return true
      })
      // Every teammate may replay the person's browser recordings once there are any.
      if (ctx.replay && (ctx.recordings?.() ?? []).length && !toolNames.includes(REPLAY_TOOL)) toolNames.push(REPLAY_TOOL)
      const tools: ChatCompletionTool[] = toolNames.map((n) => {
        const d = TOOL_MAP.get(n)!
        return { type: 'function', function: { name: d.name, description: d.description, parameters: d.parameters } }
      })
      if (canDelegate) tools.push(delegateTool)
      if (teammate.skillIds.length) tools.push(...skillTools)
      for (const m of this.deps.mcp()?.toolsFor(teammate) ?? []) tools.push({ type: 'function', function: m })
      let finalText = ''
      let toolCallCount = 0
      const fileWrites = new Map<string, number>()

      for (let step = 0; step < MAX_STEPS; step++) {
        const history = store.listMessages(conversation.id).slice(-HISTORY_LIMIT)
        const messages: ChatCompletionMessageParam[] = [
          { role: 'system', content: this.systemPrompt(teammate, memories, group, canDelegate, toolNames) },
          ...this.toParams(history)
        ]
        const opts = teammate.modelOptions
        const limitMs = (opts?.timeoutSec ?? DEFAULT_TIMEOUT_SEC) * 1000
        const abort = new AbortController()
        let timedOut = false
        // Gives up when the model sends nothing at all for the time limit (busy endpoint or a stuck request).
        let idle = setTimeout(() => ((timedOut = true), abort.abort()), limitMs)
        const alive = (): void => {
          clearTimeout(idle)
          idle = setTimeout(() => ((timedOut = true), abort.abort()), limitMs)
        }
        store.emit({ type: 'thinking', conversationId: conversation.id, phase: 'waiting' })
        const stream = client.chat.completions.stream(
          {
            model,
            messages,
            ...(tools.length ? { tools } : {}),
            max_tokens: opts?.maxTokens ?? 8192,
            ...(opts?.temperature != null ? { temperature: opts.temperature } : {})
          },
          { signal: abort.signal }
        )
        // Words are sent to the window in 50 ms batches: one message per token made long replies stutter.
        let words = ''
        let thoughts = ''
        let flushTimer: ReturnType<typeof setTimeout> | null = null
        const flush = (): void => {
          flushTimer = null
          if (thoughts) store.emit({ type: 'thinking', conversationId: conversation.id, phase: 'thinking', text: thoughts })
          if (words) store.emit({ type: 'delta', conversationId: conversation.id, text: words })
          words = thoughts = ''
        }
        const later = (): void => void (flushTimer ??= setTimeout(flush, 50))
        stream.on('chunk', (chunk) => {
          alive()
          // Reasoning models think before they answer; show that instead of a silent wait.
          const d = chunk.choices?.[0]?.delta as { reasoning_content?: string; reasoning?: string } | undefined
          const thought = d?.reasoning_content ?? d?.reasoning
          if (thought) (thoughts += thought), later()
        })
        stream.on('content.delta', ({ delta }) => {
          if (delta) (words += delta), later()
        })
        let completion: Awaited<ReturnType<typeof stream.finalChatCompletion>>
        try {
          completion = await stream.finalChatCompletion()
        } catch (err) {
          if (timedOut)
            throw new Error(
              `${model.split('/').pop()} sent nothing for ${limitMs / 1000} seconds, so I stopped waiting. NVIDIA's free endpoint is probably busy. Try again, or give ${teammate.name} a faster model in Configuration.`
            )
          throw err
        } finally {
          clearTimeout(idle)
          if (flushTimer) clearTimeout(flushTimer)
          flush()
        }
        const choice = completion.choices[0]
        const msg = choice?.message
        const content = msg?.content ?? ''
        const calls = (msg?.tool_calls ?? []).filter((c) => c.type === 'function')

        if (calls.length === 0) {
          finalText = content.trim() || '(no reply)'
          store.addMessage({ conversationId: conversation.id, role: 'assistant', content: finalText })
          break
        }

        const stored: StoredToolCall[] = calls.map((c) => ({ id: c.id, name: c.function.name, arguments: c.function.arguments || '{}' }))
        store.addMessage({ conversationId: conversation.id, role: 'assistant', content, toolCalls: JSON.stringify(stored) })

        // Hand-offs to different teammates run in parallel; everything else runs in order.
        const results = await Promise.all(
          stored.map((call) =>
            call.name === DELEGATE_TOOL && canDelegate
              ? this.delegate(group!, teammate, call, depth)
              : null
          )
        )
        toolCallCount += stored.length
        for (let n = 0; n < stored.length; n++) {
          const call = stored[n]
          store.emit({ type: 'thinking', conversationId: conversation.id, phase: 'tool', text: call.name })
          // Small models sometimes rebuild the same file again and again. Each document tool writes the whole
          // file, so after two good writes to one path in a task, the next is refused and the teammate is told to report.
          const target = MAKE_TOOLS.includes(call.name) ? targetPath(call.arguments) : null
          const made = target ? (fileWrites.get(target.path) ?? 0) : 0
          const result =
            target && made >= 2
              ? { text: `Not run: you already made ${target.path} ${made} times in this task and it is saved. Stop making it again. Reply to the person now: tell them the file is ready and what is in it.`, queued: false }
              : results[n] ?? (await this.handleToolCall(teammate, conversation, task, ctx, call, choice.finish_reason === 'length'))
          if (target && !result.text.startsWith('Error') && !result.text.startsWith('Not run')) fileWrites.set(target.path, made + (target.append ? 0 : 1))
          if (result.queued) approvalsQueued++
          store.addMessage({ conversationId: conversation.id, role: 'tool', content: result.text, toolName: call.name, toolCallId: call.id })
        }

        if (step === MAX_STEPS - 1) {
          finalText = `I stopped after ${MAX_STEPS} steps without finishing. Tell me how you'd like me to continue.`
          store.addMessage({ conversationId: conversation.id, role: 'assistant', content: finalText })
        }
      }

      const done = store.updateTask(task.id, { status: approvalsQueued ? 'waiting_approval' : 'done', result: finalText })
      store.setTeammateStatus(teammate.id, approvalsQueued ? 'waiting' : 'idle')
      store.log('task.finished', `${teammate.name} finished: ${task.title}`, teammate.id, { taskId: task.id })
      this.emit('reply', conversation, finalText)
      if (memory) void this.learn(memory, group && depth === 0 ? group.id : teammate.id, teammate, input.text, finalText)
      if (!approvalsQueued && toolCallCount >= SELF_EVOLVE_MIN_TOOL_CALLS && this.deps.prefs().selfEvolve && !input.text.startsWith('[Approval update]'))
        void this.evolve(teammate, conversation.id)
      return done
    } catch (err) {
      const message = (err as Error).message || String(err)
      store.addMessage({ conversationId: conversation.id, role: 'assistant', content: `Something went wrong: ${message}` })
      const failed = store.updateTask(task.id, { status: 'failed', error: message })
      store.setTeammateStatus(teammate.id, 'idle')
      store.log('task.failed', `${teammate.name} failed: ${task.title} (${message})`, teammate.id, { taskId: task.id })
      this.emit('reply', conversation, `Something went wrong: ${message}`)
      return failed
    }
  }

  /** Runs a member's part of a group task in its own conversation and returns their answer to the leader. */
  private async delegate(group: Group, leader: Teammate, call: StoredToolCall, depth: number): Promise<{ text: string; queued: boolean }> {
    const { store } = this.deps
    let parsed: z.infer<typeof delegateSchema>
    try {
      parsed = delegateSchema.parse(JSON.parse(call.arguments || '{}'))
    } catch {
      return { text: 'Error: give a teammate name and a task.', queued: false }
    }
    const member = group.memberIds
      .map((id) => store.getTeammate(id))
      .find((m) => m && m.id !== leader.id && m.name.toLowerCase() === parsed.teammate.trim().toLowerCase())
    if (!member) return { text: `Error: "${parsed.teammate}" is not a member of ${group.name}.`, queued: false }
    const conv = store.createConversation(member.id, `From ${leader.name}: ${truncate(parsed.task, 50)}`, 'group', null, group.id)
    store.log('group.handoff', `${leader.name} handed work to ${member.name}: ${truncate(parsed.task, 80)}`, leader.id, { groupId: group.id })
    const result = await this.run({
      teammateId: member.id,
      conversationId: conv.id,
      text: `${leader.name} (leader of ${group.name}) asks:\n${parsed.task}`,
      source: 'group',
      depth: depth + 1
    })
    if (result.status === 'failed') return { text: `${member.name} could not finish: ${result.error}`, queued: false }
    const note = result.status === 'waiting_approval' ? ' (Some of their actions are waiting for human approval.)' : ''
    return { text: `${member.name} replied:${note}\n${result.result ?? ''}`, queued: false }
  }

  /** Validates and runs one tool call, or queues it for approval. */
  private async handleToolCall(
    teammate: Teammate,
    conversation: Conversation,
    task: Task,
    ctx: ToolContext,
    call: StoredToolCall,
    truncated: boolean
  ): Promise<{ text: string; queued: boolean }> {
    const { store } = this.deps
    if (truncated) return { text: 'Error: your tool call was cut off. Send it again with shorter input.', queued: false }
    let raw: unknown
    try {
      raw = JSON.parse(call.arguments || '{}')
    } catch {
      return { text: 'Error: the tool arguments were not valid JSON. Try again.', queued: false }
    }
    if (call.name === USE_SKILL || call.name === READ_SKILL_FILE) return { text: this.skillCall(teammate, call.name, raw), queued: false }

    const queue = (summary: string, input: unknown): { text: string; queued: boolean } => {
      const approval = store.createApproval({
        teammateId: teammate.id,
        taskId: task.id,
        conversationId: conversation.id,
        toolName: call.name,
        toolInput: JSON.stringify(input),
        summary
      })
      store.log('approval.requested', `${teammate.name} asks to: ${approval.summary}`, teammate.id, { approvalId: approval.id })
      return { text: `Queued for human approval (request ${approval.id.slice(0, 8)}). It will run only if a person approves it.`, queued: true }
    }

    if (call.name.startsWith('mcp__')) {
      const mcp = this.deps.mcp()
      const hit = mcp?.lookup(call.name)
      if (!mcp || !hit || !teammate.tools.includes(connectorKey(hit.serverId))) return { text: `Error: tool "${call.name}" is not available to you.`, queued: false }
      const args = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
      const summary = `${hit.serverName}: ${hit.tool.name} ${truncate(JSON.stringify(args), 120)}`
      if (teammate.approvalTools.includes(connectorKey(hit.serverId)) && !hit.tool.readOnly) return queue(summary, args)
      try {
        const out = await mcp.call(hit.serverId, hit.tool.name, args)
        store.log('tool', `${teammate.name} used ${summary}`, teammate.id)
        return { text: truncate(out, 60_000), queued: false }
      } catch (err) {
        store.log('tool.error', `${hit.serverName}: ${hit.tool.name} failed: ${(err as Error).message}`, teammate.id)
        return { text: `Error: ${(err as Error).message}`, queued: false }
      }
    }

    const def = TOOL_MAP.get(call.name)
    const autoReplay = call.name === REPLAY_TOOL && !!ctx.replay && (ctx.recordings?.() ?? []).length > 0
    if (!def || (!teammate.tools.includes(call.name) && !autoReplay)) return { text: `Error: tool "${call.name}" is not available to you.`, queued: false }
    const parsed = def.schema.safeParse(raw)
    if (!parsed.success) {
      const why = parsed.error.issues.slice(0, 6).map((i) => `${i.path.join('.') || 'arguments'}: ${i.message}`).join('; ')
      this.deps.store.log('tool.error', `${call.name} got invalid arguments: ${truncate(why, 300)}`, teammate.id)
      return { text: `Error: invalid arguments: ${why}. Fix just those fields and call ${call.name} once more with everything else unchanged.`, queued: false }
    }

    const risk = teammate.riskCheck ? def.riskReason?.(parsed.data, ctx) ?? null : null
    if (teammate.approvalTools.includes(call.name) || risk) {
      return queue(risk ? `${def.summarize(parsed.data)} (risky: ${risk})` : def.summarize(parsed.data), parsed.data)
    }
    try {
      const out = await def.run(ctx, parsed.data)
      store.log('tool', `${teammate.name} used ${call.name}: ${def.summarize(parsed.data)}`, teammate.id)
      return { text: truncate(out, 60_000), queued: false }
    } catch (err) {
      store.log('tool.error', `${call.name} failed: ${(err as Error).message}`, teammate.id)
      return { text: `Error: ${(err as Error).message}`, queued: false }
    }
  }

  /** Approves or rejects a queued action. Approved actions run now, then the teammate follows up. */
  async decide(approvalId: string, approve: boolean, note?: string): Promise<Approval> {
    const { store } = this.deps
    const approval = store.getApproval(approvalId)
    if (!approval) throw new Error('Approval not found')
    if (approval.status !== 'pending') return approval
    const teammate = store.getTeammate(approval.teammateId)
    if (!teammate) throw new Error('Teammate not found')

    let decided: Approval
    let followUp: string
    if (!approve) {
      decided = store.decideApproval(approvalId, 'rejected', note ?? null)
      store.log('approval.rejected', `Rejected: ${approval.summary}`, teammate.id)
      followUp = `[Approval update] A person rejected your request to ${approval.summary}.${note ? ` Their note: ${note}` : ''} Do not try it again unless asked. Briefly acknowledge.`
    } else {
      const def = TOOL_MAP.get(approval.toolName)
      let result: string
      try {
        if (approval.toolName.startsWith('mcp__')) {
          const mcp = this.deps.mcp()
          const hit = mcp?.lookup(approval.toolName)
          if (!mcp || !hit) throw new Error('That connector is no longer connected.')
          result = await mcp.call(hit.serverId, hit.tool.name, JSON.parse(approval.toolInput) as Record<string, unknown>)
        } else {
          if (!def) throw new Error(`Unknown tool ${approval.toolName}`)
          result = await def.run(this.deps.toolContext(teammate), def.schema.parse(JSON.parse(approval.toolInput)))
        }
        store.log('approval.approved', `Approved and ran: ${approval.summary}`, teammate.id)
      } catch (err) {
        result = `Error: ${(err as Error).message}`
        store.log('tool.error', `Approved action failed: ${approval.summary} (${(err as Error).message})`, teammate.id)
      }
      decided = store.decideApproval(approvalId, 'approved', result)
      followUp = `[Approval update] A person approved your request to ${approval.summary}. It ran with this result:\n${truncate(result, 8000)}\nContinue the task if anything is left, otherwise report the outcome briefly.`
    }

    if (approval.taskId) {
      const pendingLeft = store.listApprovals('pending').filter((a) => a.taskId === approval.taskId).length
      const t = store.getTask(approval.taskId)
      if (t && t.status === 'waiting_approval' && pendingLeft === 0) store.updateTask(t.id, { status: 'done' })
    }
    const conv = store.getConversation(approval.conversationId)
    if (conv) void this.run({ teammateId: teammate.id, conversationId: conv.id, text: followUp, source: conv.source, title: `Follow-up: ${approval.summary}` })
    return decided
  }

  /** use_skill and read_skill_file: only the teammate's own skills, matched by name. */
  private skillCall(teammate: Teammate, name: string, raw: unknown): string {
    const args = (raw ?? {}) as { name?: string; skill?: string; path?: string }
    const wanted = (args.name ?? args.skill ?? '').trim().toLowerCase()
    const skill = this.deps.store.getSkills(teammate.skillIds).find((s) => s.name.toLowerCase() === wanted)
    if (!skill) return `Error: you have no skill called "${args.name ?? args.skill ?? ''}".`
    try {
      if (name === USE_SKILL) {
        this.deps.store.log('skill.used', `${teammate.name} used the skill "${skill.name}"`, teammate.id)
        return truncate(this.deps.skills.load(skill), 60_000)
      }
      return truncate(this.deps.skills.readFile(skill, args.path ?? ''), 60_000)
    } catch (err) {
      return `Error: ${(err as Error).message}`
    }
  }

  /**
   * Self-evolving skills: after a long, successful task the teammate looks back at what it did.
   * If the procedure is reusable, it becomes (or updates) a skill the teammate keeps.
   */
  private async evolve(teammate: Teammate, conversationId: string): Promise<void> {
    const { store } = this.deps
    try {
      const { client, model } = this.deps.llm(teammate)
      const transcript = store
        .listMessages(conversationId)
        .slice(-40)
        .map((m) => (m.role === 'tool' ? `[tool ${m.toolName}] ${truncate(m.content, 400)}` : `[${m.role}] ${truncate(m.content || (m.toolCalls ?? ''), 800)}`))
        .join('\n')
      const own = store.getSkills(teammate.skillIds).filter((s) => s.source === `learned:${teammate.id}`)
      const res = await client.chat.completions.create({
        model,
        max_tokens: 2000,
        messages: [
          {
            role: 'system',
            content:
              'You review a finished task by an AI teammate and decide whether it taught a reusable procedure worth saving as a skill. ' +
              'Only save procedures likely to recur (a repeatable workflow, checklist or method), never one-off facts. ' +
              'Answer with JSON only: {"save": false} or {"save": true, "update": "<existing skill name or empty>", "name": "kebab-case-name", "description": "When to use it, one sentence", "instructions": "Markdown steps"}.'
          },
          {
            role: 'user',
            content: `Teammate: ${teammate.name} (${teammate.role})
Skills it already learned: ${own.map((s) => s.name).join(', ') || 'none'}

Transcript:
${transcript}`
          }
        ]
      })
      const text = res.choices[0]?.message?.content ?? ''
      const json = /\{[\s\S]*\}/.exec(text)?.[0]
      if (!json) return
      const out = JSON.parse(json) as { save?: boolean; update?: string; name?: string; description?: string; instructions?: string }
      if (!out.save || !out.name || !out.instructions) return
      const existing = own.find((s) => s.name.toLowerCase() === (out.update || out.name || '').toLowerCase())
      const skill = store.upsertSkill({
        id: existing?.id,
        name: out.name,
        description: out.description ?? '',
        instructions: out.instructions,
        builtin: false,
        source: `learned:${teammate.id}`
      })
      const fresh = store.getTeammate(teammate.id)
      if (fresh && !fresh.skillIds.includes(skill.id)) store.updateTeammate(fresh.id, { skillIds: [...fresh.skillIds, skill.id] })
      store.log('skill.learned', `${teammate.name} ${existing ? 'improved' : 'learned'} a skill: ${skill.name}`, teammate.id, { skillId: skill.id })
    } catch (err) {
      store.log('skill.error', `Learning a skill failed: ${(err as Error).message}`, teammate.id)
    }
  }

  /** After each task, hand the exchange to Mem0 so the teammate keeps what matters. */
  private async learn(memory: MemoryBackend, scopeId: string, teammate: Teammate, userText: string, reply: string): Promise<void> {
    if (userText.startsWith('[Approval update]')) return
    try {
      const items = await memory.add(
        scopeId,
        [
          { role: 'user', content: userText },
          { role: 'assistant', content: reply }
        ],
        { infer: true }
      )
      if (items.length) this.deps.store.log('memory.learned', `${teammate.name} learned ${items.length} thing(s)`, teammate.id)
    } catch (err) {
      this.deps.store.log('memory.error', `Saving memory failed: ${(err as Error).message}`, teammate.id)
    }
  }
}
