import { Check, Copy, FolderOpen } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { SecretName, Settings, UninstallInfo } from '@shared/types'
import { ModelPicker } from '../components/ModelPicker'
import { UpdateSettings } from '../components/UpdatePill'
import { Badge, Button, Card, ErrorNote, Field, Input, PageHeader, Toggle, cx } from '../components/ui'

const LANGUAGES = ['auto', 'English', 'Hindi', 'Telugu', 'Tamil', 'Kannada', 'Malayalam', 'Marathi', 'Bengali', 'Spanish', 'French', 'German', 'Portuguese', 'Japanese', 'Chinese', 'Arabic']

function Switch({ title, hint, checked, onChange }: { title: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-start justify-between gap-6">
      <div>
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs text-ink-400">{hint}</p>
      </div>
      <Toggle checked={checked} onChange={onChange} label={title} />
    </div>
  )
}
import { api, useData } from '../lib'

function Secret({ label, name, has, placeholder, hint, onSave }: { label: string; name: SecretName; has: boolean; placeholder: string; hint?: React.ReactNode; onSave: (n: SecretName, v: string) => Promise<void> }) {
  const [v, setV] = useState('')
  const [ok, setOk] = useState(false)
  return (
    <Field label={label} hint={hint}>
      <div className="flex gap-2">
        <Input type="password" value={v} onChange={(e) => { setV(e.target.value); setOk(false) }} placeholder={has ? '•••••••••••• saved' : placeholder} />
        <Button disabled={!v} onClick={() => void onSave(name, v).then(() => { setV(''); setOk(true) })}>
          {ok ? <Check size={14} /> : 'Save'}
        </Button>
        {has && (
          <Button variant="ghost" onClick={() => void onSave(name, '')}>
            Remove
          </Button>
        )}
      </div>
    </Field>
  )
}

function Section({ title, hint, status, children }: { title: string; hint?: string; status?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Card className="p-6">
      <div className="mb-5 flex items-start justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold">{title}</h2>
          {hint && <p className="mt-0.5 text-xs text-ink-400">{hint}</p>}
        </div>
        {status}
      </div>
      <div className="space-y-4">{children}</div>
    </Card>
  )
}

