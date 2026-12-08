import { EventEmitter } from 'node:events'
import type OpenAI from 'openai'
import type { ChatCompletionMessageParam, ChatCompletionTool } from 'openai/resources/chat/completions'
import { z } from 'zod'
import type { Approval, ChatMessage, Conversation, ConversationSource, Group, Task, Teammate } from '@shared/types'
import type { MemoryBackend } from './memory'
import type { Store } from './store'
import { TOOL_MAP, type ToolContext } from './tools'
import { parseJson, truncate } from './util'

export const MAX_STEPS = 25
const HISTORY_LIMIT = 60
const MAX_DELEGATION_DEPTH = 2

/** Only a group's leader gets this tool. It hands a sub-task to a member and waits for the result. */
export const DELEGATE_TOOL = 'delegate_to_teammate'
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

export interface AgentDeps {
  store: Store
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

  private systemPrompt(t: Teammate, memories: string[], group: Group | null, canDelegate: boolean): string {
    const { store } = this.deps
    const members = group ? group.memberIds.map((id) => store.getTeammate(id)).filter((m): m is Teammate => !!m && m.id !== t.id) : []
    const skills = store.getSkills(t.skillIds)
    const tools = t.tools.filter((n) => TOOL_MAP.has(n))
    const approval = t.approvalTools.filter((n) => tools.includes(n))
    const parts = [
      `You are ${t.name}, an AI teammate working for a team through the Teamly desktop app. Your role: ${t.role}.`,
      `Today is ${new Date().toDateString()}.`,
      t.instructions && `## How you work\n${t.instructions}`,
      t.boundaries && `## Boundaries (never cross these)\n${t.boundaries}`,
      skills.length > 0 && `## Skills\n${skills.map((s) => `### ${s.name}\n${s.instructions}`).join('\n\n')}`,
      `## Tools\nYou can use these tools: ${tools.join(', ') || 'none'}.` +
        (approval.length
          ? `\nThese actions need a human's approval before they run: ${approval.join(', ')}. When you call one, it is queued for approval and you get a note saying so. Do not call it again; carry on with the rest of the work and tell the person it is waiting for their approval.`
          : ''),
      `Your working folder holds your files; file paths are relative to it. Use write_file for longer deliverables such as reports.`,
      group &&
        (canDelegate
          ? `## Your group: ${group.name}\nYou lead this group. ${group.description}\nMembers you can hand work to with ${DELEGATE_TOOL}:\n${members.map((m) => `- ${m.name}: ${m.role}${m.status === 'paused' ? ' (paused)' : ''}`).join('\n') || '- (no other members yet)'}\nSplit work where a member's role fits better, run independent hand-offs, then combine their results into one answer. Do small things yourself.`
          : `## Your group: ${group.name}\nYou are working on a part of a larger task for the group's leader. Do your part and report back clearly.`),
      memories.length > 0 && `## What you remember\n${memories.map((m) => `- ${m}`).join('\n')}`,
      `## Style\nBe direct and concise. Lead with the result. If something failed, say so plainly and say what you need.`
    ]
    return parts.filter(Boolean).join('\n\n')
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
      const toolNames = teammate.tools.filter((n) => TOOL_MAP.has(n))
      const tools: ChatCompletionTool[] = toolNames.map((n) => {
        const d = TOOL_MAP.get(n)!
        return { type: 'function', function: { name: d.name, description: d.description, parameters: d.parameters } }
      })
      if (canDelegate) tools.push(delegateTool)
      const ctx = this.deps.toolContext(teammate)
      let finalText = ''

      for (let step = 0; step < MAX_STEPS; step++) {
        const history = store.listMessages(conversation.id).slice(-HISTORY_LIMIT)
        const messages: ChatCompletionMessageParam[] = [
          { role: 'system', content: this.systemPrompt(teammate, memories, group, canDelegate) },
          ...this.toParams(history)
        ]
        const stream = client.chat.completions.stream({
          model,
          messages,
          ...(tools.length ? { tools } : {}),
          max_tokens: 8192
        })
        stream.on('content.delta', ({ delta }) => {
          if (delta) store.emit({ type: 'delta', conversationId: conversation.id, text: delta })
        })
        const completion = await stream.finalChatCompletion()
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
        for (let n = 0; n < stored.length; n++) {
          const call = stored[n]
          const result = results[n] ?? (await this.handleToolCall(teammate, conversation, task, ctx, call, choice.finish_reason === 'length'))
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
    const def = TOOL_MAP.get(call.name)
    if (!def || !teammate.tools.includes(call.name)) return { text: `Error: tool "${call.name}" is not available to you.`, queued: false }
    if (truncated) return { text: 'Error: your tool call was cut off. Send it again with shorter input.', queued: false }
    let raw: unknown
    try {
      raw = JSON.parse(call.arguments || '{}')
    } catch {
      return { text: 'Error: the tool arguments were not valid JSON. Try again.', queued: false }
    }
    const parsed = def.schema.safeParse(raw)
    if (!parsed.success) return { text: `Error: invalid arguments: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`, queued: false }

    if (teammate.approvalTools.includes(call.name)) {
      const approval = store.createApproval({
        teammateId: teammate.id,
        taskId: task.id,
        conversationId: conversation.id,
        toolName: call.name,
        toolInput: JSON.stringify(parsed.data),
        summary: def.summarize(parsed.data)
      })
      store.log('approval.requested', `${teammate.name} asks to: ${approval.summary}`, teammate.id, { approvalId: approval.id })
      return { text: `Queued for human approval (request ${approval.id.slice(0, 8)}). It will run only if a person approves it.`, queued: true }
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
        if (!def) throw new Error(`Unknown tool ${approval.toolName}`)
        result = await def.run(this.deps.toolContext(teammate), def.schema.parse(JSON.parse(approval.toolInput)))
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
