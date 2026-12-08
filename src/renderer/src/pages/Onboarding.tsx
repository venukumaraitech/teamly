import { ArrowRight, Check, FolderOpen, KeyRound, Users } from 'lucide-react'
import { useState } from 'react'
import type { Settings } from '@shared/types'
import { ModelPicker } from '../components/ModelPicker'
import { Logo } from '../components/Sidebar'
import { Avatar, Button, Card, ErrorNote, Field, Input, cx } from '../components/ui'
import { api, useData } from '../lib'

type Step = 'welcome' | 'folder' | 'ai' | 'team'

export function Onboarding({ settings, onDone }: { settings: Settings; onDone: () => void }) {
  const [step, setStep] = useState<Step>('welcome')
  const [key, setKey] = useState('')
  const [hasKey, setHasKey] = useState(settings.hasNimKey)
  const [model, setModel] = useState(settings.defaultModel)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const templates = useData(() => api.templates(), [])
  const [picked, setPicked] = useState<string[]>(['engineer'])

  const steps: { id: Step; label: string; icon: React.ReactNode }[] = [
    { id: 'folder', label: 'Workspace', icon: <FolderOpen size={14} /> },
    { id: 'ai', label: 'Your NIM key', icon: <KeyRound size={14} /> },
    { id: 'team', label: 'First teammates', icon: <Users size={14} /> }
  ]

  const saveKey = async (): Promise<void> => {
    setBusy(true)
    setErr(null)
    try {
      if (key) await api.updateSettings({ secrets: { nimKey: key } })
      setHasKey(true)
      setKey('')
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const finish = async (): Promise<void> => {
    setBusy(true)
    try {
      await api.updateSettings({ defaultModel: model, onboarded: true })
      for (const t of templates.data ?? []) {
        if (!picked.includes(t.templateId)) continue
        const { templateId: _a, blurb: _b, ...input } = t
        await api.createTeammate(input)
      }
      onDone()
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="drag flex h-full items-center justify-center bg-[radial-gradient(ellipse_at_top,_#efeaff_0%,_#ffffff_60%)] p-8">
      <div className="no-drag w-full max-w-xl">
        {step === 'welcome' ? (
          <div className="text-center">
            <div className="mb-6 flex justify-center">
              <Logo size={56} />
            </div>
            <h1 className="text-3xl font-semibold tracking-tight">Meet your AI teammates</h1>
            <p className="mx-auto mt-3 max-w-md text-ink-300">
              Teamly gives your team AI colleagues that pick up work from chat, schedules and webhooks, remember what matters, and ask before doing anything risky. Everything stays on this computer.
            </p>
            <Button variant="primary" className="mt-8 h-10 px-5" onClick={() => setStep('folder')}>
              Get started <ArrowRight size={16} />
            </Button>
          </div>
        ) : (
          <Card className="p-7">
            <div className="mb-6 flex gap-2">
              {steps.map((s, i) => {
                const idx = steps.findIndex((x) => x.id === step)
                return (
                  <div key={s.id} className={cx('flex flex-1 items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs', i === idx ? 'bg-brand-500/15 text-brand-300' : i < idx ? 'text-mint-400' : 'text-ink-400')}>
                    {i < idx ? <Check size={14} /> : s.icon}
                    {s.label}
                  </div>
                )
              })}
            </div>

            {step === 'folder' && (
              <div className="space-y-4">
                <h2 className="text-lg font-semibold">Where Teamly keeps its data</h2>
                <p className="text-sm text-ink-300">
                  Teammates, chats, memory, documents and files are stored in this folder on your computer. Nothing is uploaded except the messages sent to your AI model.
                </p>
                <div className="flex items-center gap-2 rounded-lg border border-ink-700 bg-ink-950 px-3 py-2.5 font-mono text-xs">
                  <FolderOpen size={14} className="text-ink-400" />
                  <span className="flex-1 truncate">{settings.workspaceDir}</span>
                  <button className="text-brand-300 hover:underline" onClick={() => void api.chooseWorkspace()}>
                    Change
                  </button>
                </div>
                <p className="text-xs text-ink-400">Changing the folder restarts Teamly.</p>
                <div className="flex justify-end">
                  <Button variant="primary" onClick={() => setStep('ai')}>
                    Continue <ArrowRight size={14} />
                  </Button>
                </div>
              </div>
            )}

            {step === 'ai' && (
              <div className="space-y-4">
                <h2 className="text-lg font-semibold">Connect NVIDIA NIM</h2>
                <p className="text-sm text-ink-300">
                  Teamly is bring-your-own-key. Paste an API key from{' '}
                  <button className="text-brand-300 hover:underline" onClick={() => void api.openExternal('https://build.nvidia.com')}>
                    build.nvidia.com
                  </button>
                  . It's encrypted with your system keychain and only sent to NIM.
                </p>
                <Field label="NIM API key">
                  <div className="flex gap-2">
                    <Input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder={hasKey ? '•••••••• saved' : 'nvapi-…'} />
                    <Button onClick={() => void saveKey()} disabled={!key || busy}>
                      Save
                    </Button>
                  </div>
                </Field>
                <Field label="Default model" hint="Each teammate can use a different model later.">
                  <ModelPicker value={model} onChange={setModel} enabled={hasKey} />
                </Field>
                <ErrorNote>{err}</ErrorNote>
                <div className="flex justify-between">
                  <Button variant="ghost" onClick={() => setStep('team')}>
                    Skip for now
                  </Button>
                  <Button variant="primary" onClick={() => setStep('team')} disabled={!hasKey}>
                    Continue <ArrowRight size={14} />
                  </Button>
                </div>
              </div>
            )}

            {step === 'team' && (
              <div className="space-y-4">
                <h2 className="text-lg font-semibold">Pick your first teammates</h2>
                <p className="text-sm text-ink-300">You can rename them and change what they can do at any time.</p>
                <div className="space-y-2">
                  {(templates.data ?? []).map((t) => {
                    const on = picked.includes(t.templateId)
                    return (
                      <button
                        key={t.templateId}
                        onClick={() => setPicked(on ? picked.filter((x) => x !== t.templateId) : [...picked, t.templateId])}
                        className={cx('flex w-full items-center gap-3 rounded-xl border p-3 text-left transition-colors', on ? 'border-brand-500 bg-brand-500/10' : 'border-ink-700 hover:border-ink-600')}
                      >
                        <Avatar avatar={t.avatar} color={t.color} size={40} />
                        <div className="flex-1">
                          <p className="text-sm font-medium">
                            {t.name} <span className="font-normal text-ink-400">· {t.role}</span>
                          </p>
                          <p className="text-xs text-ink-400">{t.blurb}</p>
                        </div>
                        <span className={cx('flex h-5 w-5 items-center justify-center rounded-md border', on ? 'border-brand-500 bg-brand-500' : 'border-ink-600')}>{on && <Check size={12} />}</span>
                      </button>
                    )
                  })}
                </div>
                <ErrorNote>{err}</ErrorNote>
                <div className="flex justify-end">
                  <Button variant="primary" onClick={() => void finish()} disabled={busy}>
                    Open Teamly <ArrowRight size={14} />
                  </Button>
                </div>
              </div>
            )}
          </Card>
        )}
      </div>
    </div>
  )
}