export function SettingsPage() {
  const s = useData(() => api.settings(), [])
  const c = useData(() => api.connectors(), [], (e) => e.type === 'connectors')
  const info = useData(() => api.apiInfo(), [])
  const [local, setLocal] = useState<Settings | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    setLocal(s.data)
  }, [s.data])
  if (!local) return null

  const save = async (patch: Parameters<typeof api.updateSettings>[0]): Promise<void> => {
    setErr(null)
    try {
      s.setData(await api.updateSettings(patch))
      info.reload()
    } catch (e) {
      setErr((e as Error).message)
    }
  }
  const saveSecret = (n: SecretName, v: string): Promise<void> => save({ secrets: { [n]: v } })
  const tone = (x?: string): 'mint' | 'amber' | 'rose' | 'neutral' => (x === 'connected' || x === 'ready' || x === 'listening' ? 'mint' : x === 'connecting' || x === 'loading' ? 'amber' : x === 'error' ? 'rose' : 'neutral')
  const curl = info.data ? `curl -X POST http://127.0.0.1:${info.data.port}/api/teammates/Ada/tasks \\\n  -H "Authorization: Bearer ${info.data.token}" \\\n  -d '{"text":"Summarise open issues in acme/app"}'` : ''

  return (
    <div className="mx-auto w-full max-w-[960px]">
      <PageHeader title="Settings" subtitle="Everything here is stored on this computer. Keys are encrypted with your system keychain." />
      <div className="space-y-5 px-10 py-6">
        <ErrorNote>{err}</ErrorNote>

        <Section title="Updates" hint="Teamly downloads new versions in the background from its GitHub releases and installs them when you restart.">
          <UpdateSettings />
        </Section>

        <Section title="Preferences" hint="How teammates talk and learn, and how Teamly runs on this computer.">
          <Field label="Your name" hint="Shown in the sidebar and used by your personal avatar.">
            <Input
              defaultValue={local.userName}
              onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== local.userName && void save({ userName: e.target.value.trim() })}
              className="w-64"
            />
          </Field>
          <Field label="Welcome tour" hint="Walk through setup again: your name, AI connection and first teammates. Nothing is deleted.">
            <Button onClick={() => (location.hash = '#/welcome')}>Replay onboarding</Button>
          </Field>
          <Field label="Interface size" hint="Makes text and spacing larger or smaller. Ctrl + and Ctrl − work anywhere; Ctrl 0 resets.">
            <ZoomPicker />
          </Field>
          <Field label="Reply language" hint="The language teammates answer in.">
            <select
              value={local.responseLanguage}
              onChange={(e) => void save({ responseLanguage: e.target.value })}
              className="h-9 w-64 rounded-lg border border-ink-700 bg-ink-950 px-3 text-sm focus:border-brand-500 focus:outline-none"
            >
              {LANGUAGES.map((l) => (
                <option key={l} value={l}>
                  {l === 'auto' ? 'Same as the message' : l}
                </option>
              ))}
            </select>
          </Field>
          <Switch
            title="Self-evolving skills"
            hint="After a long task that went well, a teammate may turn what it did into a reusable skill. You'll see them on the Skills page."
            checked={local.selfEvolve}
            onChange={(v) => void save({ selfEvolve: v })}
          />
          <Switch title="Launch at login" hint="Start Teamly in the tray when you sign in, so schedules and Slack keep working." checked={local.launchAtLogin} onChange={(v) => void save({ launchAtLogin: v })} />
          <Switch title="Keep the computer awake" hint="Stop the computer from sleeping while a teammate is working." checked={local.keepAwake} onChange={(v) => void save({ keepAwake: v })} />
        </Section>

        <Section title="Workspace folder" hint="Teammates, chats, memory, knowledge and files live here.">
          <div className="flex items-center gap-2 rounded-lg border border-ink-700 bg-ink-950 px-3 py-2.5 font-mono text-xs">
            <FolderOpen size={14} className="text-ink-400" />
            <span className="flex-1 truncate">{local.workspaceDir}</span>
            <button className="text-ink-300 hover:text-ink-100" onClick={() => void api.openPath(local.workspaceDir)}>
              Open
            </button>
            <button className="text-brand-300 hover:underline" onClick={() => void api.chooseWorkspace()}>
              Change
            </button>
          </div>
          <p className="text-xs text-ink-400">Changing the folder restarts Teamly with the data in the new folder. Existing data is not moved.</p>
        </Section>

        <Section title="AI model · NVIDIA NIM" hint="Bring your own key. Any OpenAI-compatible endpoint works too, including a self-hosted NIM." status={<Badge tone={local.hasNimKey ? 'mint' : 'amber'}>{local.hasNimKey ? 'Key saved' : 'No key'}</Badge>}>
          <Secret label="NIM API key" name="nimKey" has={local.hasNimKey} placeholder="nvapi-…" onSave={saveSecret} hint={<button className="text-brand-300 hover:underline" onClick={() => void api.openExternal('https://build.nvidia.com')}>Get a key at build.nvidia.com</button>} />
          <Field label="Base URL">
            <div className="flex gap-2">
              <Input value={local.nimBaseUrl} onChange={(e) => setLocal({ ...local, nimBaseUrl: e.target.value })} />
              <Button onClick={() => void save({ nimBaseUrl: local.nimBaseUrl })}>Save</Button>
            </div>
          </Field>
          <Field label="Default model" hint="Used by teammates that don't pick their own.">
            <ModelPicker value={local.defaultModel} onChange={(m) => { setLocal({ ...local, defaultModel: m }); void save({ defaultModel: m }) }} enabled={local.hasNimKey} />
          </Field>
        </Section>

        <Section title="Memory · Mem0" hint="Local mode runs Mem0 on this computer with the bundled embedding model. Platform mode uses your Mem0 cloud account." status={<Badge tone={tone(c.data?.embedder)}>embedder {c.data?.embedder}</Badge>}>
          <div className="grid grid-cols-2 gap-2">
            {(['local', 'platform'] as const).map((m) => (
              <button key={m} onClick={() => void save({ memoryMode: m })} className={`rounded-lg border px-3 py-2.5 text-left text-sm ${local.memoryMode === m ? 'border-brand-500 bg-brand-500/10' : 'border-ink-700'}`}>
                <p className="font-medium">{m === 'local' ? 'On this computer' : 'Mem0 Platform'}</p>
                <p className="text-xs text-ink-400">{m === 'local' ? 'Private, offline embeddings' : 'Hosted by Mem0, needs an API key'}</p>
              </button>
            ))}
          </div>
          {local.memoryMode === 'platform' && <Secret label="Mem0 API key" name="mem0Key" has={local.hasMem0Key} placeholder="m0-…" onSave={saveSecret} />}
          {c.data?.embedderError && <p className="text-xs text-rose-400">{c.data.embedderError}</p>}
        </Section>

        <Section title="Slack (optional)" hint="Teamly has its own team chat, so you don't need Slack. Connect it only if your team also wants to talk to teammates there. Create a Slack app with Socket Mode on, add the bot to channels, then paste its two tokens. Mention the bot (optionally with a teammate's name) to give work." status={<Badge tone={tone(c.data?.slack)}>{c.data?.slack}</Badge>}>
          <Secret label="Bot token" name="slackBotToken" has={local.hasSlackBotToken} placeholder="xoxb-…" onSave={saveSecret} />
          <Secret label="App-level token (Socket Mode)" name="slackAppToken" has={local.hasSlackAppToken} placeholder="xapp-…" onSave={saveSecret} />
          {c.data?.slackError && <p className="text-xs text-rose-400">{c.data.slackError}</p>}
        </Section>

        <Section title="GitHub" hint="A fine-grained personal access token with access to the repos teammates should work in." status={<Badge tone={tone(c.data?.github)}>{c.data?.githubUser ? `@${c.data.githubUser}` : c.data?.github}</Badge>}>
          <Secret label="Personal access token" name="githubToken" has={local.hasGithubToken} placeholder="github_pat_…" onSave={saveSecret} />
        </Section>

        <Section title="Local API and webhooks" hint="Other tools on this computer can hand work to teammates. Bound to 127.0.0.1 only." status={<Badge tone={tone(c.data?.api)}>{c.data?.api}</Badge>}>
          <Field label="Port">
            <div className="flex gap-2">
              <Input type="number" value={local.apiPort} onChange={(e) => setLocal({ ...local, apiPort: Number(e.target.value) })} className="w-32" />
              <Button onClick={() => void save({ apiPort: local.apiPort })}>Save</Button>
            </div>
          </Field>
          <div className="relative">
            <pre className="overflow-x-auto rounded-lg border border-ink-700 bg-ink-950 p-3 text-[11.5px] text-ink-300">{curl}</pre>
            <button onClick={() => { void navigator.clipboard.writeText(curl); setCopied(true) }} className="absolute right-2 top-2 rounded p-1 text-ink-400 hover:text-ink-100" aria-label="Copy">
              {copied ? <Check size={13} /> : <Copy size={13} />}
            </button>
          </div>
        </Section>

        <Section title="Uninstall Teamly" hint="Remove Teamly from this computer. Your teammates, chats and files stay unless you choose to remove them too.">
          <UninstallTeamly />
        </Section>
      </div>
    </div>
  )
}

