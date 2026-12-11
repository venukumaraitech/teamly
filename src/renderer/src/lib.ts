import { useCallback, useEffect, useRef, useState } from 'react'
import type { TeamlyEvent } from '@shared/types'

export const api = window.teamly

/** One listener on the app's event channel, shared by every component (each used to add its own). */
const subscribers = new Set<(e: TeamlyEvent) => void>()
let unhook: (() => void) | null = null
export function onEvent(cb: (e: TeamlyEvent) => void): () => void {
  subscribers.add(cb)
  unhook ??= api.onEvent((e) => subscribers.forEach((s) => s(e)))
  return () => {
    subscribers.delete(cb)
    if (subscribers.size === 0 && unhook) {
      unhook()
      unhook = null
    }
  }
}

/**
 * Last result of every load, shared across pages. A page opened before shows its data at once and
 * refreshes it in the background, instead of starting empty. Keyed by the load function and its inputs.
 */
const dataCache = new Map<string, unknown>()
const MAX_CACHED = 200

function cacheKey(load: () => unknown, deps: unknown[]): string {
  let d = ''
  try {
    d = JSON.stringify(deps)
  } catch {
    d = String(deps.length)
  }
  return `${load.toString()}|${d}`
}

/** Loads data and reloads it whenever a matching app event arrives. */
export function useData<T>(load: () => Promise<T>, deps: unknown[], reloadOn?: (e: TeamlyEvent) => boolean) {
  const key = cacheKey(load, deps)
  const [state, setState] = useState<{ key: string; data: T | null }>(() => ({ key, data: (dataCache.get(key) as T | undefined) ?? null }))
  const [error, setError] = useState<string | null>(null)
  const loadRef = useRef(load)
  loadRef.current = load
  const keyRef = useRef(key)
  keyRef.current = key
  // When the inputs change, show what is cached for the new ones (or nothing) rather than the old data.
  const data = state.key === key ? state.data : ((dataCache.get(key) as T | undefined) ?? null)

  const remember = (k: string, d: T | null): void => {
    dataCache.delete(k)
    dataCache.set(k, d)
    if (dataCache.size > MAX_CACHED) dataCache.delete(dataCache.keys().next().value as string)
  }
  const reload = useCallback(() => {
    const k = keyRef.current
    loadRef.current().then(
      (d) => {
        remember(k, d)
        if (keyRef.current === k) {
          setState({ key: k, data: d })
          setError(null)
        }
      },
      (e: Error) => keyRef.current === k && setError(e.message)
    )
  }, [])
  const setData = useCallback((next: T | null | ((cur: T | null) => T | null)) => {
    setState((s) => {
      const k = keyRef.current
      const cur = s.key === k ? s.data : ((dataCache.get(k) as T | undefined) ?? null)
      const value = typeof next === 'function' ? (next as (c: T | null) => T | null)(cur) : next
      remember(k, value)
      return { key: k, data: value }
    })
  }, [])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(reload, deps)
  useEffect(() => {
    if (!reloadOn) return
    let timer: ReturnType<typeof setTimeout> | null = null
    const off = onEvent((e) => {
      if (!reloadOn(e)) return
      if (timer) clearTimeout(timer)
      timer = setTimeout(reload, 120)
    })
    return () => {
      off()
      if (timer) clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return { data, error, reload, setData }
}

export function useEvent(cb: (e: TeamlyEvent) => void, deps: unknown[]): void {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    const off = onEvent(cb)
    return () => {
      off()
    }
  }, deps)
}

export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return ''
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 45) return 'just now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m}m ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h}h ago`
  const d = Math.round(h / 24)
  if (d < 7) return `${d}d ago`
  return new Date(iso).toLocaleDateString()
}

const escapeHtml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Small, safe Markdown renderer for chat: input is escaped before any formatting is applied. */
export function renderMarkdown(src: string): string {
  const blocks: string[] = []
  let text = escapeHtml(src).replace(/```[\w-]*\n?([\s\S]*?)```/g, (_, code: string) => {
    blocks.push(`<pre><code>${code.replace(/\n$/, '')}</code></pre>`)
    return `\u0000${blocks.length - 1}\u0000`
  })
  text = text
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>')
    .replace(/(^|\s)(https?:\/\/[^\s<]+)/g, '$1<a href="$2" target="_blank" rel="noreferrer">$2</a>')
  const out: string[] = []
  let list: 'ul' | 'ol' | null = null
  for (const line of text.split('\n')) {
    const ul = line.match(/^\s*[-*•]\s+(.*)$/)
    const ol = line.match(/^\s*\d+[.)]\s+(.*)$/)
    const h = line.match(/^(#{1,3})\s+(.*)$/)
    if (ul || ol) {
      const kind = ul ? 'ul' : 'ol'
      if (list !== kind) {
        if (list) out.push(`</${list}>`)
        out.push(`<${kind}>`)
        list = kind
      }
      out.push(`<li>${(ul ?? ol)![1]}</li>`)
      continue
    }
    if (list) {
      out.push(`</${list}>`)
      list = null
    }
    if (h) out.push(`<h${h[1].length + 2}>${h[2]}</h${h[1].length + 2}>`)
    else if (line.trim() === '') out.push('')
    else out.push(`<p>${line}</p>`)
  }
  if (list) out.push(`</${list}>`)
  return out.join('\n').replace(/<p>\u0000(\d+)\u0000<\/p>|\u0000(\d+)\u0000/g, (_, a, b) => blocks[Number(a ?? b)])
}

export const STATUS_LABEL: Record<string, string> = {
  idle: 'Available',
  working: 'Working',
  waiting: 'Waiting on you',
  paused: 'Paused',
  queued: 'Queued',
  running: 'Running',
  waiting_approval: 'Needs approval',
  done: 'Done',
  failed: 'Failed'
}

export const STATUS_TONE: Record<string, 'neutral' | 'brand' | 'amber' | 'mint' | 'rose'> = {
  idle: 'mint',
  working: 'brand',
  waiting: 'amber',
  paused: 'neutral',
  queued: 'neutral',
  running: 'brand',
  waiting_approval: 'amber',
  done: 'mint',
  failed: 'rose'
}
