import { ArrowUp, ChevronRight, MessageSquarePlus, Trash2, Wrench } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ChatMessage, Conversation, Teammate } from '@shared/types'
import { api, renderMarkdown, timeAgo, useData, useEvent } from '../lib'
import { Avatar, Badge, cx } from './ui'

const SOURCE_TONE = { app: 'neutral', slack: 'brand', trigger: 'amber', api: 'mint', group: 'sky' } as const

function ToolStep({ call, result }: { call: { name: string; arguments: string }; result?: ChatMessage }) {
  const [open, setOpen] = useState(false)
  let args = call.arguments
  try {
    args = JSON.stringify(JSON.parse(call.arguments), null, 2)
  } catch {}
  const queued = result?.content.startsWith('Queued for human approval')
  const failed = result?.content.startsWith('Error')
  return (
    <div className="rounded-lg border border-ink-700 bg-ink-850 text-xs">
      <button onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-ink-300 hover:text-ink-100">
        <ChevronRight size={13} className={cx('transition-transform', open && 'rotate-90')} />
        <Wrench size={12} className="text-ink-400" />
        <span className="font-mono">{call.name}</span>
        <span className="ml-auto">
          {!result ? <Badge tone="brand" dot>running</Badge> : queued ? <Badge tone="amber">awaiting approval</Badge> : failed ? <Badge tone="rose">error</Badge> : <Badge tone="mint">done</Badge>}
        </span>
      </button>
      {open && (
        <div className="space-y-2 border-t border-ink-700 p-2.5">
          <pre className="max-h-48 overflow-auto whitespace-pre-wrap text-[11px] text-ink-400">{args}</pre>
          {result && <pre className="max-h-64 overflow-auto whitespace-pre-wrap text-[11px] text-ink-300">{result.content}</pre>}
        </div>
      )}
    </div>
  )
}

function Thread({ teammate, conversationId }: { teammate: Teammate; conversationId: string }) {
  const msgs = useData(() => api.listMessages(conversationId), [conversationId])
  const [draft, setDraft] = useState('')
  const bottom = useRef<HTMLDivElement>(null)

  useEvent(
    (e) => {
      if (e.type === 'message' && e.message.conversationId === conversationId) {
        msgs.setData((cur) => (cur && !cur.some((m) => m.id === e.message.id) ? [...cur, e.message] : cur))
        if (e.message.role === 'assistant') setDraft('')
      }
      if (e.type === 'delta' && e.conversationId === conversationId) setDraft((d) => d + e.text)
    },
    [conversationId]
  )
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' })
  }, [msgs.data?.length, draft])

  const list = msgs.data ?? []
  const results = new Map(list.filter((m) => m.role === 'tool').map((m) => [m.toolCallId, m]))
  const busy = teammate.status === 'working'

  return (
    <div className="mx-auto max-w-3xl space-y-5 px-6 py-6">
      {list.map((m) => {
        if (m.role === 'tool') return null
        if (m.role === 'user') {
          const system = m.content.startsWith('[Approval update]')
          return (
            <div key={m.id} className={cx('flex', system ? 'justify-center' : 'justify-end')}>
              {system ? (
                <p className="max-w-lg rounded-full border border-ink-700 px-3 py-1 text-center text-[11px] text-ink-400">{m.content.split('\n')[0].replace('[Approval update] ', '')}</p>
              ) : (
                <div className="prose-chat max-w-[80%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-brand-50 px-4 py-2.5 text-sm text-ink-100">{m.content}</div>
              )}
            </div>
          )
        }
        const calls: { id: string; name: string; arguments: string }[] = m.toolCalls ? JSON.parse(m.toolCalls) : []
        return (
          <div key={m.id} className="flex gap-3">
            <Avatar avatar={teammate.avatar} color={teammate.color} size={28} />
            <div className="min-w-0 flex-1 space-y-2">
              {m.content && <div className="prose-chat text-sm leading-relaxed text-ink-100" dangerouslySetInnerHTML={{ __html: renderMarkdown(m.content) }} />}
              {calls.map((c) => (
                <ToolStep key={c.id} call={c} result={results.get(c.id)} />
              ))}
            </div>
          </div>
        )
      })}
      {busy && (
        <div className="flex gap-3">
          <Avatar avatar={teammate.avatar} color={teammate.color} size={28} />
          <div className="min-w-0 flex-1 text-sm text-ink-100">
            {draft ? (
              <div className="prose-chat leading-relaxed" dangerouslySetInnerHTML={{ __html: renderMarkdown(draft) }} />
            ) : (
              <span className="inline-flex gap-1 pt-2">
                <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-ink-400" />
                <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-ink-400 [animation-delay:.2s]" />
                <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-ink-400 [animation-delay:.4s]" />
              </span>
            )}
          </div>
        </div>
      )}
      <div ref={bottom} />
    </div>
  )
}