/** Removes Teamly the way this platform expects. Data goes to the Recycle Bin / Trash, so it can be restored. */
function UninstallTeamly() {
  const [info, setInfo] = useState<UninstallInfo | null>(null)
  const [removeData, setRemoveData] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  useEffect(() => {
    // A window whose preload predates this feature (an app restart away) has no uninstall API: show nothing then.
    if (typeof api.uninstallInfo !== 'function') return
    void api.uninstallInfo().then(setInfo, () => setInfo(null))
  }, [])
  if (!info) return null
  const go = async (): Promise<void> => {
    setBusy(true)
    const r = await api.uninstall(removeData).catch((e: Error) => ({ ok: false, message: e.message }))
    setBusy(false)
    setConfirming(false)
    if (r.message) setMessage(r.message)
  }
  return (
    <div className="space-y-3">
      <p className="text-[13px] text-ink-300">{info.note}</p>
      {info.supported && (
        <>
          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-ink-700 bg-ink-850 px-3.5 py-3">
            <input type="checkbox" className="mt-0.5 accent-rose-500" checked={removeData} onChange={(e) => setRemoveData(e.target.checked)} />
            <span className="text-[13px]">
              <span className="font-medium text-ink-100">Also remove my teammates, chats, memory and files</span>
              <span className="mt-1 block text-ink-400">Moved to the {navigator.userAgent.includes('Mac') ? 'Trash' : 'Recycle Bin'}, so you can still restore them:</span>
              {info.dataDirs.map((d) => (
                <span key={d} className="mt-0.5 block font-mono text-[11.5px] text-ink-400">{d}</span>
              ))}
              {info.keptDirs.map((d) => (
                <span key={d} className="mt-1 block text-ink-400">
                  Kept, because it isn't a Teamly-only folder: <span className="font-mono text-[11.5px]">{d}</span>
                </span>
              ))}
            </span>
          </label>
          {confirming ? (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-rose-400/30 bg-rose-400/5 px-3.5 py-3">
              <span className="mr-auto text-[13px] text-rose-500">
                {removeData ? 'Teamly and your data will be removed.' : 'Teamly will be removed. Your data stays.'} Running tasks stop now.
              </span>
              <Button variant="ghost" onClick={() => setConfirming(false)} disabled={busy}>Cancel</Button>
              <Button variant="danger" onClick={() => void go()} disabled={busy}>{busy ? 'Closing Teamly…' : 'Yes, uninstall'}</Button>
            </div>
          ) : (
            <Button variant="danger" onClick={() => setConfirming(true)}>Uninstall Teamly…</Button>
          )}
        </>
      )}
      {message && <p className="text-[13px] text-ink-300">{message}</p>}
    </div>
  )
}

const ZOOMS = [
  { v: 1, label: 'Compact' },
  { v: 1.1, label: 'Comfortable' },
  { v: 1.2, label: 'Large' },
  { v: 1.3, label: 'Extra large' }
]

function ZoomPicker() {
  const [zoom, setZoomState] = useState<number | null>(null)
  useEffect(() => {
    void api.getZoom().then(setZoomState)
  }, [])
  return (
    <div className="inline-flex rounded-xl border border-ink-700 bg-ink-850 p-1">
      {ZOOMS.map((z) => (
        <button
          key={z.v}
          onClick={async () => setZoomState(await api.setZoom(z.v))}
          className={cx(
            'rounded-lg px-3 py-1.5 text-[13px] transition-all duration-200',
            zoom !== null && Math.abs(zoom - z.v) < 0.01 ? 'bg-white font-medium text-ink-100 shadow-[0_1px_3px_rgba(16,24,40,0.12)]' : 'text-ink-400 hover:text-ink-100'
          )}
        >
          {z.label}
        </button>
      ))}
    </div>
  )
}
