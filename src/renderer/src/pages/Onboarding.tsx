import { ArrowLeft, ArrowRight, Check, ExternalLink, FolderOpen, KeyRound, Lock, MessageSquare, Sparkles, Zap } from 'lucide-react'
import { Glyph, type ShapeKind } from '../components/Shapes'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Settings } from '@shared/types'
import { Logo } from '../components/Sidebar'
import { Avatar, Button, ErrorNote, cx } from '../components/ui'
import { api, useData } from '../lib'

type Step = 'welcome' | 'name' | 'ai' | 'team' | 'done'
const ORDER: Step[] = ['welcome', 'name', 'ai', 'team', 'done']

/** Models that answered in under 2 seconds on NVIDIA's free endpoint in our tests. */
const FAST_MODELS = [
  { id: 'minimaxai/minimax-m3.1-flash', label: 'MiniMax M3.1 Flash', note: 'Fastest replies' },
  { id: 'nvidia/nemotron-3.5-super-vl-120b-a12b', label: 'Nemotron 3.5 Super', note: 'Fast and capable' },
  { id: 'nvidia/nemotron-3.5-lightning-30b-a3b', label: 'Nemotron 3.5 Lightning', note: 'Fast, lighter' }
]

const FEATURES: { shape: ShapeKind; title: string; text: string }[] = [
  { shape: 'you', title: 'You ask, in one sentence', text: 'Hand off work the way you would to a colleague. Attach any file.' },
  { shape: 'mate', title: 'A teammate does the whole job', text: 'It plans, uses its own tools, and asks before anything risky.' },
  { shape: 'file', title: 'You get the finished file', text: 'Decks, sheets, documents and PDFs, ready to send. All on this computer.' }
]

