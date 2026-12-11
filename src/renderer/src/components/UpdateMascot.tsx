import { X } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Teammate } from '@shared/types'
import { avatarSrc } from '../avatar/face'
import { api } from '../lib'
import { useUpdateState } from './UpdatePill'

const DISMISSED = 'teamly:mascot-dismissed'

/** Picks the same teammate for a given version, so it doesn't change on every render. */
function pick(team: { name: string; src: string }[], seed: string): { name: string; src: string } | null {
  if (!team.length) return null
  let h = 0
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return team[h % team.length]
}

/**
 * When a new version has downloaded, one of your own teammates peeks up from the bottom-right corner holding a
 * magnifying glass to its eye, and tells you an update is ready. Clicking it restarts into the new version.
 * The × hides it until the next version arrives.
 */
export function UpdateMascot() {
  const [s] = useUpdateState()
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(DISMISSED))
  const [installing, setInstalling] = useState(false)
  const [team, setTeam] = useState<{ name: string; src: string }[]>([])
  // In development there are no updates; `localStorage['teamly:preview-update'] = '1'` shows the mascot.
  const preview = location.protocol !== 'file:' && localStorage.getItem('teamly:preview-update') === '1'
  const next = preview ? '0.3.0' : s?.next
  const show = preview || (s?.status === 'ready' && !!next && dismissed !== next)

  useEffect(() => {
    if (!show) return
    void api.listTeammates().then((list: Teammate[]) =>
      setTeam(list.filter((t) => t.kind !== 'avatar').flatMap((t) => {
        const src = avatarSrc(t.avatar, false)
        return src ? [{ name: t.name, src }] : []
      }))
    )
  }, [show])

  if (!show || !next) return null
  const who = pick(team, next)

  const install = (): void => {
    setInstalling(true)
    if (!preview) void api.installUpdate()
    else setTimeout(() => setInstalling(false), 1500)
  }
  const later = (): void => {
    localStorage.setItem(DISMISSED, next)
    setDismissed(next)
  }

  return (
    <div className="mascot no-drag" role="dialog" aria-label={`Teamly ${next} is ready to install`}>
      <div className="mascot-bubble">
        <div className="mascot-from">
          {who ? <img src={who.src} alt="" /> : <span className="mascot-dot" />}
          <span><b>{who?.name ?? 'Teamly'}</b> spotted an update</span>
          <button className="mascot-x" onClick={later} title="Remind me next version" aria-label="Later">
            <X size={13} />
          </button>
        </div>
        <div className="mascot-title">Teamly {next} is ready</div>
        <p className="mascot-text">It's already downloaded. Restart to get the new features and fixes; it takes a few seconds.</p>
        <div className="mascot-acts">
          <button onClick={install} disabled={installing} className="mascot-cta">{installing ? 'Restarting…' : 'Update now'}</button>
          <button onClick={later} className="mascot-later">Later</button>
        </div>
      </div>
      <button className="mascot-body" onClick={install} disabled={installing} title={`Update to ${next}`} aria-label={`Update to ${next}`}>
        <Peeker src={who?.src} version={next} />
      </button>
    </div>
  )
}

/** The teammate in a round portrait, holding a magnifying glass up to the new version number. */
function Peeker({ src, version }: { src?: string; version: string }) {
  return (
    <span className="mascot-char">
      <span className="mascot-face">{src ? <img src={src} alt="" draggable={false} /> : null}</span>
      <svg className="mascot-glass" viewBox="0 0 110 110" aria-hidden>
        <defs>
          <linearGradient id="mgRim" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#f4f4f6" />
            <stop offset=".5" stopColor="#b9bac2" />
            <stop offset="1" stopColor="#7d7e88" />
          </linearGradient>
          <linearGradient id="mgHandle" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#3a3a40" />
            <stop offset="1" stopColor="#121215" />
          </linearGradient>
          <radialGradient id="mgGlass" cx=".35" cy=".3" r=".85">
            <stop offset="0" stopColor="#ffffff" stopOpacity=".98" />
            <stop offset=".7" stopColor="#eef8f2" stopOpacity=".95" />
            <stop offset="1" stopColor="#cfeedd" stopOpacity=".95" />
          </radialGradient>
        </defs>
        <line x1="66" y1="66" x2="98" y2="98" stroke="url(#mgHandle)" strokeWidth="12" strokeLinecap="round" />
        <line x1="64" y1="64" x2="72" y2="72" stroke="#9a9ba4" strokeWidth="13" />
        <circle cx="42" cy="42" r="32" fill="url(#mgGlass)" />
        <text x="42" y="40" textAnchor="middle" className="mascot-v">v{version}</text>
        <text x="42" y="56" textAnchor="middle" className="mascot-new">NEW</text>
        <path d="M22 30 a24 24 0 0 1 16 -12" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
        <circle cx="42" cy="42" r="32" fill="none" stroke="url(#mgRim)" strokeWidth="7" />
      </svg>
      <span className="mascot-spark s1">✦</span>
      <span className="mascot-spark s2">✦</span>
      <span className="mascot-spark s3">✦</span>
    </span>
  )
}
