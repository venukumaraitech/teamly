import { Gauge, Loader2, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api, useData } from '../lib'
import { Button, Input, cx } from './ui'

/* ---------- Shared model list and speed results ---------- */

let cached: string[] | null = null
let loading: Promise<string[]> | null = null
const listeners = new Set<() => void>()

/** The live NIM model list, loaded once and shared by every picker on screen. */
function loadModels(force = false): Promise<string[]> {
  if (cached && !force) return Promise.resolve(cached)
  if (!loading || force)
    loading = api.listModels().then(
      (m) => {
        cached = m
        loading = null
        listeners.forEach((l) => l())
        return m
      },
      (e) => {
        loading = null
        throw e
      }
    )
  return loading
}

const SPEED_KEY = 'teamly.modelSpeed'
type Speed = Record<string, { ms: number; ok: boolean; at: number }>
const readSpeed = (): Speed => {
  try {
    return JSON.parse(localStorage.getItem(SPEED_KEY) ?? '{}') as Speed
  } catch {
    return {}
  }
}

/** A rough guess from the model's name, used until it has been measured. */
function guess(model: string): 'fast' | 'slow' | null {
  const m = model.toLowerCase()
  if (/flash|lightning|nano|bolt|mini|small|lite|haiku|\b[1-9]b\b|-[1-9]b|12b|e4b|a3b/.test(m)) return 'fast'
  if (/pro|ultra|reason|thinking|large|550b|1t|405b|r1\b/.test(m)) return 'slow'
  return null
}

export function speedLabel(model: string, speed: Speed = readSpeed()): string {
  const s = speed[model]
  if (s) return s.ok ? `${(s.ms / 1000).toFixed(1)}s` : 'no answer'
  const g = guess(model)
  return g === 'fast' ? 'usually fast' : g === 'slow' ? 'thinks longer' : ''
}

const short = (m: string): string => m.split('/').pop() ?? m

function useModels(enabled: boolean): { models: string[] | null; err: string | null; busy: boolean; reload: () => void } {
  const [models, setModels] = useState<string[] | null>(cached)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const run = (force: boolean): void => {
    setBusy(true)
    setErr(null)
    loadModels(force)
      .then(setModels, (e: Error) => setErr(e.message))
      .finally(() => setBusy(false))
  }
  useEffect(() => {
    const l = (): void => setModels(cached)
    listeners.add(l)
    if (enabled) run(false)
    return () => void listeners.delete(l)
  }, [enabled])
  return { models, err, busy, reload: () => run(true) }
}

/* ---------- Full picker (forms and Settings) ---------- */

/** Pick a NIM model from the live list, see how fast each one answers, or type an id. */
export function ModelPicker({
  value,
  onChange,
  allowDefault,
  defaultModel,
  enabled = true
}: {
  value: string
  onChange: (v: string) => void
  allowDefault?: boolean
  /** The workspace default, shown in the "Workspace default" option. */
  defaultModel?: string
  enabled?: boolean
}) {
  const { models, err, busy, reload } = useModels(enabled)
  const [speed, setSpeed] = useState<Speed>(readSpeed)
  const [testing, setTesting] = useState(false)
  const target = value || defaultModel || ''

  const test = async (): Promise<void> => {
    if (!target) return
    setTesting(true)
    const r = await api.testModel(target).catch((e: Error) => ({ ms: 0, ok: false, error: e.message }))
    const next = { ...readSpeed(), [target]: { ms: r.ms, ok: r.ok, at: Date.now() } }
    localStorage.setItem(SPEED_KEY, JSON.stringify(next))
    setSpeed(next)
    setTesting(false)
  }
  const label = (m: string): string => {
    const s = speedLabel(m, speed)
    return s ? `${m}  ·  ${s}` : m
  }
  const result = target ? speed[target] : undefined

  return (
    <div>
      <div className="flex gap-2">
        {models && models.length > 0 ? (
          <select
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="h-9 w-full rounded-lg border border-ink-700 bg-ink-950 px-2.5 text-sm text-ink-100 focus:border-brand-500 focus:outline-none"
          >
            {allowDefault && <option value="">Workspace default{defaultModel ? ` (${short(defaultModel)})` : ''}</option>}
            {value && !models.includes(value) && <option value={value}>{value}</option>}
            {models.map((m) => (
              <option key={m} value={m}>
                {label(m)}
              </option>
            ))}
          </select>
        ) : (
          <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={allowDefault ? 'Workspace default' : 'e.g. moonshotai/kimi-k3.1-pro'} />
        )}
        <Button type="button" onClick={() => void test()} disabled={testing || !enabled || !target} title="Send a tiny request and time the answer">
          {testing ? <Loader2 size={14} className="animate-spin" /> : <Gauge size={14} />} Test speed
        </Button>
        <Button type="button" variant="secondary" onClick={reload} disabled={busy || !enabled} title="Refresh the live model list from NIM">
          <RefreshCw size={14} className={busy ? 'animate-spin' : ''} />
        </Button>
      </div>
      {result && (
        <p className={cx('mt-1 text-xs', result.ok ? (result.ms < 5000 ? 'text-mint-500' : 'text-amber-500') : 'text-rose-500')}>
          {result.ok
            ? `${short(target)} answered in ${(result.ms / 1000).toFixed(1)} seconds${result.ms >= 15000 ? '. That is slow: NVIDIA may be queueing it, or it thinks before answering.' : '.'}`
            : `${short(target)} did not answer. It may be busy or unavailable on your key.`}
        </p>
      )}
      {err && <p className="mt-1 text-xs text-ink-400">Couldn't load the live model list ({err}). You can type a model id.</p>}
      {!result && models && <p className="mt-1 text-xs text-ink-400">{models.length} chat models live on NIM. Speeds change with how busy NVIDIA's free endpoint is.</p>}
    </div>
  )
}

/* ---------- Compact select (cards, headers, chat box) ---------- */

/** A small model switcher. Changing it saves the teammate's model straight away. */
export function ModelSelect({
  value,
  onChange,
  className,
  title = 'Model this teammate thinks with'
}: {
  value: string | null
  onChange: (v: string | null) => void
  className?: string
  title?: string
}) {
  const settings = useData(() => api.settings(), [], (e) => e.type === 'settings')
  const defaultModel = settings.data?.defaultModel ?? ''
  const { models } = useModels(settings.data?.hasNimKey ?? false)
  const speed = readSpeed()
  const current = value ?? ''
  const list = models ?? []
  return (
    <select
      value={current}
      title={title}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => onChange(e.target.value || null)}
      className={cx(
        'h-7 max-w-[15rem] truncate rounded-md border border-[#e6e6e6] bg-white px-1.5 text-[12px] text-[#636261] hover:border-[#cfcfcf] focus:outline-none',
        className
      )}
    >
      <option value="">Default · {short(defaultModel)}</option>
      {current && !list.includes(current) && <option value={current}>{short(current)}</option>}
      {list.map((m) => {
        const s = speedLabel(m, speed)
        return (
          <option key={m} value={m}>
            {short(m)}
            {s ? ` · ${s}` : ''}
          </option>
        )
      })}
    </select>
  )
}