/** Chat with one teammate, or with a group (messages go to the group's leader, who hands work to members). */
export function Chat({ teammate, initialConversation, group }: { teammate: Teammate; initialConversation?: string | null; group?: { id: string; name: string } }) {
  const scope = group?.id ?? teammate.id
  const convs = useData(() => (group ? api.listGroupConversations(group.id) : api.listConversations(teammate.id)), [scope], (e) => e.type === 'message' || e.type === 'task')
  const [active, setActive] = useState<string | null>(initialConversation ?? null)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)

  useEffect(() => {
    setActive(initialConversation ?? null)
  }, [scope, initialConversation])

  const send = async (): Promise<void> => {
    const body = text.trim()
    if (!body || sending) return
    setSending(true)
    setText('')
    try {
      const id = group ? await api.sendGroupMessage(group.id, active, body) : await api.sendMessage(teammate.id, active, body)
      setActive(id)
      convs.reload()
    } finally {
      setSending(false)
    }
  }

  const remove = async (c: Conversation): Promise<void> => {
    await api.deleteConversation(c.id)
    if (active === c.id) setActive(null)
    convs.reload()
  }

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-64 shrink-0 flex-col border-r border-ink-700 bg-ink-850/50">
        <button onClick={() => setActive(null)} className="m-3 flex items-center gap-2 rounded-lg border border-ink-700 bg-white px-3 py-2 text-sm text-ink-300 hover:border-ink-600 hover:text-ink-100">
          <MessageSquarePlus size={15} /> New conversation
        </button>
        <div className="flex-1 space-y-0.5 overflow-y-auto px-2 pb-3">
          {(convs.data ?? []).map((c) => (
            <div
              key={c.id}
              onClick={() => setActive(c.id)}
              className={cx('group flex cursor-pointer items-start gap-2 rounded-lg px-2.5 py-2', active === c.id ? 'bg-white shadow-[0_1px_2px_rgba(0,0,0,0.06)]' : 'hover:bg-white/70')}
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">{c.title}</p>
                <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-ink-400">
                  <Badge tone={SOURCE_TONE[c.source]}>{c.source}</Badge>
                  {timeAgo(c.updatedAt)}
                </p>
              </div>
              <button onClick={(e) => { e.stopPropagation(); void remove(c) }} className="hidden rounded p-1 text-ink-400 hover:text-rose-400 group-hover:block" aria-label="Delete conversation">
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex-1 overflow-y-auto">
          {active ? (
            <Thread teammate={teammate} conversationId={active} />
          ) : (
            <div className="flex h-full flex-col items-center justify-center px-6 text-center">
              <Avatar avatar={teammate.avatar} color={teammate.color} size={56} />
              <p className="mt-4 text-lg font-medium">What should {group ? group.name : teammate.name} work on?</p>
              <p className="mt-1 max-w-sm text-sm text-ink-400">
                {group
                  ? `${teammate.name} leads this group. They'll split the work, hand parts to the right teammates, and bring the results together.`
                  : "Give them a task like you would a colleague. They'll use their tools, ask before risky steps, and report back."}
              </p>
            </div>
          )}
        </div>
        <div className="border-t border-ink-700 p-4">
          <div className="mx-auto flex max-w-3xl items-end gap-2 rounded-2xl border border-ink-700 bg-white p-2 shadow-sm focus-within:border-brand-500">
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  void send()
                }
              }}
              rows={Math.min(8, Math.max(1, text.split('\n').length))}
              placeholder={`Message ${group ? group.name : teammate.name}…`}
              className="max-h-48 flex-1 resize-none bg-transparent px-2 py-1.5 text-sm placeholder:text-ink-400 focus:outline-none"
            />
            <button onClick={() => void send()} disabled={!text.trim() || sending} className="flex h-8 w-8 items-center justify-center rounded-xl bg-ink-100 text-white disabled:opacity-30" aria-label="Send">
              <ArrowUp size={16} />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
