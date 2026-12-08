import { Plus, Sparkles } from 'lucide-react'
import { useState } from 'react'
import type { Skill } from '@shared/types'
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Textarea } from '../components/ui'
import { api, useData } from '../lib'

export function SkillsPage() {
  const skills = useData(() => api.listSkills(), [])
  const [edit, setEdit] = useState<Partial<Skill> | null>(null)
  const save = async (): Promise<void> => {
    if (!edit?.name || !edit.instructions) return
    await api.saveSkill({ id: edit.id, name: edit.name, description: edit.description ?? '', instructions: edit.instructions })
    setEdit(null)
    skills.reload()
  }
  return (
    <div>
      <PageHeader
        title="Skills"
        subtitle="Reusable working methods you can give to any teammate."
        actions={
          <Button variant="primary" onClick={() => setEdit({})}>
            <Plus size={14} /> New skill
          </Button>
        }
      />
      <div className="mx-auto grid max-w-5xl grid-cols-2 gap-4 px-8 py-6">
        {(skills.data ?? []).map((s) => (
          <Card key={s.id} className="flex flex-col p-4">
            <div className="flex items-start gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-500/15 text-brand-300">
                <Sparkles size={15} />
              </span>
              <div className="flex-1">
                <p className="text-sm font-medium">{s.name}</p>
                <p className="mt-0.5 text-xs text-ink-400">{s.description}</p>
              </div>
              {s.builtin && <Badge>Built in</Badge>}
            </div>
            <p className="mt-3 line-clamp-3 flex-1 text-xs text-ink-300">{s.instructions}</p>
            {!s.builtin && (
              <div className="mt-3 flex gap-1.5">
                <Button size="sm" variant="ghost" onClick={() => setEdit(s)}>
                  Edit
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void api.deleteSkill(s.id).then(skills.reload)}>
                  Delete
                </Button>
              </div>
            )}
          </Card>
        ))}
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit skill' : 'New skill'} wide>
        <div className="space-y-3">
          <Field label="Name">
            <Input value={edit?.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="e.g. Release notes" />
          </Field>
          <Field label="Short description">
            <Input value={edit?.description ?? ''} onChange={(e) => setEdit({ ...edit, description: e.target.value })} />
          </Field>
          <Field label="Instructions" hint="Write it like a checklist for a new colleague: steps, format, what to avoid.">
            <Textarea rows={10} value={edit?.instructions ?? ''} onChange={(e) => setEdit({ ...edit, instructions: e.target.value })} />
          </Field>
          <div className="flex justify-end">
            <Button variant="primary" onClick={() => void save()} disabled={!edit?.name || !edit.instructions}>
              Save skill
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
