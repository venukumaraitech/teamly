import { BrowserWindow, type WebContents } from 'electron'
import type { RecordedStep, Recording } from '@shared/types'

/** Logins made while recording are kept here, so replays run signed in. Separate from the app itself. */
const PARTITION = 'persist:teamly-browser'
const MARK = '__teamly_rec__'
const STEP_TIMEOUT_MS = 15_000

/**
 * Runs inside the page being recorded. Reports clicks, typing, choices and Enter presses
 * through console messages (the window has no preload or Node access). Password values are
 * never recorded: they become a {{password}} placeholder.
 */
const RECORDER_SCRIPT = `(() => {
  if (window.${MARK}) return; window.${MARK} = true;
  const send = (s) => console.log('${MARK}' + JSON.stringify(s));
  const unique = (sel) => { try { return document.querySelectorAll(sel).length === 1 } catch { return false } };
  const fieldLabel = (el) => {
    const byFor = el.id && document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
    return el.getAttribute('aria-label') || (byFor && byFor.innerText) || (el.closest('label') && el.closest('label').innerText) || el.getAttribute('placeholder') || el.getAttribute('name') || el.id || el.tagName.toLowerCase();
  };
  // Never use a field's value as its label: it may be a password or private text.
  const label = (el) => (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && !/^(submit|button)$/.test(el.type)
    ? fieldLabel(el)
    : el.getAttribute('aria-label') || el.innerText || (el.type === 'submit' || el.type === 'button' ? el.value : '') || el.getAttribute('title') || ''
  ).trim().replace(/\\s+/g, ' ').slice(0, 60);
  const selector = (el) => {
    if (el.id && !/\\d{3,}/.test(el.id) && unique('#' + CSS.escape(el.id))) return '#' + CSS.escape(el.id);
    for (const a of ['data-testid', 'data-test', 'name', 'aria-label', 'placeholder']) {
      const v = el.getAttribute(a);
      if (v) { const s = el.tagName.toLowerCase() + '[' + a + '="' + v.replace(/"/g, '\\\\"') + '"]'; if (unique(s)) return s; }
    }
    const t = (el.innerText || '').trim();
    if (t && t.length < 50 && /^(A|BUTTON)$/.test(el.tagName)) return 'text=' + el.tagName.toLowerCase() + '|' + t;
    const parts = [];
    for (let e = el; e && e.nodeType === 1 && e !== document.body; e = e.parentElement) {
      let p = e.tagName.toLowerCase();
      const sib = e.parentElement ? [...e.parentElement.children].filter((c) => c.tagName === e.tagName) : [];
      if (sib.length > 1) p += ':nth-of-type(' + (sib.indexOf(e) + 1) + ')';
      parts.unshift(p);
      if (e.id && !/\\d{3,}/.test(e.id)) { parts[0] = '#' + CSS.escape(e.id); break; }
    }
    return parts.join(' > ');
  };
  const typed = (el) => el.type === 'password' ? '{{password}}' : el.value;
  document.addEventListener('click', (e) => {
    const el = e.target.closest('a,button,[role=button],[role=link],[role=tab],[role=menuitem],input[type=submit],input[type=button],input[type=checkbox],input[type=radio],label,summary,[onclick]') || e.target;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && !/^(submit|button|checkbox|radio)$/.test(el.type)) return;
    send({ kind: 'click', selector: selector(el), label: label(el) });
  }, true);
  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.tagName === 'SELECT') send({ kind: 'select', selector: selector(el), value: el.value, label: label(el) });
    else if (/^(INPUT|TEXTAREA)$/.test(el.tagName) && !/^(submit|button|checkbox|radio|file)$/.test(el.type)) send({ kind: 'type', selector: selector(el), value: typed(el), label: label(el) });
  }, true);
  document.addEventListener('keydown', (e) => {
    const el = e.target;
    if (e.key !== 'Enter' || !/^(INPUT)$/.test(el.tagName)) return;
    send({ kind: 'type', selector: selector(el), value: typed(el), label: label(el) });
    send({ kind: 'press', selector: selector(el), value: 'Enter', label: label(el) });
  }, true);
})()`

