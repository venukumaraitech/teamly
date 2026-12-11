import { ArrowUp, ChevronRight, MessageSquarePlus, Paperclip, Trash2, Upload, Wrench } from 'lucide-react'
import { WorkingShapes } from './Shapes'
import { useEffect, useRef, useState } from 'react'
import type { ChatMessage, Conversation, Teammate } from '@shared/types'
import { api, renderMarkdown, timeAgo, useData, useEvent } from '../lib'
import { Avatar, Badge, cx } from './ui'
import { ModelSelect } from './ModelPicker'
import { AttachmentChip, FileCard } from './FileCard'

/** Tools whose result names a file the person will want to open. */
const FILE_TOOLS = new Set(['create_presentation', 'create_document', 'create_spreadsheet', 'create_pdf', 'convert_file', 'write_file'])
const madeFile = (name: string, result?: ChatMessage): string | null =>
  FILE_TOOLS.has(name) && result && !result.content.startsWith('Error') ? (result.content.match(/Full path: (.+)$/m)?.[1]?.trim() ?? null) : null
const ATTACHED = /\n*Attached files: (.+)$/

/** Splits the attachment line off a user message. */
export const splitAttachments = (text: string): { body: string; files: string[] } => {
  const m = text.match(ATTACHED)
  return m ? { body: text.slice(0, m.index).trim(), files: m[1].split(', ').map((f) => f.trim()).filter(Boolean) } : { body: text, files: [] }
}

const SOURCE_TONE = { app: 'neutral', slack: 'brand', trigger: 'amber', api: 'mint', group: 'sky', flow: 'brand', avatar: 'mint' } as const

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

function UserBubble({ text, folder }: { text: string; folder: string | null }) {
  const { body, files } = splitAttachments(text)
  return (
    <div className="flex max-w-[80%] flex-col items-end gap-1.5">
      {files.length > 0 && (
        <div className="flex flex-wrap justify-end gap-1.5">
          {files.map((f) => (
            <button key={f} onClick={() => folder && void api.openPath(`${folder}/${f}`)} title="Open">
              <AttachmentChip name={f.split('/').pop() ?? f} />
            </button>
          ))}
        </div>
      )}
      {body && <div className="prose-chat whitespace-pre-wrap rounded-2xl rounded-br-md bg-brand-50 px-4 py-2.5 text-sm text-ink-100">{body}</div>}
    </div>
  )
}

