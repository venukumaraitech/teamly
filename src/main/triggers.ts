import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { timingSafeEqual } from 'node:crypto'
import cron, { type ScheduledTask } from 'node-cron'
import type { Trigger } from '@shared/types'
import type { Agent } from './agent'
import type { Store } from './store'
import { truncate } from './util'

/** Starts a fresh conversation for a trigger firing and hands it to the teammate. */
export async function fireTrigger(store: Store, agent: Agent, trigger: Trigger, payload?: string): Promise<string> {
  const teammate = store.getTeammate(trigger.teammateId)
  if (!teammate) throw new Error('Teammate not found')
  const conv = store.createConversation(teammate.id, `${trigger.name} · ${new Date().toLocaleString()}`, 'trigger')
  store.markTriggerRun(trigger.id)
  store.log('trigger.fired', `Trigger "${trigger.name}" woke ${teammate.name}`, teammate.id, { triggerId: trigger.id })
  const text = payload ? `${trigger.prompt}\n\nEvent payload:\n${truncate(payload, 20_000)}` : trigger.prompt
  void agent.run({ teammateId: teammate.id, conversationId: conv.id, text, source: 'trigger', title: trigger.name })
  return conv.id
}

/** Runs schedule triggers with cron while Teamly is open (or in the tray). */
export class Scheduler {
  private jobs = new Map<string, ScheduledTask>()

  constructor(
    private readonly store: Store,
    private readonly agent: Agent
  ) {}

  static validate(expr: string): boolean {
    return cron.validate(expr)
  }

  reload(): void {
    for (const job of this.jobs.values()) void job.stop()
    this.jobs.clear()
    for (const t of this.store.listTriggers()) {
      if (t.kind !== 'schedule' || !t.enabled || !t.schedule || !cron.validate(t.schedule)) continue
      const job = cron.schedule(t.schedule, () => {
        const fresh = this.store.getTrigger(t.id)
        if (fresh?.enabled && this.store.getTeammate(fresh.teammateId)?.status !== 'paused') void fireTrigger(this.store, this.agent, fresh).catch(() => undefined)
      })
      this.jobs.set(t.id, job)
    }
  }

  stop(): void {
    for (const job of this.jobs.values()) void job.stop()
    this.jobs.clear()
  }
}

const safeEqual = (a: string, b: string): boolean => {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

function readBody(req: IncomingMessage, limit = 1_000_000): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks: Buffer[] = []
    req.on('data', (c: Buffer) => {
      size += c.length
      if (size > limit) {
        reject(new Error('Body too large'))
        req.destroy()
      } else chunks.push(c)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

const send = (res: ServerResponse, status: number, body: unknown): void => {
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(JSON.stringify(body))
}

/**
 * Local API and webhook server, bound to 127.0.0.1 only.
 *   POST /hooks/:triggerId?token=...           fire a webhook trigger (body is passed to the teammate)
 *   POST /api/teammates/:nameOrId/tasks        { "text": "..." }  with  Authorization: Bearer <API token>
 *   GET  /api/tasks/:id                        task status and result (same auth)
 */
export class LocalApi {
  private server: Server | null = null

  constructor(
    private readonly store: Store,
    private readonly agent: Agent,
    private readonly apiToken: () => string | null
  ) {}

  handler = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    try {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      const parts = url.pathname.split('/').filter(Boolean)

      if (req.method === 'POST' && parts[0] === 'hooks' && parts[1]) {
        const trigger = this.store.getTrigger(parts[1])
        const token = url.searchParams.get('token') ?? req.headers['x-teamly-token']?.toString() ?? ''
        if (!trigger || trigger.kind !== 'webhook' || !trigger.token || !safeEqual(token, trigger.token)) return send(res, 404, { error: 'not found' })
        if (!trigger.enabled) return send(res, 409, { error: 'trigger is paused' })
        const body = await readBody(req)
        const conversationId = await fireTrigger(this.store, this.agent, trigger, body)
        return send(res, 202, { ok: true, conversationId })
      }

      if (parts[0] === 'api') {
        const expected = this.apiToken()
        const auth = req.headers.authorization?.replace(/^Bearer\s+/i, '') ?? ''
        if (!expected || !safeEqual(auth, expected)) return send(res, 401, { error: 'unauthorized' })

        if (req.method === 'POST' && parts[1] === 'teammates' && parts[2] && parts[3] === 'tasks') {
          const name = decodeURIComponent(parts[2])
          const teammate = this.store.getTeammate(name) ?? this.store.findTeammateByName(name)
          if (!teammate) return send(res, 404, { error: 'teammate not found' })
          const body = JSON.parse((await readBody(req)) || '{}') as { text?: string }
          if (!body.text) return send(res, 400, { error: 'text is required' })
          const conv = this.store.createConversation(teammate.id, truncate(body.text, 60), 'api')
          const task = await new Promise<string>((resolve) => {
            const onEvent = (e: { type: string; task?: { id: string; conversationId: string } }): void => {
              if (e.type === 'task' && e.task?.conversationId === conv.id) {
                this.store.events.off('event', onEvent)
                resolve(e.task.id)
              }
            }
            this.store.events.on('event', onEvent)
            void this.agent.run({ teammateId: teammate.id, conversationId: conv.id, text: body.text!, source: 'api' })
          })
          return send(res, 202, { taskId: task, conversationId: conv.id })
        }

        if (req.method === 'GET' && parts[1] === 'tasks' && parts[2]) {
          const task = this.store.getTask(parts[2])
          return task ? send(res, 200, task) : send(res, 404, { error: 'not found' })
        }
      }
      send(res, 404, { error: 'not found' })
    } catch (err) {
      send(res, 500, { error: (err as Error).message })
    }
  }

  listen(port: number): Promise<void> {
    this.close()
    return new Promise((resolve, reject) => {
      const server = createServer((req, res) => void this.handler(req, res))
      server.once('error', reject)
      server.listen(port, '127.0.0.1', () => {
        this.server = server
        resolve()
      })
    })
  }

  close(): void {
    this.server?.close()
    this.server = null
  }
}