/** Finds an element for a recorded selector, including the text=tag|Label form. Runs in the page. */
const FIND = `(sel) => {
  if (sel.startsWith('text=')) {
    const [tag, text] = sel.slice(5).split('|');
    return [...document.querySelectorAll(tag + ',[role=button],[role=link]')].find((e) => (e.innerText || '').trim() === text && e.offsetParent !== null) || null;
  }
  try { return document.querySelector(sel) } catch { return null }
}`

const fill = (text: string | undefined, values: Record<string, string>): string =>
  (text ?? '').replace(/\{\{\s*([\w-]+)\s*\}\}/g, (_m, k: string) => values[k] ?? '')

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

function waitForLoad(wc: WebContents, timeout = STEP_TIMEOUT_MS): Promise<void> {
  if (!wc.isLoading()) return Promise.resolve()
  return new Promise((resolve) => {
    const t = setTimeout(resolve, timeout)
    wc.once('did-stop-loading', () => {
      clearTimeout(t)
      resolve()
    })
  })
}

/** Records browser routines in a separate window and replays them for teammates. */
export class BrowserRecorder {
  private win: BrowserWindow | null = null
  private steps: RecordedStep[] = []
  private startUrl = ''
  private lastPress = 0

  constructor(private readonly onChange: (state: 'recording' | 'stopped', url: string, steps: RecordedStep[]) => void) {}

  get recording(): boolean {
    return !!this.win && !this.win.isDestroyed()
  }

  start(url: string): void {
    const target = normaliseUrl(url)
    this.stopWindow()
    this.steps = []
    this.startUrl = target
    const win = new BrowserWindow({
      width: 1200,
      height: 820,
      title: 'Teamly · Recording',
      autoHideMenuBar: true,
      webPreferences: { partition: PARTITION, sandbox: true, contextIsolation: true, nodeIntegration: false }
    })
    this.win = win
    const wc = win.webContents
    wc.setWindowOpenHandler(({ url: u }) => {
      // Keep popups in the recorded window so the routine stays one straight line.
      void wc.loadURL(u)
      return { action: 'deny' }
    })
    wc.on('dom-ready', () => void wc.executeJavaScript(RECORDER_SCRIPT).catch(() => undefined))
    wc.on('console-message', (e: unknown, ...legacy: unknown[]) => {
      const message = (e as { message?: string }).message ?? String(legacy[1] ?? '')
      if (!message.startsWith(MARK)) return
      try {
        this.add(JSON.parse(message.slice(MARK.length)) as RecordedStep)
      } catch {
        // ignore malformed messages from the page
      }
    })
    // A navigation that no click or Enter caused (a link opened by script, a redirect) is not a step;
    // ones the person starts from Teamly's address bar are added by go().
    win.on('closed', () => {
      this.win = null
      this.onChange('stopped', this.startUrl, this.steps)
    })
    void wc.loadURL(target)
    this.onChange('recording', target, this.steps)
  }

  /** Opens another address while recording (the window has no address bar of its own). */
  go(url: string): void {
    if (!this.win || this.win.isDestroyed()) throw new Error('Not recording.')
    const target = normaliseUrl(url)
    this.add({ kind: 'navigate', url: target, label: target })
    void this.win.webContents.loadURL(target)
  }

  stop(): { startUrl: string; steps: RecordedStep[] } {
    const out = { startUrl: this.startUrl, steps: [...this.steps] }
    this.stopWindow()
    return out
  }

  private stopWindow(): void {
    if (this.win && !this.win.isDestroyed()) this.win.close()
    this.win = null
  }