function Thread({ teammate, conversationId }: { teammate: Teammate; conversationId: string }) {
  const msgs = useData(() => api.listMessages(conversationId), [conversationId])
  const folder = useData(() => api.teammateFolder(teammate.id), [teammate.id])
  const [draft, setDraft] = useState('')
  const [phase, setPhase] = useState<{ kind: 'waiting' | 'thinking' | 'tool'; since: number; text: string }>({ kind: 'waiting', since: Date.now(), text: '' })
  const [, tick] = useState(0)
  const bottom = useRef<HTMLDivElement>(null)

  useEvent(
    (e) => {
      if (e.type === 'message' && e.message.conversationId === conversationId) {
        msgs.setData((cur) => (cur && !cur.some((m) => m.id === e.message.id) ? [...cur, e.message] : cur))
        if (e.message.role === 'assistant') setDraft('')
      }
      if (e.type === 'delta' && e.conversationId === conversationId) setDraft((d) => d + e.text)
      if (e.type === 'thinking' && e.conversationId === conversationId)
        setPhase((p) =>
          e.phase === 'thinking' && p.kind === 'thinking'
            ? { ...p, text: (p.text + (e.text ?? '')).slice(-600) }
            : { kind: e.phase, since: Date.now(), text: e.text ?? '' }
        )
    },
    [conversationId]
  )
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' })
  }, [msgs.data?.length, draft])

  const list = msgs.data ?? []
  const results = new Map(list.filter((m) => m.role === 'tool').map((m) => [m.toolCallId, m]))
  const busy = teammate.status === 'working'
  // Ticks once a second while waiting, so the elapsed time stays current.
  useEffect(() => {
    if (!busy || draft) return
    const id = setInterval(() => tick((n) => n + 1), 1000)
    return () => clearInterval(id)
  }, [busy, draft])
  const secs = Math.max(0, Math.round((Date.now() - phase.since) / 1000))
  const modelName = (teammate.model ?? '').split('/').pop() || 'the model'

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
                <UserBubble text={m.content} folder={folder.data ?? null} />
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
              {calls.map((c) => {
                const file = madeFile(c.name, results.get(c.id))
                return file ? <FileCard key={`f-${c.id}`} path={file} /> : null
              })}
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
              <div className="pt-1">
                <span className="inline-flex items-center gap-2 text-[12px] text-ink-400">
                  <WorkingShapes phase={phase.kind} />
                  {phase.kind === 'thinking' ? 'Thinking' : phase.kind === 'tool' ? `Using ${phase.text.replace(/_/g, ' ')}` : `Waiting for ${modelName}`}
                  {secs >= 2 && <span className="tabular-nums">· {secs}s</span>}
                </span>
                {phase.kind === 'thinking' && phase.text && (
                  <p className="mt-1.5 line-clamp-3 border-l-2 border-ink-700 pl-3 text-[12px] italic leading-5 text-ink-400">{phase.text.trim()}</p>
                )}
                {phase.kind === 'waiting' && secs >= 15 && (
                  <p className="mt-1.5 text-[12px] text-ink-400">
                    Large models can wait in NVIDIA's queue before they start. A faster model for {teammate.name} can be picked below the message box.
                  </p>
                )}
              </div>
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
  const [files, setFiles] = useState<string[]>([])
  const [dragging, setDragging] = useState(false)
  const [attachError, setAttachError] = useState<string | null>(null)

  const attach = async (paths: string[]): Promise<void> => {
    if (!paths.length) return
    setAttachError(null)
    try {
      const rel = await api.attachFiles(teammate.id, paths)
      setFiles((cur) => [...cur, ...rel.filter((r) => !cur.includes(r))])
    } catch (e) {
      setAttachError((e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
    }
  }

  useEffect(() => {
    setActive(initialConversation ?? null)
  }, [scope, initialConversation])

  const send = async (): Promise<void> => {
    const typed = text.trim()
    if ((!typed && !files.length) || sending) return
    const body = files.length ? `${typed || 'Please take a look at the attached files.'}\n\nAttached files: ${files.join(', ')}` : typed
    setSending(true)
    setText('')
    setFiles([])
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
              {teammate.kind === 'avatar' && !group ? (
                <>
                  <p className="mt-4 text-lg font-medium">Hello, how can I help you today?</p>
                  <p className="mt-1 max-w-sm text-sm text-ink-400">I am your personal avatar, ready to complete any task you assign.</p>
                  <div className="mt-5 w-full max-w-md space-y-2">
                    {['What do you know about me so far?', 'Summarize the key points from my work yesterday', 'Write a reply in my speaking style'].map((s) => (
                      <button key={s} onClick={() => setText(s)} className="block w-full rounded-lg border border-ink-700 bg-white px-3.5 py-2.5 text-left text-sm text-ink-300 hover:border-ink-600 hover:text-ink-100">
                        {s}
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <>
              <p className="mt-4 text-lg font-medium">What should {group ? group.name : teammate.name} work on?</p>
              <p className="mt-1 max-w-sm text-sm text-ink-400">
                {group
                  ? `${teammate.name} leads this group. They'll split the work, hand parts to the right teammates, and bring the results together.`
                  : "Give them a task like you would a colleague. They'll use their tools, ask before risky steps, and report back."}
              </p>
                </>
              )}
            </div>
          )}
        </div>
        <div className="border-t border-ink-700 p-4">
          <div
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes('Files')) {
                e.preventDefault()
                setDragging(true)
              }
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDragging(false)
              void attach([...e.dataTransfer.files].map((f) => api.pathForFile(f)).filter(Boolean))
            }}
            className={cx(
              'relative mx-auto max-w-3xl rounded-2xl border bg-white p-2 shadow-sm transition focus-within:border-brand-500',
              dragging ? 'border-brand-500 ring-4 ring-brand-500/10' : 'border-ink-700'
            )}
          >
            {dragging && (
              <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center gap-2 rounded-2xl bg-white/90 text-sm font-medium text-brand-600">
                <Upload size={16} /> Drop files for {teammate.name}
              </div>
            )}
            {files.length > 0 && (
              <div className="flex flex-wrap gap-1.5 px-1 pb-2 pt-1">
                {files.map((f) => (
                  <AttachmentChip key={f} name={f.split('/').pop() ?? f} onRemove={() => setFiles((cur) => cur.filter((x) => x !== f))} />
                ))}
              </div>
            )}
          <div className="flex items-end gap-2">
            <button
              onClick={async () => void attach(await api.pickFiles())}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-ink-400 transition hover:bg-ink-850 hover:text-ink-100"
              title="Attach files"
              aria-label="Attach files"
            >
              <Paperclip size={16} />
            </button>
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
            <button onClick={() => void send()} disabled={(!text.trim() && !files.length) || sending} className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-500 text-white shadow-[0_4px_12px_-4px_rgba(22,163,74,0.55)] disabled:opacity-30 disabled:shadow-none" aria-label="Send">
              <ArrowUp size={16} />
            </button>
          </div>
          </div>
          {attachError && <p className="mx-auto mt-1.5 max-w-3xl px-1 text-[12px] text-rose-500">{attachError}</p>}
          {!group && (
            <div className="mx-auto mt-2 flex max-w-3xl items-center gap-2 px-1 text-[11px] text-ink-400">
              <ModelSelect value={teammate.model} onChange={(m) => void api.updateTeammate(teammate.id, { model: m })} title={`Model ${teammate.name} thinks with`} />
              <span>Enter to send · Shift+Enter for a new line · drop files to attach</span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
