import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { TeammateInput } from '@shared/types'
import { TeammateForm } from '../components/TeammateForm'
import { Avatar, Button, ErrorNote, PageHeader, cx } from '../components/ui'
import { api, useData } from '../lib'

const BLANK: TeammateInput = {
  name: '',
  role: '',
  avatar: 'face:Sage',
  color: '#3E9BFF',
  instructions: '',
  boundaries: 'Never delete data. Ask before contacting anyone outside the team.',
  tools: ['remember', 'recall', 'search_knowledge', 'list_files', 'read_file', 'write_file'],
  approvalTools: [],
  skillIds: [],
  model: null
}

export function NewTeammatePage() {
  const nav = useNavigate()
  const templates = useData(() => api.templates(), [])
  const [picked, setPicked] = useState<string>('blank')
  const [form, setForm] = useState<TeammateInput>(BLANK)
  const [err, setErr] = useState<string | null>(null)

  const pick = (id: string): void => {
    setPicked(id)
    const t = templates.data?.find((x) => x.templateId === id)
    if (!t) return setForm(BLANK)
    const { templateId: _a, blurb: _b, ...input } = t
    setForm(input)
  }

  const create = async (): Promise<void> => {
    if (!form.name.trim() || !form.role.trim()) return setErr('Give your teammate a name and a role.')
    try {
      const t = await api.createTeammate({ ...form, name: form.name.trim(), role: form.role.trim() })
      nav(`/teammates/${t.id}`)
    } catch (e) {
      setErr((e as Error).message)
    }
  }

  return (
    <div>
      <PageHeader
        title="New teammate"
        subtitle="Start from a role or from scratch, then shape how they work."
        actions={
          <>
            <Button variant="ghost" onClick={() => nav(-1)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => void create()}>
              Create teammate
            </Button>
          </>
        }
      />
      <div className="@container space-y-8 px-10 py-6">
        <ErrorNote>{err}</ErrorNote>
        <div className="grid grid-cols-3 gap-2 @[44rem]:grid-cols-4 @[56rem]:grid-cols-5 @[90rem]:grid-cols-10">
          {[{ templateId: 'blank', name: 'Blank', role: 'From scratch', avatar: 'face:Blank', color: '#7d87a3' }, ...(templates.data ?? [])].map((t) => (
            <button
              key={t.templateId}
              onClick={() => pick(t.templateId)}
              className={cx('flex flex-col items-center gap-2 rounded-xl border p-3 text-center transition-colors', picked === t.templateId ? 'border-brand-500 bg-brand-500/10' : 'border-ink-700 hover:border-ink-600')}
            >
              <Avatar avatar={t.avatar} color={t.color} size={36} />
              <span className="text-xs text-ink-300">{t.role}</span>
            </button>
          ))}
        </div>
        <TeammateForm value={form} onChange={setForm} />
      </div>
    </div>
  )
}
