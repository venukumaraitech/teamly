import { app, type BrowserWindow } from 'electron'
import electronUpdater from 'electron-updater'
import type { UpdateState } from '@shared/types'

const { autoUpdater } = electronUpdater

/**
 * Keeps Teamly current from its GitHub releases: checks at launch and every few hours, downloads in the
 * background, and tells the window when a restart will install it. Off in development builds.
 */
export class Updater {
  state: UpdateState = { status: 'idle', version: app.getVersion() }
  private timer: NodeJS.Timeout | null = null

  constructor(private readonly window: () => BrowserWindow | null) {
    autoUpdater.autoDownload = true
    autoUpdater.autoInstallOnAppQuit = true
    autoUpdater.on('checking-for-update', () => this.set({ status: 'checking' }))
    autoUpdater.on('update-not-available', () => this.set({ status: 'current', checkedAt: new Date().toISOString() }))
    autoUpdater.on('update-available', (i) => this.set({ status: 'downloading', next: i.version, progress: 0 }))
    autoUpdater.on('download-progress', (p) => this.set({ status: 'downloading', progress: Math.round(p.percent) }))
    autoUpdater.on('update-downloaded', (i) => this.set({ status: 'ready', next: i.version, notes: typeof i.releaseNotes === 'string' ? i.releaseNotes.replace(/<[^>]+>/g, '').slice(0, 600) : undefined }))
    autoUpdater.on('error', (e) => this.set({ status: 'error', error: e?.message?.split('\n')[0] ?? 'Update failed' }))
  }

  start(): void {
    if (!app.isPackaged) {
      this.set({ status: 'dev' })
      return
    }
    setTimeout(() => void this.check(), 15_000)
    this.timer = setInterval(() => void this.check(), 4 * 60 * 60 * 1000)
  }

  async check(): Promise<UpdateState> {
    if (!app.isPackaged) return this.set({ status: 'dev' })
    if (this.state.status === 'downloading' || this.state.status === 'ready') return this.state
    await autoUpdater.checkForUpdates().catch((e: Error) => this.set({ status: 'error', error: e.message.split('\n')[0] }))
    return this.state
  }

  install(): void {
    if (this.state.status === 'ready') autoUpdater.quitAndInstall(false, true)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
  }

  private set(patch: Partial<UpdateState>): UpdateState {
    this.state = { ...this.state, ...patch, version: app.getVersion() }
    if (patch.status && patch.status !== 'error') delete this.state.error
    const w = this.window()
    if (w && !w.isDestroyed()) w.webContents.send('teamly:event', { type: 'update', state: this.state })
    return this.state
  }
}
