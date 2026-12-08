import { RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api } from '../lib'
import { Button, Input } from './ui'

/** Pick a NIM model from the live list (falls back to typing an id). */
export function ModelPicker({
  value,
  onChange,
  allowDefault,
  enabled = true
}: {
  value: string
  onChange: (v: string) => void
  allowDefault?: boolean
  enabled?: boolean
}) {
  const [models, setModels] = useState<string[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = (): void => {
    setBusy(true)
    setErr(null)
    api
      .listModels()
      .then(setModels, (e: Error) => setErr(e.message))
      .finally(() => setBusy(false))
  }
  useEffect(() => {
    if (enabled) load()
  }, [enabled])

  return (
    <div>
      <div className="flex gap-2">
        {models && models.length > 0 ? (
          <select
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="h-9 w-full rounded-lg border border-ink-700 bg-ink-950 px-2.5 text-sm text-ink-100 focus:border-brand-500 focus:outline-none"
          >
            {allowDefault && <option value="">Workspace default</option>}
            {!allowDefault && value && !models.includes(value) && <option value={value}>{value}</option>}
            {models.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        ) : (
          <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={allowDefault ? 'Workspace default' : 'e.g. moonshotai/kimi-k3.1-pro'} />
        )}
        <Button type="button" variant="secondary" onClick={load} disabled={busy || !enabled} title="Refresh the live model list from NIM">
          <RefreshCw size={14} className={busy ? 'animate-spin' : ''} />
        </Button>
      </div>
      {err && <p className="mt-1 text-xs text-ink-400">Couldn't load the live model list ({err}). You can type a model id.</p>}
      {models && <p className="mt-1 text-xs text-ink-400">{models.length} chat models live on NIM right now.</p>}
    </div>
  )
}