  private add(step: RecordedStep): void {
    const prev = this.steps.at(-1)
    const now = Date.now()
    // The same value typed into the same field again (a change event after Enter) adds nothing.
    if (step.kind === 'type' && this.steps.slice(-3).some((s) => s.kind === 'type' && s.selector === step.selector && s.value === step.value)) return
    // Pressing Enter in a form makes the browser click its submit button; replaying both would submit twice.
    if (step.kind === 'click' && now - this.lastPress < 600) return
    // Typing into the same field twice in a row keeps only the final value.
    if (step.kind === 'type' && prev?.kind === 'type' && prev.selector === step.selector) this.steps.pop()
    if (step.kind === 'press') this.lastPress = now
    this.steps.push(step)
    this.onChange('recording', this.startUrl, this.steps)
  }

  /** Replays a recording in a visible window, then returns the address and text of the page it ends on. */
  async replay(rec: Recording, values: Record<string, string>): Promise<string> {
    const win = new BrowserWindow({
      width: 1200,
      height: 820,
      title: `Teamly · Replaying "${rec.name}"`,
      autoHideMenuBar: true,
      show: true,
      webPreferences: { partition: PARTITION, sandbox: true, contextIsolation: true, nodeIntegration: false }
    })
    const wc = win.webContents
    wc.setWindowOpenHandler(({ url }) => {
      void wc.loadURL(url)
      return { action: 'deny' }
    })
    try {
      await wc.loadURL(normaliseUrl(fill(rec.startUrl, values)))
      for (const [i, step] of rec.steps.entries()) {
        if (win.isDestroyed()) throw new Error('The replay window was closed.')
        await waitForLoad(wc)
        const what = `Step ${i + 1} (${step.kind}${step.label ? ` "${step.label}"` : ''})`
        if (step.kind === 'navigate') {
          await wc.loadURL(normaliseUrl(fill(step.url, values)))
          continue
        }
        const found = await this.waitFor(wc, step.selector ?? '')
        if (!found) throw new Error(`${what}: could not find it on ${wc.getURL()}. The page may have changed; record the routine again.`)
        const sel = JSON.stringify(step.selector)
        const val = JSON.stringify(fill(step.value, values))
        await wc.executeJavaScript(`(() => {
          const el = (${FIND})(${sel}); if (!el) return false;
          el.scrollIntoView({ block: 'center' });
          const kind = ${JSON.stringify(step.kind)}, value = ${val};
          if (kind === 'click') { el.focus?.(); el.click(); }
          else if (kind === 'type' || kind === 'select') {
            el.focus?.();
            const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
            Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
          } else if (kind === 'press') {
            for (const t of ['keydown', 'keypress', 'keyup']) el.dispatchEvent(new KeyboardEvent(t, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
            if (el.form) el.form.requestSubmit ? el.form.requestSubmit() : el.form.submit();
          }
          return true;
        })()`)
        // Give the page a moment to react (route change, request, re-render) before the next step.
        await sleep(step.kind === 'type' ? 150 : 700)
      }
      await waitForLoad(wc)
      await sleep(800)
      const text = (await wc.executeJavaScript(`document.body ? document.body.innerText : ''`)) as string
      return `Replayed "${rec.name}" (${rec.steps.length} steps). Ended on ${wc.getURL()}\n\n${text.replace(/\n{3,}/g, '\n\n').trim()}`
    } finally {
      // Leave the window briefly so the person can see where it ended, then close it.
      setTimeout(() => {
        if (!win.isDestroyed()) win.close()
      }, 4000)
    }
  }

  private async waitFor(wc: WebContents, selector: string): Promise<boolean> {
    const until = Date.now() + STEP_TIMEOUT_MS
    while (Date.now() < until) {
      const ok = (await wc.executeJavaScript(`!!(${FIND})(${JSON.stringify(selector)})`).catch(() => false)) as boolean
      if (ok) return true
      await sleep(300)
    }
    return false
  }
}

export function normaliseUrl(url: string): string {
  const u = url.trim()
  if (!u) throw new Error('Enter a web address.')
  const withScheme = /^[a-z]+:\/\//i.test(u) ? u : `https://${u}`
  if (!/^https?:\/\//i.test(withScheme)) throw new Error('Only http and https addresses can be recorded.')
  return withScheme
}
