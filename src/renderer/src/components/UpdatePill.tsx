import { ArrowDownCircle, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { UpdateState } from '@shared/types'
import { api, useEvent } from '../lib'
import { Button, cx } from './ui'

/** The current self-update state, kept live from the main process. */
export function useUpdateState(): [UpdateState | null, (s: UpdateState) => void] {
  const [state, setState] = useState<UpdateState | null>(null)
  useEffect(() => {
    void api.updateState().then(setState)
  }, [])
  useEvent((e) => {
    if (e.type === 'update') setState(e.state)
  }, [])
  return [state, setState]
}

/** Shown above the profile in the sidebar while an update downloads, and as a restart button once it's ready. */
export function UpdatePill({ collapsed }: { collapsed: boolean }) {
  const [s] = useUpdateState()
  if (!s || (s.status !== 'ready' && s.status !== 'downloading')) return null
  const ready = s.status === 'ready'
  return (
    <button
      onClick={() => ready && void api.installUpdate()}
      disabled={!ready}
      title={ready ? `Restart to update to ${s.next}` : `Downloading ${s.next}`}
      className={cx(
        'anim-pop no-drag mx-3 mb-1 flex items-center gap-2.5 overflow-hidden rounded-xl border px-3 py-2 text-left transition',
        ready ? 'border-brand-500/40 bg-brand-50 hover:bg-brand-500/15' : 'border-ink-700 bg-white',
        collapsed && 'justify-center px-0'
      )}
    >
      <ArrowDownCircle size={16} className={cx('shrink-0', ready ? 'text-brand-300' : 'text-ink-400')} />
      {!collapsed && (
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium text-ink-100">{ready ? `Update ready: ${s.next}` : `Downloading ${s.next}`}</span>
          {ready ? (
            <span className="block text-[11px] text-brand-300">Restart to install</span>
          ) : (
            <span className="mt-1 block h-1 overflow-hidden rounded-full bg-ink-800">
              <span className="block h-full rounded-full bg-brand-500 transition-[width] duration-500" style={{ width: `${s.progress ?? 0}%` }} />
            </span>
          )}
        </span>
      )}
    </button>
  )
}

const LABEL: Record<UpdateState['status'], string> = {
  idle: 'Not checked yet',
  dev: 'Updates are off in development builds',
  checking: 'Checking for updates…',
  current: "You're on the latest version",
  downloading: 'Downloading the update…',
  ready: 'An update is ready',
  error: "Couldn't check for updates"
}

/** Settings row: version, status, and Check now / Restart. */
export function UpdateSettings() {
  const [s, setS] = useUpdateState()
  if (!s) return null
  return (
    <div className="flex items-center gap-4">
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-medium text-ink-100">Teamly {s.version}</p>
        <p className={cx('text-[13px]', s.status === 'error' ? 'text-rose-400' : 'text-ink-400')}>
          {s.status === 'ready' ? `Version ${s.next} is downloaded. Restart to install it.` : s.status === 'downloading' ? `Downloading ${s.next} · ${s.progress ?? 0}%` : LABEL[s.status]}
          {s.status === 'error' && s.error ? `: ${s.error}` : ''}
        </p>
      </div>
      {s.status === 'ready' ? (
        <Button variant="accent" onClick={() => void api.installUpdate()}>
          Restart and update
        </Button>
      ) : (
        <Button onClick={async () => setS(await api.checkForUpdates())} disabled={s.status === 'checking' || s.status === 'downloading' || s.status === 'dev'}>
          <RefreshCw size={14} className={s.status === 'checking' ? 'animate-spin' : ''} /> Check now
        </Button>
      )}
    </div>
  )
}
