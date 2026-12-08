import type { Conversation, Teammate } from '@shared/types'
import type { Agent } from './agent'
import type { Store } from './store'

type BoltApp = import('@slack/bolt').App

/** Picks the teammate a Slack message is for: "<@bot> ada, do X" goes to Ada; otherwise the first teammate. */
export function routeSlackText(text: string, teammates: Teammate[]): { teammate: Teammate | null; text: string } {
  const clean = text.replace(/<@[A-Z0-9]+>/g, '').trim()
  const m = clean.match(/^([\p{L}\p{N}_-]+)[,:]?\s+([\s\S]*)$/u)
  if (m) {
    const hit = teammates.find((t) => t.name.toLowerCase() === m[1].toLowerCase())
    if (hit) return { teammate: hit, text: m[2].trim() }
  }
  return { teammate: teammates[0] ?? null, text: clean }
}

/**
 * Slack connector in Socket Mode, so it works from a desktop app with no public URL.
 * Mention the Teamly bot in a channel (optionally with a teammate's name) or DM it.
 * The teammate reads the thread for context and replies in the thread.
 */
export class SlackService {
  private app: BoltApp | null = null
  private botUserId: string | null = null

  constructor(
    private readonly store: Store,
    private readonly agent: Agent,
    private readonly onStatus: (status: 'off' | 'connecting' | 'connected' | 'error', error?: string) => void
  ) {
    agent.on('reply', (conv: Conversation, text: string) => void this.deliver(conv, text))
  }

  get connected(): boolean {
    return !!this.app
  }

  async start(botToken: string, appToken: string): Promise<void> {
    await this.stop()
    this.onStatus('connecting')
    try {
      const { App, LogLevel } = await import('@slack/bolt')
      const app = new App({ token: botToken, appToken, socketMode: true, logLevel: LogLevel.ERROR })
      const auth = await app.client.auth.test()
      this.botUserId = (auth.user_id as string) ?? null

      app.event('app_mention', async ({ event }) => {
        await this.handle(app, event.channel, event.thread_ts ?? event.ts, event.text ?? '', event.user ?? 'someone')
      })
      app.message(async ({ message }) => {
        const m = message as { channel_type?: string; subtype?: string; bot_id?: string; channel: string; ts: string; thread_ts?: string; text?: string; user?: string }
        if (m.channel_type !== 'im' || m.subtype || m.bot_id) return
        await this.handle(app, m.channel, m.thread_ts ?? m.ts, m.text ?? '', m.user ?? 'someone')
      })

      await app.start()
      this.app = app
      this.onStatus('connected')
      this.store.log('slack', 'Slack connected')
    } catch (err) {
      this.app = null
      this.onStatus('error', (err as Error).message)
      this.store.log('slack.error', `Slack connection failed: ${(err as Error).message}`)
    }
  }

  async stop(): Promise<void> {
    if (this.app) await this.app.stop().catch(() => undefined)
    this.app = null
    this.onStatus('off')
  }

  async post(channel: string, text: string, threadTs?: string): Promise<string> {
    if (!this.app) throw new Error('Slack is not connected.')
    const r = await this.app.client.chat.postMessage({ channel, text, thread_ts: threadTs })
    return String(r.ts)
  }

  private async threadContext(app: BoltApp, channel: string, threadTs: string): Promise<string> {
    try {
      const r = await app.client.conversations.replies({ channel, ts: threadTs, limit: 30 })
      const lines = (r.messages ?? [])
        .filter((m) => m.text && m.user !== this.botUserId)
        .slice(0, -1)
        .map((m) => `<${m.user ?? m.bot_id ?? 'unknown'}>: ${m.text}`)
      return lines.join('\n')
    } catch {
      return ''
    }
  }

  private async handle(app: BoltApp, channel: string, threadTs: string, rawText: string, user: string): Promise<void> {
    // A channel bound to a group goes to the group's leader; otherwise route by teammate name.
    const group = this.store.findGroupByChannel(channel)
    if (group && !group.listening) return
    const listening = this.store.listTeammates().filter((t) => t.listening && t.status !== 'paused')
    const routed = group ? { teammate: this.store.getTeammate(group.leaderId), text: rawText.replace(/<@[A-Z0-9]+>/g, '').trim() } : routeSlackText(rawText, listening)
    const { teammate, text } = routed
    if (!teammate) {
      await app.client.chat.postMessage({ channel, thread_ts: threadTs, text: 'No teammates are listening right now. Check the Teamly app.' })
      return
    }
    const ref = `${channel}:${threadTs}`
    let conv = this.store.findConversationByRef(teammate.id, ref)
    let prompt = `<${user}> on Slack: ${text}`
    if (!conv) {
      conv = this.store.createConversation(teammate.id, `Slack: ${text.slice(0, 60)}`, 'slack', ref, group?.id ?? null)
      const ctx = await this.threadContext(app, channel, threadTs)
      if (ctx) prompt = `Earlier messages in this Slack thread:\n${ctx}\n\n${prompt}`
    }
    prompt += `\n(Slack channel ${channel}, thread ${threadTs}. Your reply is posted to this thread automatically.)`
    await app.client.reactions.add({ channel, timestamp: threadTs, name: 'eyes' }).catch(() => undefined)
    void this.agent.run({ teammateId: teammate.id, conversationId: conv.id, text: prompt, source: 'slack', title: text })
  }

  private async deliver(conv: Conversation, text: string): Promise<void> {
    if (conv.source !== 'slack' || !conv.externalRef || !this.app) return
    const [channel, threadTs] = conv.externalRef.split(':')
    const teammate = this.store.getTeammate(conv.teammateId)
    await this.app.client.chat
      .postMessage({ channel, thread_ts: threadTs, text, username: teammate?.name, icon_emoji: undefined })
      .catch((err: Error) => this.store.log('slack.error', `Couldn't reply in Slack: ${err.message}`, conv.teammateId))
  }
}
