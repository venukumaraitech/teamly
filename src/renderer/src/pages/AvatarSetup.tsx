import { ArrowLeft, Check, FileText, Lock, Monitor, Upload, Users, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Avatar, Button, ErrorNote, Field, Input, Textarea, cx } from '../components/ui'
import { api, useData } from '../lib'

const STEPS = ['Avatar information', 'Choose initial learning materials', 'Set memory visibility'] as const

/** Personal avatar setup: who it is, what it learns from, who may use what it learned. */
export function AvatarSetupPage() {
  const nav = useNavigate()
  const teammates = useData(() => api.listTeammates(), [], (e) => e.type === 'teammate')
  const settings = useData(() => api.settings(), [])
  const types = useData(() => api.avatarFileTypes(), [])
  const avatar = (teammates.data ?? []).find((t) => t.kind === 'avatar')
  const [step, setStep] = useState(0)
  const [name, setName] = useState('')
  const [photo, setPhoto] = useState<string | undefined>()
  const [files, setFiles] = useState<string[]>([])
  const [text, setText] = useState('')
  const [visibility, setVisibility] = useState<'private' | 'team'>('private')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (avatar && !name) {
      setName(avatar.name)
      setVisibility(avatar.avatarSetup?.visibility ?? 'private')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avatar?.id])

  if (!avatar) return <div className="h-full bg-white" />

  const pickPhoto = (): void => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/png,image/jpeg,image/webp'
    input.onchange = () => {
      const f = input.files?.[0]
      if (!f) return
      if (f.size > 400_000) return setError('Use a picture under 400 KB.')
      const reader = new FileReader()
      reader.onload = () => setPhoto(String(reader.result))
      reader.readAsDataURL(f)
    }
    input.click()
  }

  const finish = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      await api.avatarLearn({ name, avatar: photo, files, text, visibility })
      nav(`/teammates/${avatar.id}`)
    } catch (e) {
      setError((e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
    } finally {
      setBusy(false)
    }
  }

  const canNext = step === 0 ? !!name.trim() : step === 1 ? files.length > 0 || !!text.trim() : true

  return (
    <div className="min-h-full bg-white">
      <header className="drag flex h-[52px] items-center gap-2 border-b border-[#f0f0f0] px-6">
        <button onClick={() => nav(`/teammates/${avatar.id}`)} className="no-drag flex items-center gap-1.5 text-[13px] text-[#636261] hover:text-[#141414]">
          <ArrowLeft size={15} /> Create your personal avatar
        </button>
      </header>
      <div className="mx-auto max-w-[760px] px-8 py-8">
        <ol className="flex items-center gap-3">
          {STEPS.map((s, i) => (
            <li key={s} className="flex flex-1 items-center gap-2">
              <span
                className={cx(
                  'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-medium',
                  i < step ? 'bg-mint-400 text-white' : i === step ? 'bg-brand-500 text-white' : 'bg-[#efefef] text-[#8e8c8b]'
                )}
              >
                {i < step ? <Check size={13} /> : i + 1}
              </span>
              <span className={cx('text-[12px]', i === step ? 'font-medium text-[#141414]' : 'text-[#8e8c8b]')}>{s}</span>
              {i < STEPS.length - 1 && <span className="h-px flex-1 bg-[#e6e6e6]" />}
            </li>
          ))}
        </ol>

        <div className="mt-8">
          {step === 0 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-[18px] font-semibold">Set avatar information</h2>
                <p className="mt-1 text-[13px] text-[#636261]">
                  Your personal avatar learns your work context and communication style from the materials you choose, creating memories and a profile you can manage. It never sends or replies to messages for you.
                </p>
              </div>
              <Field label="Avatar name *">
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="My avatar" />
              </Field>
              <Field label="Picture">
                <div className="flex items-center gap-3">
                  <Avatar avatar={photo ?? avatar.avatar} color={avatar.color} size={56} />
                  <Button onClick={pickPhoto}>
                    <Upload size={14} /> Upload picture
                  </Button>
                  {photo && (
                    <Button variant="ghost" onClick={() => setPhoto(undefined)}>
                      Use the drawn face
                    </Button>
                  )}
                </div>
              </Field>
              <Field label="Runtime environment">
                <div className="flex items-center gap-3 rounded-lg border border-[#ececec] px-3 py-2.5">
                  <Monitor size={18} className="text-[#636261]" />
                  <div>
                    <p className="text-[13px] font-medium">
                      {settings.data?.userName ?? 'This computer'} <span className="ml-1 rounded bg-[#f1f1f1] px-1.5 py-0.5 text-[11px] font-normal text-[#636261]">Current device</span>
                    </p>
                    <p className="text-[12px] text-[#8e8c8b]">Your avatar and everything it learns stay on this computer.</p>
                  </div>
                </div>
              </Field>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-[18px] font-semibold">Choose initial learning materials</h2>
                <p className="mt-1 text-[13px] text-[#636261]">
                  Pick things you wrote: exported chats, emails, notes, documents. The more of your own writing, the better it matches your style. Only what you pick is read.
                </p>
              </div>
              <div className="rounded-xl border border-dashed border-[#e0e0e0] p-5 text-center">
                <FileText size={22} className="mx-auto text-[#b5b4b2]" />
                <p className="mt-2 text-[13px] text-[#636261]">Text files: {(types.data ?? []).join(' ')}</p>
                <Button
                  className="mt-3"
                  onClick={() =>
                    void api.pickFiles().then((p) => {
                      setFiles([...new Set([...files, ...p])])
                    })
                  }
                >
                  <Upload size={14} /> Add files
                </Button>
              </div>
              {files.length > 0 && (
                <ul className="space-y-1">
                  {files.map((f) => (
                    <li key={f} className="flex items-center gap-2 rounded-md bg-[#fafafa] px-3 py-1.5 text-[12px]">
                      <FileText size={13} className="text-[#8e8c8b]" />
                      <span className="min-w-0 flex-1 truncate">{f}</span>
                      <button onClick={() => setFiles(files.filter((x) => x !== f))} className="text-[#b5b4b2] hover:text-rose-400" aria-label="Remove file">
                        <X size={13} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <Field label="Or paste some of your writing" hint="A few of your messages, an email, a post. Paste only what you are happy for your avatar to learn from.">
                <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={7} placeholder="Hi team, quick update on…" />
              </Field>
              {avatar.avatarSetup?.materials.length ? <p className="text-[12px] text-[#8e8c8b]">Already learned from: {avatar.avatarSetup.materials.join(', ')}</p> : null}
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-[18px] font-semibold">Set memory visibility</h2>
                <p className="mt-1 text-[13px] text-[#636261]">Choose who can use what your avatar learns about you. You can change this later.</p>
              </div>
              {(
                [
                  { id: 'private', icon: <Lock size={18} />, title: 'Only my avatar', body: 'What it learns stays with your avatar. Other teammates know nothing about you.' },
                  { id: 'team', icon: <Users size={18} />, title: 'Share with my teammates', body: 'Other teammates get your profile (work, people, preferences, writing style), so their work fits how you work.' }
                ] as const
              ).map((o) => (
                <button
                  key={o.id}
                  onClick={() => setVisibility(o.id)}
                  className={cx('flex w-full items-start gap-3 rounded-xl border p-4 text-left', visibility === o.id ? 'border-[#141414] bg-[#fafafa]' : 'border-[#ececec] hover:border-[#d6d6d6]')}
                >
                  <span className="mt-0.5 text-[#636261]">{o.icon}</span>
                  <span className="flex-1">
                    <span className="block text-[14px] font-medium">{o.title}</span>
                    <span className="block text-[12px] text-[#8e8c8b]">{o.body}</span>
                  </span>
                  <span className={cx('mt-1 h-4 w-4 rounded-full border-2', visibility === o.id ? 'border-brand-500 bg-brand-500 shadow-[inset_0_0_0_2px_white]' : 'border-[#cfcfcf]')} />
                </button>
              ))}
              <p className="text-[12px] text-[#8e8c8b]">Finishing reads your materials with your NVIDIA NIM model and writes your profile. This takes a moment.</p>
            </div>
          )}
        </div>

        {error && (
          <div className="mt-4">
            <ErrorNote>{error}</ErrorNote>
          </div>
        )}
        <div className="mt-8 flex justify-end gap-2 border-t border-[#f0f0f0] pt-5">
          <Button onClick={() => (step === 0 ? nav(`/teammates/${avatar.id}`) : setStep(step - 1))}>{step === 0 ? 'Cancel' : 'Previous'}</Button>
          {step < 2 ? (
            <Button variant="primary" onClick={() => setStep(step + 1)} disabled={!canNext}>
              Next
            </Button>
          ) : (
            <Button variant="primary" onClick={() => void finish()} disabled={busy}>
              {busy ? 'Learning about you…' : 'Finish setup'}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
