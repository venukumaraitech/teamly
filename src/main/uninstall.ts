import { app, shell } from 'electron'
import { spawn } from 'node:child_process'
import { existsSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import type { UninstallInfo } from '@shared/types'

/**
 * Removing Teamly from this computer. Each way Teamly can be installed is undone the way that platform expects:
 * the Windows installer's own uninstaller, the Store's Apps settings, moving the app to the Trash on macOS, or
 * deleting the AppImage on Linux. Data, when the person asks for it to go too, goes to the Recycle Bin / Trash,
 * never deleted outright, so a mistake can be undone.
 */

function bundlePath(): string {
  // .../Teamly.app/Contents/MacOS/Teamly → .../Teamly.app
  return resolve(process.execPath, '../../..')
}

function nsisUninstaller(): string {
  return join(dirname(process.execPath), `Uninstall ${app.getName()}.exe`)
}

/**
 * Folders that are Teamly's own and safe to remove: the app's config folder, and the workspace only when it is
 * a folder Teamly made for itself. A workspace someone pointed at a general folder (Documents, say) is kept.
 */
export function dataDirs(workspace: string): { remove: string[]; keep: string[] } {
  const remove = [app.getPath('userData')]
  const keep: string[] = []
  const own = resolve(workspace) === resolve(join(homedir(), 'Teamly')) || /teamly/i.test(basename(workspace))
  if (existsSync(workspace)) (own ? remove : keep).push(workspace)
  return { remove, keep }
}

export function uninstallInfo(workspace: string): UninstallInfo {
  const { remove, keep } = dataDirs(workspace)
  const base = { dataDirs: remove, keptDirs: keep }
  if (!app.isPackaged) return { ...base, method: 'dev', supported: false, note: 'This is a development build, so there is nothing installed to remove.' }
  if (process.platform === 'win32') {
    if (process.windowsStore) return { ...base, method: 'store', supported: true, note: 'Teamly came from the Microsoft Store. Windows will open Apps settings, where you choose Teamly and Uninstall.' }
    if (existsSync(nsisUninstaller())) return { ...base, method: 'nsis', supported: true, note: 'Teamly closes and its Windows uninstaller runs.' }
    return { ...base, method: 'portable', supported: false, note: 'This copy of Teamly was not installed with the installer. Close it and delete its folder.' }
  }
  if (process.platform === 'darwin') return { ...base, method: 'mac', supported: true, note: 'Teamly closes and moves itself to the Trash.' }
  if (process.env.APPIMAGE) return { ...base, method: 'appimage', supported: true, note: 'Teamly closes and moves its AppImage to the Trash.' }
  return { ...base, method: 'deb', supported: false, note: 'Teamly was installed as a package. Remove it with: sudo apt remove teamly' }
}

/** Starts the uninstall. Resolves once Teamly is about to quit; `quit` closes the app. */
export async function uninstall(workspace: string, removeData: boolean, quit: () => void, beforeQuit: () => Promise<void>): Promise<{ ok: boolean; message?: string }> {
  const info = uninstallInfo(workspace)
  if (!info.supported) return { ok: false, message: info.note }
  const dirs = removeData ? info.dataDirs : []

  if (info.method === 'store') {
    await shell.openExternal('ms-settings:appsfeatures')
    return { ok: true, message: 'Apps settings is open. Choose Teamly, then Uninstall.' }
  }

  if (info.method === 'nsis') {
    // Files in use can't be removed on Windows, so a small script waits for Teamly to exit, recycles the data,
    // then starts the uninstaller.
    const ps = join(tmpdir(), `teamly-uninstall-${Date.now()}.ps1`)
    const q = (s: string): string => `'${s.replace(/'/g, "''")}'`
    writeFileSync(
      ps,
      [
        `$p = ${process.pid}`,
        'while (Get-Process -Id $p -ErrorAction SilentlyContinue) { Start-Sleep -Milliseconds 300 }',
        'Start-Sleep -Seconds 1',
        'Add-Type -AssemblyName Microsoft.VisualBasic',
        ...dirs.map((d) => `if (Test-Path -LiteralPath ${q(d)}) { [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory(${q(d)}, 'OnlyErrorDialogs', 'SendToRecycleBin') }`),
        `Start-Process -FilePath ${q(nsisUninstaller())}`,
        'Remove-Item -LiteralPath $MyInvocation.MyCommand.Path -Force'
      ].join('\r\n'),
      'utf8'
    )
    spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', ps], { detached: true, stdio: 'ignore', windowsHide: true }).unref()
    await beforeQuit()
    setTimeout(quit, 200)
    return { ok: true }
  }

  // macOS and AppImage: open files can be moved, so everything goes to the Trash now.
  await beforeQuit()
  for (const d of dirs) await shell.trashItem(d).catch(() => undefined)
  await shell.trashItem(info.method === 'mac' ? bundlePath() : process.env.APPIMAGE!)
  setTimeout(quit, 200)
  return { ok: true }
}
