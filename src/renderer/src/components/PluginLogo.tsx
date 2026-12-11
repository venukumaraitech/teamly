import { useEffect, useState } from 'react'
import { api } from '../lib'
import { SkillIcon } from './SkillIcon'

/** Logos already fetched this session (null = the plugin has none). */
const known = new Map<string, string | null>()
const queue: (() => void)[] = []
let running = 0
const MAX_AT_ONCE = 6

function fetchLogo(name: string): Promise<string | null> {
  if (known.has(name)) return Promise.resolve(known.get(name)!)
  return new Promise((resolve) => {
    const run = (): void => {
      running++
      api
        .pluginLogo(name)
        .catch(() => null)
        .then((url) => {
          known.set(name, url)
          resolve(url)
        })
        .finally(() => {
          running--
          queue.shift()?.()
        })
    }
    if (running < MAX_AT_ONCE) run()
    else queue.push(run)
  })
}

/** The plugin's real logo (from its company), falling back to an icon that fits what it does. */
export function PluginLogo({ name, description, category, size = 36 }: { name: string; description?: string; category?: string; size?: number }) {
  const [url, setUrl] = useState<string | null>(known.get(name) ?? null)
  useEffect(() => {
    let live = true
    void fetchLogo(name).then((u) => live && setUrl(u))
    return () => {
      live = false
    }
  }, [name])
  if (!url) return <SkillIcon name={name} description={description} category={category} size={size} />
  return (
    <span className="flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#ececec] bg-white" style={{ width: size, height: size }}>
      <img src={url} alt="" className="h-[70%] w-[70%] object-contain" onError={() => setUrl(null)} />
    </span>
  )
}
