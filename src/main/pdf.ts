import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BrowserWindow } from 'electron'

/** Prints an HTML page to PDF in a hidden window that runs no scripts and cannot navigate away. */
export async function renderPdf(html: string): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), 'teamly-pdf-'))
  const file = join(dir, 'document.html')
  await writeFile(file, html, 'utf8')
  const win = new BrowserWindow({
    show: false,
    webPreferences: { javascript: false, sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false }
  })
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  try {
    const load = win.loadFile(file)
    const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error('The PDF page took more than 60 seconds to load.')), 60_000))
    await Promise.race([load, timeout])
    return await win.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true })
  } finally {
    win.destroy()
    void rm(dir, { recursive: true, force: true })
  }
}

/** Renders an HTML page (or SVG) to a PNG of its full height, in a hidden window that cannot navigate. */
export async function renderImage(html: string): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), 'teamly-img-'))
  const file = join(dir, 'page.html')
  await writeFile(file, html.replace(/<script[\s\S]*?<\/script>/gi, ''), 'utf8')
  const win = new BrowserWindow({ show: false, width: 1200, height: 800, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, offscreen: true } })
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  try {
    await win.loadFile(file)
    // Page scripts are stripped and blocked by its CSP; this measurement runs from the app, not the page.
    const h = Number(await win.webContents.executeJavaScript('Math.ceil(document.documentElement.scrollHeight)'))
    win.setContentSize(1200, Math.min(Math.max(h || 800, 100), 16000))
    await new Promise((r) => setTimeout(r, 150))
    return (await win.webContents.capturePage()).toPNG()
  } finally {
    win.destroy()
    void rm(dir, { recursive: true, force: true })
  }
}
