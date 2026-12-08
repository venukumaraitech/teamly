import { createAvatar } from '@dicebear/core'
import * as avataaars from '@dicebear/avataaars'
import { BUDDY_KEYS, type BuddyConfig, buddySvg } from './buddy'

/**
 * Teammate avatars are stored as one string:
 * - `face:<seed>`: a face generated from the seed
 * - `face:seed=...&top=bob&hairColor=2c1b18...`: a face built in the avatar maker
 * - `data:image/...`: an uploaded photo
 */
export type FaceConfig = {
  seed: string
  top?: string
  hairColor?: string
  skinColor?: string
  eyes?: string
  eyebrows?: string
  mouth?: string
  facialHair?: string
  facialHairColor?: string
  accessories?: string
  clothing?: string
  clothesColor?: string
  hatColor?: string
}

export const NONE = 'none'
const KEYS: (keyof FaceConfig)[] = ['seed', 'top', 'hairColor', 'skinColor', 'eyes', 'eyebrows', 'mouth', 'facialHair', 'facialHairColor', 'accessories', 'clothing', 'clothesColor', 'hatColor']

const props = avataaars.schema.properties as Record<string, { items?: { enum?: string[] }; default?: unknown }>
const list = (k: string): string[] => props[k]?.items?.enum ?? (props[k]?.default as string[]) ?? []

export const OPTIONS = {
  top: list('top'),
  hairColor: list('hairColor'),
  skinColor: list('skinColor'),
  eyes: list('eyes'),
  eyebrows: list('eyebrows'),
  mouth: list('mouth'),
  facialHair: list('facialHair'),
  facialHairColor: list('facialHairColor'),
  accessories: list('accessories'),
  clothing: list('clothing'),
  clothesColor: list('clothesColor'),
  hatColor: list('hatColor')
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

const one = (v: string | undefined): { list?: string[]; prob?: number } =>
  v === undefined ? {} : v === NONE ? { prob: 0 } : { list: [v], prob: 100 }

// Faces generated from a seed alone stick to friendly expressions; the avatar maker can pick any.
const FRIENDLY = {
  eyes: ['default', 'happy', 'side', 'squint', 'wink'],
  eyebrows: ['default', 'defaultNatural', 'raisedExcited', 'raisedExcitedNatural', 'flatNatural'],
  mouth: ['default', 'smile', 'twinkle', 'serious']
}

const cache = new Map<string, string>()

/** Renders a face config to an SVG data URI. Cached, since lists render many of these. */
export function faceUri(c: FaceConfig): string {
  const key = serializeFace(c)
  const hit = cache.get(key)
  if (hit) return hit
  const top = one(c.top)
  const beard = one(c.facialHair)
  const acc = one(c.accessories)
  const uri = createAvatar(avataaars, {
    seed: c.seed,
    ...(top.list && { top: top.list as never }),
    ...(top.prob !== undefined && { topProbability: top.prob }),
    ...(beard.list && { facialHair: beard.list as never }),
    ...(beard.prob !== undefined && { facialHairProbability: beard.prob }),
    ...(acc.list && { accessories: acc.list as never }),
    ...(acc.prob !== undefined && { accessoriesProbability: acc.prob }),
    ...(c.hairColor && { hairColor: [c.hairColor] }),
    ...(c.skinColor && { skinColor: [c.skinColor] }),
    eyes: (c.eyes ? [c.eyes] : FRIENDLY.eyes) as never,
    eyebrows: (c.eyebrows ? [c.eyebrows] : FRIENDLY.eyebrows) as never,
    mouth: (c.mouth ? [c.mouth] : FRIENDLY.mouth) as never,
    ...(c.facialHairColor && { facialHairColor: [c.facialHairColor] }),
    ...(c.clothing && { clothing: [c.clothing] as never }),
    ...(c.clothesColor && { clothesColor: [c.clothesColor] }),
    ...(c.hatColor && { hatColor: [c.hatColor] })
  }).toDataUri()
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

/** Turns an option id like "shortCurly" or "winterHat02" into "Short curly" / "Winter hat 2". */
export const labelFor = (id: string): string => {
  if (id === NONE) return 'None'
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
