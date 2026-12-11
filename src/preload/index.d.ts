import type { TeamlyApi } from '../main/ipc'

declare global {
  interface Window {
    teamly: TeamlyApi & { platform: string; pathForFile: (f: File) => string }
  }
}

export {}
