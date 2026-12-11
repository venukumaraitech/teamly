import { Circle, Globe, Keyboard, ListChecks, MousePointerClick, Play, Square, Trash2, Type, Video } from 'lucide-react'
import { useState } from 'react'
import type { RecordedStep, Recording } from '@shared/types'
import { Badge, Button, ErrorNote, Field, Input, Modal, Textarea } from '../components/ui'
import { api, timeAgo, useData, useEvent } from '../lib'

const clean = (e: unknown): string => (e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

const ICON = {
  navigate: <Globe size={14} />,
  click: <MousePointerClick size={14} />,
  type: <Type size={14} />,
  press: <Keyboard size={14} />,
  select: <ListChecks size={14} />
} as const

function describe(s: RecordedStep): string {
  if (s.kind === 'navigate') return `Open ${s.url}`
  if (s.kind === 'click') return `Click ${s.label ? `“${s.label}”` : s.selector}`
  if (s.kind === 'press') return `Press ${s.value} in ${s.label ? `“${s.label}”` : 'the field'}`
  if (s.kind === 'select') return `Choose “${s.value}” in ${s.label ? `“${s.label}”` : 'the list'}`
  return `Type into ${s.label ? `“${s.label}”` : 'a field'}`
}

const placeholderNames = (r: Pick<Recording, 'startUrl' | 'steps'>): string[] => {
  const text = [r.startUrl, ...r.steps.flatMap((s) => [s.value ?? '', s.url ?? ''])].join(' ')
  return [...new Set([...text.matchAll(/\{\{\s*([\w-]+)\s*\}\}/g)].map((m) => m[1]))]
}

type Editing = Omit<Recording, 'id' | 'createdAt'> & { id?: string }

/** Record a browser routine once; teammates replay it with replay_recording. */
export function RecordingsPage() {
  const list = useData(() => api.listRecordings(), [], (e) => e.type === 'recording')
  const [url, setUrl] = useState('')
  const [live, setLive] = useState<{ url: string; steps: RecordedStep[] } | null>(null)
  const [goUrl, setGoUrl] = useState('')
  const [editing, setEditing] = useState<Editing | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [replaying, setReplaying] = useState<Recording | null>(null)
  const [values, setValues] = useState<Record<string, string>>({})
  const [replayOut, setReplayOut] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEvent((e) => {
    if (e.type !== 'recorder') return
    if (e.state === 'recording') setLive({ url: e.url, steps: e.steps })
    else if (live) {
      // The person closed the recording window: same as pressing Stop.
      setLive(null)
      if (e.steps.length) setEditing({ name: '', description: '', startUrl: e.url, steps: e.steps })
    }
  }, [live])

  const start = async (): Promise<void> => {
    setError(null)
    try {
      await api.startRecording(url)
    } catch (e) {
      setError(clean(e))
    }
  }

  const stop = async (): Promise<void> => {
    const out = await api.stopRecording()
    setLive(null)
    if (out.steps.length) setEditing({ name: '', description: '', startUrl: out.startUrl, steps: out.steps })
    else setError('Nothing was recorded. Click and type in the recording window, then press Stop.')
  }

  const save = async (): Promise<void> => {
    if (!editing) return
    setError(null)
    try {
      await api.saveRecording(editing)
      setEditing(null)
    } catch (e) {
      setError(clean(e))
    }
  }

  const replay = async (): Promise<void> => {
    if (!replaying) return
    setBusy(true)
    setReplayOut(null)
    try {
      setReplayOut(await api.replayRecording(replaying.id, values))
    } catch (e) {
      setReplayOut(`Failed: ${clean(e)}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="px-10 pb-12">
      <div className="mb-5">
        <h2 className="text-[16px] font-semibold text-[#141414]">Recordings</h2>
        <p className="mt-1 text-[13px] text-[#636261]">
          Show a teammate a browser routine once (export a report, fill a form, check a dashboard). Every teammate can then replay it on request. Sign-ins you make while recording are kept for replays.
        </p>
      </div>

      {error && (
        <div className="mb-4">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}

      {live ? (
        <div className="rounded-xl border border-rose-400/30 bg-rose-400/[0.03] p-4">
          <div className="flex items-center gap-3">
            <Circle size={12} className="animate-pulse fill-rose-400 text-rose-400" />
            <p className="flex-1 text-[14px] font-medium">Recording in the browser window… do the routine there.</p>
            <Button variant="primary" onClick={() => void stop()}>
              <Square size={13} /> Stop
            </Button>
          </div>
          <div className="mt-3 flex gap-2">
            <Input value={goUrl} onChange={(e) => setGoUrl(e.target.value)} placeholder="Go to another address…" />
            <Button
              onClick={() => {
                void api.recordingGo(goUrl).catch((e: unknown) => setError(clean(e)))
                setGoUrl('')
              }}
              disabled={!goUrl.trim()}
            >
              Go
            </Button>
          </div>
          <ol className="mt-3 space-y-1">
            <li className="flex items-center gap-2 text-[12px] text-[#636261]">
              {ICON.navigate} Open {live.url}
            </li>
            {live.steps.map((s, i) => (
              <li key={i} className="flex items-center gap-2 text-[12px] text-[#636261]">
                {ICON[s.kind]} {describe(s)}
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <div className="flex gap-2 rounded-xl border border-[#ececec] p-4">
          <Input value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void start()} placeholder="Where does the routine start? e.g. app.example.com/reports" />
          <Button variant="primary" onClick={() => void start()} disabled={!url.trim()}>
            <Video size={14} /> Start recording
          </Button>
        </div>
      )}

      <div className="mt-6 space-y-2">
        {(list.data ?? []).length === 0 && !live && <p className="py-6 text-center text-[13px] text-[#8e8c8b]">No recordings yet.</p>}
        {(list.data ?? []).map((r) => (
          <div key={r.id} className="flex items-center gap-3 rounded-lg border border-[#ececec] bg-white px-4 py-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#f4f4f4] text-[#636261]">
              <Video size={16} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-medium text-[#141414]">{r.name}</p>
              <p className="truncate text-[12px] text-[#8e8c8b]">
                {r.description || r.startUrl} · {r.steps.length} steps · {timeAgo(r.createdAt)}
              </p>
            </div>
            {placeholderNames(r).map((p) => (
              <Badge key={p}>{`{{${p}}}`}</Badge>
            ))}
            <Button
              size="sm"
              onClick={() => {
                setReplaying(r)
                setValues({})
                setReplayOut(null)
              }}
            >
              <Play size={12} /> Test
            </Button>
            <Button size="sm" onClick={() => setEditing(r)}>
              Edit
            </Button>
            <button onClick={() => void api.deleteRecording(r.id)} className="rounded p-1.5 text-[#b5b4b2] hover:text-rose-400" aria-label="Delete recording">
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? 'Edit recording' : 'Save recording'} wide>
        {editing && (
          <div className="space-y-3">
            <Field label="Name" hint="Teammates replay it by this name.">
              <Input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} placeholder="e.g. Export weekly sales report" />
            </Field>
            <Field label="What it does">
              <Textarea value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} rows={2} placeholder="So teammates know when to use it." />
            </Field>
            <Field label="Start address">
              <Input value={editing.startUrl} onChange={(e) => setEditing({ ...editing, startUrl: e.target.value })} />
            </Field>
            <div>
              <p className="mb-1.5 text-sm font-medium">Steps</p>
              <p className="mb-2 text-xs text-ink-400">
                Turn a typed value into an input with {'{{name}}'}, e.g. {'{{customer_email}}'}. Teammates fill it in when they replay. Passwords are never stored: they become {'{{password}}'}.
              </p>
              <ol className="max-h-80 space-y-1.5 overflow-y-auto">
                {editing.steps.map((s, i) => (
                  <li key={i} className="flex items-center gap-2 rounded-md border border-ink-700 px-2.5 py-1.5 text-[12px]">
                    <span className="text-ink-400">{ICON[s.kind]}</span>
                    <span className="min-w-0 flex-1 truncate">{describe(s)}</span>
                    {(s.kind === 'type' || s.kind === 'select') && (
                      <input
                        value={s.value ?? ''}
                        onChange={(e) => setEditing({ ...editing, steps: editing.steps.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)) })}
                        className="h-7 w-48 rounded border border-ink-700 px-2 font-mono text-[11px]"
                      />
                    )}
                    <button onClick={() => setEditing({ ...editing, steps: editing.steps.filter((_, j) => j !== i) })} className="text-ink-400 hover:text-rose-400" aria-label="Remove step">
                      <Trash2 size={12} />
                    </button>
                  </li>
                ))}
              </ol>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button onClick={() => setEditing(null)}>Cancel</Button>
              <Button variant="primary" onClick={() => void save()}>
                Save recording
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!replaying} onClose={() => setReplaying(null)} title={`Test “${replaying?.name ?? ''}”`}>
        {replaying && (
          <div className="space-y-3">
            {placeholderNames(replaying).map((p) => (
              <Field key={p} label={p}>
                <Input type={p.toLowerCase().includes('password') ? 'password' : 'text'} value={values[p] ?? ''} onChange={(e) => setValues({ ...values, [p]: e.target.value })} />
              </Field>
            ))}
            <p className="text-xs text-ink-400">A browser window opens and replays each step. Watch it to check the routine still works.</p>
            {replayOut && <pre className="max-h-60 overflow-y-auto whitespace-pre-wrap rounded-md bg-ink-850 p-2.5 text-[11px]">{replayOut}</pre>}
            <div className="flex justify-end gap-2">
              <Button onClick={() => setReplaying(null)}>Close</Button>
              <Button variant="primary" onClick={() => void replay()} disabled={busy}>
                <Play size={13} /> {busy ? 'Replaying…' : 'Replay now'}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
