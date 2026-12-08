process.env.MEM0_TELEMETRY = 'false'

import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, safeStorage, shell, Tray } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { TeamlyCore } from './core'
import { handlers, SHELL_METHODS, type ShellApi } from './ipc'
import type { SecretBox } from './settings'

const isDev = !!process.env.ELECTRON_RENDERER_URL
let win: BrowserWindow | null = null
let tray: Tray | null = null
let core: TeamlyCore | null = null
let quitting = false

/** Where the workspace lives. Default ~/Teamly; the choice is kept in the app's own config. */
function locationFile(): string {
  return join(app.getPath('userData'), 'location.json')
}
function workspaceDir(): string {
  try {
    const v = JSON.parse(readFileSync(locationFile(), 'utf8')) as { workspaceDir?: string }
    if (v.workspaceDir) return v.workspaceDir
  } catch {}
  return join(homedir(), 'Teamly')
}

function modelsDir(): string {
  return app.isPackaged ? join(process.resourcesPath, 'models') : join(app.getAppPath(), 'resources', 'models')
}

const secretBox: SecretBox = {
  encrypt: (plain) =>
    safeStorage.isEncryptionAvailable() ? 'enc:' + safeStorage.encryptString(plain).toString('base64') : 'raw:' + Buffer.from(plain).toString('base64'),
  decrypt: (cipher) =>
    cipher.startsWith('enc:')
      ? safeStorage.decryptString(Buffer.from(cipher.slice(4), 'base64'))
      : Buffer.from(cipher.replace(/^raw:/, ''), 'base64').toString('utf8')
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 980,
    minHeight: 640,
    title: 'Teamly',
    backgroundColor: '#0F1115',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  win.on('close', (e) => {
    // Keep running in the tray so schedules, webhooks and Slack keep working.
    if (!quitting && tray) {
      e.preventDefault()
      win?.hide()
    }
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  if (isDev) void win.loadURL(process.env.ELECTRON_RENDERER_URL!)
  else void win.loadFile(join(__dirname, '../renderer/index.html'))
}

function createTray(): void {
  const icon = nativeImage.createFromPath(join(app.getAppPath(), 'build', 'tray.png'))
  tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon.resize({ width: 16, height: 16 }))
  tray.setToolTip('Teamly')
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open Teamly', click: () => (win ? win.show() : createWindow()) },
      { type: 'separator' },
      {
        label: 'Quit Teamly',
        click: () => {
          quitting = true
          app.quit()
        }
      }
    ])
  )
  tray.on('click', () => win?.show())
}

function registerIpc(c: TeamlyCore): void {
  const h = handlers(c) as Record<string, (...args: unknown[]) => unknown>
  for (const [name, fn] of Object.entries(h)) {
    ipcMain.handle(`teamly:${name}`, async (_e, ...args: unknown[]) => fn(...args))
  }
  const shellApi: ShellApi = {
    pickFiles: async () => {
      const r = await dialog.showOpenDialog(win!, { properties: ['openFile', 'multiSelections'] })
      return r.canceled ? [] : r.filePaths
    },
    openPath: async (p) => {
      await shell.openPath(p)
    },
    openExternal: async (url) => {
      if (/^https?:/.test(url)) await shell.openExternal(url)
    },
    chooseWorkspace: async () => {
      const r = await dialog.showOpenDialog(win!, { properties: ['openDirectory', 'createDirectory'], title: 'Choose where Teamly keeps its data' })
      if (r.canceled || !r.filePaths[0]) return null
      mkdirSync(app.getPath('userData'), { recursive: true })
      writeFileSync(locationFile(), JSON.stringify({ workspaceDir: r.filePaths[0] }))
      quitting = true
      app.relaunch()
      app.exit(0)
      return r.filePaths[0]
    }
  }
  for (const name of SHELL_METHODS) {
    const fn = shellApi[name] as (...a: unknown[]) => unknown
    ipcMain.handle(`teamly:${name}`, async (_e, ...args: unknown[]) => fn(...args))
  }
  c.store.events.on('event', (e) => {
    for (const w of BrowserWindow.getAllWindows()) w.webContents.send('teamly:event', e)
  })
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    win?.show()
    win?.focus()
  })

  app.whenReady().then(async () => {
    const dir = workspaceDir()
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
    core = new TeamlyCore({ workspaceDir: dir, modelsDir: modelsDir(), secretBox })
    registerIpc(core)
    createWindow()
    createTray()
    await core.start()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
      else win?.show()
    })
  })

  app.on('before-quit', () => {
    quitting = true
  })
  app.on('will-quit', () => {
    void core?.stop()
  })
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && !tray) app.quit()
  })
}
