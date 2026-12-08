import { createAvatar } from '@dicebear/core'
import * as notionists from '@dicebear/notionists'
import { BUDDY_KEYS, type BuddyConfig, buddySvg } from './buddy'

/**
 * Teammate avatars are stored as one string:
 * - `face:<seed>`: a line-art portrait generated from the seed
 * - `face:seed=...&hair=variant12&bg=8a9a7b...`: a portrait built in the avatar maker
 * - `buddy:...`: the Teamly Bot mascot (see buddy.ts)
 * - `data:image/...`: an uploaded photo
 */
export type FaceConfig = {
  seed: string
  hair?: string
  eyes?: string
  brows?: string
  nose?: string
  lips?: string
  glasses?: string
  beard?: string
  body?: string
  gesture?: string
  bg?: string
}

export const NONE = 'none'
const KEYS: (keyof FaceConfig)[] = ['seed', 'hair', 'eyes', 'brows', 'nose', 'lips', 'glasses', 'beard', 'body', 'gesture', 'bg']

const props = notionists.schema.properties as Record<string, { items?: { enum?: string[] } }>
const list = (k: string): string[] => [...(props[k]?.items?.enum ?? [])].sort()

/** Muted card colors that suit black line art. */
export const FACE_BACKGROUNDS = ['8fa382', '8e8ab0', 'a39486', 'a9adb5', '86a3b8', 'c9ad8c', 'b89494', '9fb5a8', 'd6cfc4', 'f1efea']

export const OPTIONS = {
  hair: list('hair'),
  eyes: list('eyes'),
  brows: list('brows'),
  nose: list('nose'),
  lips: list('lips'),
  glasses: list('glasses'),
  beard: list('beard'),
  body: list('body'),
  gesture: list('gesture'),
  bg: FACE_BACKGROUNDS
}

export const isFace = (v: string): boolean => v.startsWith('face:')
export const isPhoto = (v: string): boolean => v.startsWith('data:image/')

export function parseFace(v: string): FaceConfig {
  const body = v.slice(5)
  if (!body.includes('=')) return { seed: body || 'teamly' }
  const p = new URLSearchParams(body)
  const out: FaceConfig = { seed: p.get('seed') ?? 'teamly' }
  for (const k of KEYS) {
    const val = p.get(k)
    if (val && k !== 'seed') out[k] = val
  }
  return out
}

export function serializeFace(c: FaceConfig): string {
  const p = new URLSearchParams()
  for (const k of KEYS) if (c[k]) p.set(k, c[k] as string)
  return `face:${p.toString()}`
}

function seededBg(seed: string): string {
  let h = 0
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0
  return FACE_BACKGROUNDS[h % 8]
}

/** Optional parts: a value turns the part on, "none" turns it off, unset leaves it to the seed. */
const optional = (name: string, v: string | undefined, seedProb: number): Record<string, unknown> =>
  v === undefined ? { [`${name}Probability`]: seedProb } : v === NONE ? { [`${name}Probability`]: 0 } : { [name]: [v], [`${name}Probability`]: 100 }

const cache = new Map<string, string>()

/** Renders a portrait config to an SVG data URI. Cached, since lists render many of these. */
export function faceUri(c: FaceConfig): string {
  const key = serializeFace(c)
  const hit = cache.get(key)
  if (hit) return hit
  const uri = createAvatar(notionists, {
    seed: c.seed,
    backgroundColor: [c.bg ?? seededBg(c.seed)],
    bodyIconProbability: 0,
    ...(c.hair && { hair: [c.hair] }),
    ...(c.eyes && { eyes: [c.eyes] }),
    ...(c.brows && { brows: [c.brows] }),
    ...(c.nose && { nose: [c.nose] }),
    ...(c.lips && { lips: [c.lips] }),
    ...(c.body && { body: [c.body] }),
    ...optional('glasses', c.glasses, 20),
    ...optional('beard', c.beard, 10),
    ...optional('gesture', c.gesture, 0)
  } as never).toDataUri()
  if (cache.size > 2000) cache.clear()
  cache.set(key, uri)
  return uri
}

export const isBuddy = (v: string): boolean => v.startsWith('buddy:')

export function parseBuddy(v: string): BuddyConfig {
  const body = v.slice(6)
  if (!body.includes('=')) return { seed: body || 'teamly' }
  const p = new URLSearchParams(body)
  const out: BuddyConfig = { seed: p.get('seed') ?? 'teamly' }
  for (const k of BUDDY_KEYS) {
    const val = p.get(k)
    if (val && k !== 'seed') out[k] = val
  }
  return out
}

export function serializeBuddy(c: BuddyConfig): string {
  const p = new URLSearchParams()
  for (const k of BUDDY_KEYS) if (c[k]) p.set(k, c[k] as string)
  return `buddy:${p.toString()}`
}

export function buddyUri(c: BuddyConfig, crop: boolean): string {
  const key = `${crop ? 'c' : 'f'}${serializeBuddy(c)}`
  const hit = cache.get(key)
  if (hit) return hit
  const uri = `data:image/svg+xml;utf8,${encodeURIComponent(buddySvg(c, crop))}`
  if (cache.size > 2000) cache.clear()
  cache.set(key, uri)
  return uri
}

/** Image source for an avatar value. `crop` shows only the head for a Buddy (small circles). */
export const avatarSrc = (v: string, crop = true): string | null =>
  isPhoto(v) ? v : isFace(v) ? faceUri(parseFace(v)) : isBuddy(v) ? buddyUri(parseBuddy(v), crop) : null

/** Turns an option id like "variant07" or "waveOkLongArms" into "7" / "Wave ok long arms". */
export const labelFor = (id: string): string => {
  if (id === NONE) return 'None'
  const v = /^variant0*(\d+)$/.exec(id)
  if (v) return `Style ${v[1]}`
  const s = id.replace(/0?(\d+)$/, ' $1').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/** Resizes an uploaded image to a 256px square JPEG data URL. */
export async function photoFromFile(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image()
      i.onload = () => res(i)
      i.onerror = () => rej(new Error('That file is not an image Teamly can read.'))
      i.src = url
    })
    const side = Math.min(img.width, img.height)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 256
    canvas.getContext('2d')!.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 256, 256)
    return canvas.toDataURL('image/jpeg', 0.85)
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Background color behind a portrait, so wide cards can extend it past the square image. */
export function avatarBg(v: string): string | undefined {
  if (!isFace(v)) return undefined
  const c = parseFace(v)
  return `#${c.bg ?? seededBg(c.seed)}`
}