export function Onboarding({ settings, onDone }: { settings: Settings; onDone: () => void }) {
  const [step, setStep] = useState<Step>('welcome')
  const [dir, setDir] = useState<1 | -1>(1)
  const [name, setName] = useState(settings.userName ?? '')
  const [key, setKey] = useState('')
  const [hasKey, setHasKey] = useState(settings.hasNimKey)
  const [checking, setChecking] = useState(false)
  const [models, setModels] = useState<string[]>([])
  const [model, setModel] = useState(settings.defaultModel)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const templates = useData(() => api.templates(), [])
  const [picked, setPicked] = useState<string[]>(['engineer'])
  const nameRef = useRef<HTMLInputElement>(null)

  const idx = ORDER.indexOf(step)
  const go = (s: Step): void => {
    setDir(ORDER.indexOf(s) >= idx ? 1 : -1)
    setErr(null)
    setStep(s)
  }
  const first = name.trim().split(/\s+/)[0] || 'there'

  useEffect(() => {
    if (step === 'name') setTimeout(() => nameRef.current?.focus(), 250)
  }, [step])
  useEffect(() => {
    if (hasKey && !models.length) void api.listModels().then((m) => setModels(m)).catch(() => undefined)
  }, [hasKey, models.length])

  const connect = async (): Promise<void> => {
    if (!key.trim()) return
    setChecking(true)
    setErr(null)
    try {
      await api.updateSettings({ secrets: { nimKey: key.trim() } })
      const list = await api.listModels()
      setModels(list)
      setHasKey(true)
      setKey('')
      // Start on a fast model: big models can queue for 30+ seconds on the free endpoint.
      const fast = FAST_MODELS.find((f) => list.includes(f.id))
      if (fast) setModel(fast.id)
    } catch (e) {
      setErr(`That key didn't work: ${(e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}`)
    } finally {
      setChecking(false)
    }
  }

  const finish = async (): Promise<void> => {
    setBusy(true)
    setErr(null)
    try {
      await api.updateSettings({ defaultModel: model, userName: name.trim() || undefined })
      const have = new Set((await api.listTeammates()).map((t) => t.name))
      for (const t of templates.data ?? []) {
        if (!picked.includes(t.templateId) || have.has(t.name)) continue
        const { templateId: _a, blurb: _b, ...input } = t
        await api.createTeammate(input)
      }
      go('done')
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const complete = async (): Promise<void> => {
    await api.updateSettings({ onboarded: true })
    onDone()
  }

  const next = (): void => {
    if (step === 'welcome') go('name')
    else if (step === 'name') {
      if (name.trim()) void api.updateSettings({ userName: name.trim() })
      go('ai')
    } else if (step === 'ai') go('team')
    else if (step === 'team') void finish()
    else void complete()
  }

  // Enter moves on, except while typing the key (Enter connects there).
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Enter' || e.shiftKey || busy) return
      if (step === 'ai' && key.trim()) {
        e.preventDefault()
        void connect()
        return
      }
      e.preventDefault()
      next()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const team = useMemo(() => (templates.data ?? []).filter((t) => picked.includes(t.templateId)), [templates.data, picked])
  const fastAvailable = FAST_MODELS.filter((f) => models.includes(f.id))

  return (
    <div className="drag relative flex h-full overflow-hidden bg-white">
      {/* Left: the step */}
      <div className="no-drag relative z-10 flex w-full flex-col px-14 py-10 lg:w-[52%]">
        <div className="flex items-center gap-2.5">
          <Logo size={30} />
          <span className="text-[17px] font-semibold tracking-tight">Teamly</span>
        </div>
        {step !== 'welcome' && step !== 'done' && (
          <div className="mt-8 flex items-center gap-2">
            {(['name', 'ai', 'team'] as Step[]).map((s, i) => (
              <span key={s} className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink-800">
                <span className="block h-full rounded-full bg-brand-500 transition-[width] duration-500 ease-[var(--ease-out)]" style={{ width: idx > i + 1 ? '100%' : idx === i + 1 ? '50%' : '0%' }} />
              </span>
            ))}
            <span className="ml-2 text-[12px] tabular-nums text-ink-400">Step {idx} of 3</span>
          </div>
        )}

        <div className="flex flex-1 items-center">
          <div key={step} className="w-full max-w-[520px]" style={{ animation: `${dir > 0 ? 'ob-in-right' : 'ob-in-left'} .5s var(--ease-out) both` }}>
            {step === 'welcome' && (
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-500/30 bg-brand-50 px-3 py-1 text-[12px] font-medium text-brand-300">
                  <Sparkles size={13} /> Your AI team, on your computer
                </span>
                <h1 className="mt-5 text-[44px] font-semibold leading-[1.08] tracking-[-0.02em] text-ink-100">
                  Stop prompting.
                  <br />
                  <span className="bg-[linear-gradient(90deg,#12843c,#2bc067,#12843c)] bg-clip-text text-transparent">Start handing off.</span>
                </h1>
                <p className="mt-4 max-w-md text-[16px] leading-7 text-ink-300">
                  Teamly gives you AI teammates on this computer. Tell one what you need and it comes back with the finished file, not a wall of text.
                </p>
                <div className="mt-8 space-y-3">
                  {FEATURES.map((f, i) => (
                    <div key={f.title} className="flex items-start gap-3" style={{ animation: `rise .5s var(--ease-out) ${0.15 + i * 0.08}s both` }}>
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-ink-850">
                        <Glyph s={f.shape} size={14} />
                      </span>
                      <span>
                        <span className="block text-[14px] font-medium text-ink-100">{f.title}</span>
                        <span className="block text-[13px] text-ink-400">{f.text}</span>
                      </span>
                    </div>
                  ))}
                </div>
                <div className="mt-10 flex items-center gap-4">
                  <Button variant="accent" className="h-11 px-6 text-[15px]" onClick={next}>
                    Get started <ArrowRight size={17} />
                  </Button>
                  <span className="text-[13px] text-ink-400">Takes about a minute</span>
                </div>
                <button onClick={() => void api.chooseWorkspace()} className="mt-8 flex max-w-full items-center gap-2 text-[12px] text-ink-400 hover:text-ink-100" title="Change where Teamly keeps its data (restarts Teamly)">
                  <FolderOpen size={13} className="shrink-0" />
                  <span className="truncate">Data folder: {settings.workspaceDir}</span>
                  <span className="shrink-0 text-brand-300">Change</span>
                </button>
              </div>
            )}

            {step === 'name' && (
              <div>
                <h2 className="text-[32px] font-semibold tracking-[-0.01em]">First, what should your team call you?</h2>
                <p className="mt-2 text-[15px] text-ink-400">They'll use it in replies, and your personal avatar learns it too.</p>
                <input
                  ref={nameRef}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  className="mt-8 w-full border-b-2 border-ink-700 bg-transparent pb-3 text-[28px] font-medium outline-none transition-colors placeholder:text-ink-600 focus:border-brand-500"
                />
                <Nav onBack={() => go('welcome')} onNext={next} nextLabel={name.trim() ? `Nice to meet you, ${first}` : 'Continue'} />
              </div>
            )}

            {step === 'ai' && (
              <div>
                <h2 className="text-[32px] font-semibold tracking-[-0.01em]">Connect a brain</h2>
                <p className="mt-2 text-[15px] leading-6 text-ink-400">
                  Teamly runs on NVIDIA's AI models. A key is free and takes a minute to get. It's encrypted with your system keychain and only ever sent to NVIDIA.
                </p>
                {hasKey ? (
                  <div className="anim-pop mt-7 flex items-center gap-3 rounded-2xl border border-brand-500/30 bg-brand-50 px-4 py-3.5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-500 text-white">
                      <Check size={16} />
                    </span>
                    <span className="flex-1">
                      <span className="block text-[14px] font-medium text-ink-100">Connected to NVIDIA</span>
                      <span className="block text-[12px] text-ink-400">{models.length ? `${models.length} models available` : 'Key saved'}</span>
                    </span>
                    <button onClick={() => setHasKey(false)} className="text-[12px] text-ink-400 hover:text-ink-100">
                      Use another key
                    </button>
                  </div>
                ) : (
                  <div className="mt-7 space-y-3">
                    <button
                      onClick={() => void api.openExternal('https://build.nvidia.com/settings/api-keys')}
                      className="card-lift flex w-full items-center gap-3 rounded-2xl border border-ink-700 bg-white px-4 py-3 text-left"
                    >
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#76b900]/15 text-[#4d7a00]">
                        <KeyRound size={17} />
                      </span>
                      <span className="flex-1">
                        <span className="block text-[14px] font-medium">Get a free key</span>
                        <span className="block text-[12px] text-ink-400">Opens build.nvidia.com. Copy the key that starts with nvapi-</span>
                      </span>
                      <ExternalLink size={15} className="text-ink-400" />
                    </button>
                    <div className="flex items-center gap-2 rounded-2xl border border-ink-700 bg-white p-1.5 pl-4 transition focus-within:border-brand-500 focus-within:ring-4 focus-within:ring-brand-500/10">
                      <Lock size={15} className="shrink-0 text-ink-400" />
                      <input
                        type="password"
                        value={key}
                        onChange={(e) => setKey(e.target.value)}
                        placeholder="Paste your key: nvapi-…"
                        className="min-w-0 flex-1 bg-transparent py-2 text-[15px] outline-none placeholder:text-ink-400"
                      />
                      <Button variant="primary" className="h-9 px-4" onClick={() => void connect()} disabled={!key.trim() || checking}>
                        {checking ? 'Checking…' : 'Connect'}
                      </Button>
                    </div>
                  </div>
                )}
                {hasKey && (
                  <div className="anim-fade mt-6">
                    <p className="mb-2 text-[13px] font-medium text-ink-300">Default model</p>
                    <div className="grid gap-2">
                      {(fastAvailable.length ? fastAvailable : FAST_MODELS.slice(0, 1)).map((f) => (
                        <button
                          key={f.id}
                          onClick={() => setModel(f.id)}
                          className={cx(
                            'flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-all duration-200',
                            model === f.id ? 'border-brand-500 bg-brand-50 shadow-[0_0_0_3px_rgba(69,194,106,0.12)]' : 'border-ink-700 hover:border-ink-600'
                          )}
                        >
                          <Zap size={15} className={model === f.id ? 'text-brand-300' : 'text-ink-400'} />
                          <span className="flex-1 text-[14px] font-medium">{f.label}</span>
                          <span className="text-[12px] text-ink-400">{f.note}</span>
                        </button>
                      ))}
                      {!FAST_MODELS.some((f) => f.id === model) && (
                        <p className="text-[12px] text-ink-400">
                          Using <span className="font-medium text-ink-300">{model}</span>. Large models can queue for 30+ seconds on the free tier.
                        </p>
                      )}
                    </div>
                    <p className="mt-2 text-[12px] text-ink-400">Each teammate can use a different model later.</p>
                  </div>
                )}
                <ErrorNote>{err}</ErrorNote>
                <Nav onBack={() => go('name')} onNext={next} nextLabel={hasKey ? 'Continue' : 'Skip for now'} quiet={!hasKey} />
              </div>
            )}

            {step === 'team' && (
              <div>
                <h2 className="text-[32px] font-semibold tracking-[-0.01em]">Pick your first teammates</h2>
                <p className="mt-2 text-[15px] text-ink-400">Start with one or two. You can hire more from the Talent Market any time.</p>
                <div className="mt-6 grid max-h-[46vh] grid-cols-2 gap-2.5 overflow-y-auto pr-1">
                  {(templates.data ?? []).map((t, i) => {
                    const on = picked.includes(t.templateId)
                    return (
                      <button
                        key={t.templateId}
                        onClick={() => setPicked(on ? picked.filter((x) => x !== t.templateId) : [...picked, t.templateId])}
                        style={{ animation: `rise .45s var(--ease-out) ${i * 0.04}s both` }}
                        className={cx(
                          'relative flex items-start gap-3 rounded-2xl border p-3 text-left transition-all duration-200',
                          on ? 'border-brand-500 bg-brand-50/70 shadow-[0_0_0_3px_rgba(69,194,106,0.12)]' : 'border-ink-700 hover:-translate-y-0.5 hover:border-ink-600 hover:shadow-[var(--shadow-card)]'
                        )}
                      >
                        <Avatar avatar={t.avatar} color={t.color} size={40} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14px] font-medium">{t.name}</span>
                          <span className="block truncate text-[12px] text-ink-400">{t.role}</span>
                        </span>
                        <span className={cx('flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-all', on ? 'scale-100 border-brand-500 bg-brand-500 text-white' : 'border-ink-600')}>
                          {on && <Check size={12} strokeWidth={3} />}
                        </span>
                      </button>
                    )
                  })}
                </div>
                <ErrorNote>{err}</ErrorNote>
                <Nav onBack={() => go('ai')} onNext={next} nextLabel={busy ? 'Setting up…' : picked.length ? `Add ${picked.length} teammate${picked.length > 1 ? 's' : ''}` : 'Continue without'} disabled={busy} />
              </div>
            )}

            {step === 'done' && (
              <div className="text-left">
                <span className="anim-pop inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-500 text-white shadow-[0_12px_32px_-8px_rgba(69,194,106,0.6)]">
                  <Check size={28} strokeWidth={2.5} />
                </span>
                <h2 className="mt-6 text-[36px] font-semibold tracking-[-0.015em]">You're all set{name.trim() ? `, ${first}` : ''}.</h2>
                <p className="mt-2 text-[15px] text-ink-400">Your team is ready. A few things to try first:</p>
                <div className="mt-6 space-y-2">
                  {['Make a 5-slide deck about our product launch', 'Turn this PDF into a Word document', 'Research our top 3 competitors and write a brief'].map((s, i) => (
                    <div key={s} className="flex items-center gap-3 rounded-xl border border-ink-700 bg-white px-4 py-3 text-[14px] text-ink-300" style={{ animation: `rise .45s var(--ease-out) ${0.1 + i * 0.08}s both` }}>
                      <MessageSquare size={15} className="text-brand-300" /> “{s}”
                    </div>
                  ))}
                </div>
                <Button variant="accent" className="mt-8 h-11 px-6 text-[15px]" onClick={() => void complete()}>
                  Open Teamly <ArrowRight size={17} />
                </Button>
              </div>
            )}
          </div>
        </div>
        <p className="text-[12px] text-ink-400">Press Enter to continue</p>
      </div>

      {/* Right: a live preview that fills in as you go */}
      <div className="relative hidden flex-1 items-center justify-center overflow-hidden bg-[radial-gradient(120%_90%_at_80%_10%,#dff7e7_0%,#f4fbf6_40%,#f7f7f8_100%)] lg:flex">
        <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-brand-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 left-10 h-80 w-80 rounded-full bg-[#7dd3fc]/20 blur-3xl" />
        <Preview name={first} hasKey={hasKey} model={model} team={team} step={step} />
      </div>
      <style>{`
        @keyframes ob-in-right { from { opacity: 0; transform: translateX(28px); } to { opacity: 1; transform: none; } }
        @keyframes ob-in-left { from { opacity: 0; transform: translateX(-28px); } to { opacity: 1; transform: none; } }
      `}</style>
    </div>
  )
}

function Nav({ onBack, onNext, nextLabel, disabled, quiet }: { onBack: () => void; onNext: () => void; nextLabel: string; disabled?: boolean; quiet?: boolean }) {
  return (
    <div className="mt-10 flex items-center justify-between">
      <button onClick={onBack} className="flex items-center gap-1.5 text-[14px] text-ink-400 transition hover:text-ink-100">
        <ArrowLeft size={15} /> Back
      </button>
      <Button variant={quiet ? 'secondary' : 'accent'} className="h-11 px-6 text-[15px]" onClick={onNext} disabled={disabled}>
        {nextLabel} <ArrowRight size={17} />
      </Button>
    </div>
  )
}

type Tpl = { templateId: string; name: string; role: string; avatar: string; color: string }

/** A miniature Teamly window that reflects the choices so far. */
function Preview({ name, hasKey, model, team, step }: { name: string; hasKey: boolean; model: string; team: Tpl[]; step: Step }) {
  const lead = team[0]
  return (
    <div className="anim-float relative w-[460px] rounded-[22px] border border-white/70 bg-white/80 p-1.5 shadow-[var(--shadow-pop)] backdrop-blur-xl" style={{ ['--r' as string]: '-1deg' }}>
      <div className="flex items-center gap-1.5 px-3 py-2">
        {['#ff5f57', '#febc2e', '#28c840'].map((c) => (
          <span key={c} className="h-2.5 w-2.5 rounded-full" style={{ background: c }} />
        ))}
      </div>
      <div className="flex h-[340px] overflow-hidden rounded-2xl border border-ink-700 bg-white">
        <div className="w-[140px] shrink-0 border-r border-ink-700 bg-[#f7f7f8] p-2.5">
          <div className="mb-3 flex items-center gap-1.5">
            <Logo size={16} />
            <span className="text-[11px] font-semibold">Teamly</span>
          </div>
          <p className="mb-1.5 text-[8px] font-semibold uppercase tracking-wider text-ink-400">Teammates</p>
          <div className="space-y-1">
            {team.length === 0 && <p className="text-[10px] text-ink-400">None yet</p>}
            {team.slice(0, 6).map((t) => (
              <div key={t.templateId} className="anim-pop flex items-center gap-1.5 rounded-md bg-white px-1.5 py-1 shadow-[var(--shadow-card)]">
                <Avatar avatar={t.avatar} color={t.color} size={16} />
                <span className="truncate text-[10px] font-medium">{t.name}</span>
                <span className="ml-auto h-1.5 w-1.5 rounded-full bg-[#4cc36f]" />
              </div>
            ))}
          </div>
          <div className="mt-auto" />
        </div>
        <div className="flex flex-1 flex-col p-3.5">
          <p className="text-[13px] font-semibold">{step === 'welcome' ? 'Welcome to Teamly' : `Good to see you, ${name}`}</p>
          <p className="text-[10px] text-ink-400">{hasKey ? `Thinking with ${model.split('/').pop()}` : 'Not connected yet'}</p>
          <div className="mt-4 flex-1 space-y-2.5">
            <div className="ml-auto w-fit max-w-[85%] rounded-xl rounded-br-sm bg-brand-50 px-2.5 py-1.5 text-[10px]">Make a deck about our Q3 results</div>
            {lead ? (
              <div className="anim-fade flex gap-1.5">
                <Avatar avatar={lead.avatar} color={lead.color} size={18} />
                <div className="space-y-1.5">
                  <div className="rounded-xl rounded-tl-sm border border-ink-700 bg-white px-2.5 py-1.5 text-[10px]">On it. Here's your deck:</div>
                  <div className="flex items-center gap-2 rounded-lg border border-ink-700 bg-white p-1.5 pr-3 shadow-[var(--shadow-card)]">
                    <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#FEF1E6] text-[9px] font-bold text-[#D2570F]">P</span>
                    <span>
                      <span className="block text-[9px] font-medium">q3-results.pptx</span>
                      <span className="block text-[8px] text-ink-400">8 slides · click to open</span>
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex gap-1.5">
                <span className="skeleton h-[18px] w-[18px] rounded-full" />
                <span className="skeleton h-6 w-40" />
              </div>
            )}
          </div>
          <div className="flex items-center gap-1.5 rounded-lg border border-ink-700 px-2 py-1.5 text-[10px] text-ink-400">
            Message {lead?.name ?? 'a teammate'}…<span className="ml-auto flex h-4 w-4 items-center justify-center rounded bg-ink-100 text-white">↑</span>
          </div>
        </div>
      </div>
    </div>
  )
}
