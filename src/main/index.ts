process.env.MEM0_TELEMETRY = 'false'

import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, powerSaveBlocker, safeStorage, shell, Tray } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { TeamlyCore } from './core'
import { BrowserRecorder } from './recorder'
import { handlers, SHELL_METHODS, type ShellApi } from './ipc'
import { renderImage, renderPdf } from './pdf'
import { uninstall, uninstallInfo } from './uninstall'
import { Updater } from './updater'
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

function defaultSkillsDir(): string {
  return app.isPackaged ? join(process.resourcesPath, 'default-skills') : join(app.getAppPath(), 'resources', 'default-skills')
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

/** Interface size, remembered between launches. 110% by default so text is comfortable to read. */
const zoomFile = (): string => join(app.getPath('userData'), 'zoom.json')
function savedZoom(): number {
  try {
    const z = Number(JSON.parse(readFileSync(zoomFile(), 'utf8')).zoom)
    return z >= 0.8 && z <= 1.5 ? z : 1.1
  } catch {
    return 1.1
  }
}
function setZoom(z: number): number {
  const next = Math.round(Math.min(1.5, Math.max(0.8, z)) * 100) / 100
  win?.webContents.setZoomFactor(next)
  mkdirSync(app.getPath('userData'), { recursive: true })
  writeFileSync(zoomFile(), JSON.stringify({ zoom: next }))
  return next
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 980,
    minHeight: 640,
    title: 'Teamly',
    backgroundColor: '#ffffff',
    // No native title bar: the app draws its own top area (see .drag regions in the UI).
    // On Windows/Linux the min/max/close buttons are overlaid in the app's own colors.
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
    ...(process.platform !== 'darwin' ? { titleBarOverlay: { color: '#00000000', symbolColor: '#55555c', height: 36 } } : {}),
    icon: app.isPackaged ? undefined : join(app.getAppPath(), 'build', 'icon.png'),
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
  win.webContents.on('did-finish-load', () => win?.webContents.setZoomFactor(savedZoom()))
  // Ctrl/Cmd + and − change the interface size; Ctrl/Cmd 0 resets it.
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown' || !(input.control || input.meta)) return
    const z = win!.webContents.getZoomFactor()
    if (input.key === '=' || input.key === '+') setZoom(z + 0.1)
    else if (input.key === '-') setZoom(z - 0.1)
    else if (input.key === '0') setZoom(1.1)
    else return
    e.preventDefault()
  })
  if (isDev) void win.loadURL(process.env.ELECTRON_RENDERER_URL!)
  else void win.loadFile(join(__dirname, '../renderer/index.html'))
}

function createTray(): void {
  const icon = nativeImage.createFromPath(app.isPackaged ? join(process.resourcesPath, 'tray.png') : join(app.getAppPath(), 'build', 'tray.png'))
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

let awakeBlocker: number | null = null
/** Launch at login, and keep the computer awake while a teammate is working (both from Settings). */
function applySystemPrefs(c: TeamlyCore): void {
  const s = c.settings.get()
  if (app.isPackaged && app.getLoginItemSettings().openAtLogin !== s.launchAtLogin) app.setLoginItemSettings({ openAtLogin: s.launchAtLogin })
  const busy = s.keepAwake && c.store.listTeammates().some((t) => t.status === 'working')
  if (busy && awakeBlocker === null) awakeBlocker = powerSaveBlocker.start('prevent-app-suspension')
  if (!busy && awakeBlocker !== null) {
    powerSaveBlocker.stop(awakeBlocker)
    awakeBlocker = null
  }
}

const updater = new Updater(() => win)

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
    updateState: async () => updater.state,
    checkForUpdates: async () => updater.check(),
    installUpdate: async () => {
      quitting = true
      updater.install()
    },
    getZoom: async () => savedZoom(),
    setZoom: async (z) => setZoom(z),
    showInFolder: async (p) => {
      shell.showItemInFolder(p)
    },
    openExternal: async (url) => {
      if (/^https?:/.test(url)) await shell.openExternal(url)
    },
    pickFolder: async (title) => {
      const r = await dialog.showOpenDialog(win!, { properties: ['openDirectory', 'createDirectory'], title: title ?? 'Choose a folder' })
      return r.canceled || !r.filePaths[0] ? null : r.filePaths[0]
    },
    uninstallInfo: async () => uninstallInfo(workspaceDir()),
    uninstall: async (removeData) =>
      uninstall(
        workspaceDir(),
        removeData,
        () => {
          quitting = true
          app.exit(0)
        },
        async () => {
          updater.stop()
          await core?.stop().catch(() => undefined)
        }
      ),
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
    if (win && !win.isDestroyed()) win.webContents.send('teamly:event', e)
    if (e.type === 'task' || e.type === 'teammate' || e.type === 'connectors') applySystemPrefs(c)
  })
  applySystemPrefs(c)
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    win?.show()
    win?.focus()
  })

  app.whenReady().then(async () => {
    try {
      const dir = workspaceDir()
      if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
      const recorder = new BrowserRecorder((state, url, steps) => core?.store.emit({ type: 'recorder', state, url, steps }))
      core = new TeamlyCore({
        browser: recorder,
        renderPdf,
        renderImage,
        workspaceDir: dir,
        modelsDir: modelsDir(),
        defaultSkillsDir: defaultSkillsDir(),
        secretBox,
        openUrl: (url) => {
          if (/^https?:/.test(url)) void shell.openExternal(url)
        }
      })
      registerIpc(core)
      // Drop Electron's stock File/Edit/View/Window menu on Windows/Linux.
      if (process.platform !== 'darwin') Menu.setApplicationMenu(null)
      createWindow()
      createTray()
      await core.start()
      updater.start()
      app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) createWindow()
        else win?.show()
      })
    } catch (e) {
      // Without this, a startup failure leaves a windowless process holding the
      // single-instance lock, so every later launch silently does nothing.
      dialog.showErrorBox('Teamly could not start', (e as Error)?.stack ?? String(e))
      quitting = true
      app.exit(1)
    }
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
