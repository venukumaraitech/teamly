import { randomBytes, randomUUID } from 'node:crypto'

export const newId = (): string => randomUUID()
export const now = (): string => new Date().toISOString()
export const newToken = (): string => randomBytes(24).toString('base64url')

export function parseJson<T>(text: string | null | undefined, fallback: T): T {
  if (!text) return fallback
  try {
    return JSON.parse(text) as T
  } catch {
    return fallback
  }
}

export function truncate(text: string, max: number): string {
  return text.length <= max ? text : text.slice(0, max - 1) + '…'
}
