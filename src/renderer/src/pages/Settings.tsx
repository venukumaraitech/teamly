import { Check, Copy, FolderOpen } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { SecretName, Settings } from '@shared/types'
import { ModelPicker } from '../components/ModelPicker'
import { Badge, Button, Card, ErrorNote, Field, Input, PageHeader } from '../components/ui'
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
    <div>
      <PageHeader title="Settings" subtitle="Everything here is stored on this computer. Keys are encrypted with your system keychain." />
      <div className="mx-auto max-w-3xl space-y-5 px-8 py-6">
        <ErrorNote>{err}</ErrorNote>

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

        <Section title="Slack" hint="Create a Slack app with Socket Mode on, add the bot to channels, then paste its two tokens. Mention the bot (optionally with a teammate's name) to give work." status={<Badge tone={tone(c.data?.slack)}>{c.data?.slack}</Badge>}>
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
      </div>
    </div>
  )
}
