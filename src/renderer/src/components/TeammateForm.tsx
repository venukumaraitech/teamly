import { Paintbrush, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { AvatarMaker } from '../avatar/AvatarMaker'
import type { Skill, TeammateInput, ToolInfo } from '@shared/types'
import { api, useData } from '../lib'
import { ModelPicker } from './ModelPicker'
import { Avatar, Field, Input, Textarea, Toggle, cx } from './ui'

const QUICK = ['Ada', 'Milo', 'Iris', 'Kai', 'Nova', 'Tess', 'Pip', 'Quinn'].map((s) => `buddy:${s}`)
const COLORS = ['#5B5BD6', '#E5484D', '#12A594', '#F5B544', '#3E9BFF', '#D864D8', '#30A46C', '#F76B15']

export function TeammateForm({ value, onChange }: { value: TeammateInput; onChange: (v: TeammateInput) => void }) {
  const tools = useData(() => api.tools(), [])
  const skills = useData(() => api.listSkills(), [])
  const [making, setMaking] = useState(false)
  const set = <K extends keyof TeammateInput>(k: K, v: TeammateInput[K]): void => onChange({ ...value, [k]: v })

  const toggleTool = (t: ToolInfo, on: boolean): void => {
    const toolsNext = on ? [...new Set([...value.tools, t.name])] : value.tools.filter((x) => x !== t.name)
    const approvalNext = on
      ? t.risky
        ? [...new Set([...value.approvalTools, t.name])]
        : value.approvalTools
      : value.approvalTools.filter((x) => x !== t.name)
    onChange({ ...value, tools: toolsNext, approvalTools: approvalNext })
  }
  const toggleApproval = (name: string, on: boolean): void =>
    set('approvalTools', on ? [...new Set([...value.approvalTools, name])] : value.approvalTools.filter((x) => x !== name))
  const toggleSkill = (s: Skill): void =>
    set('skillIds', value.skillIds.includes(s.id) ? value.skillIds.filter((x) => x !== s.id) : [...value.skillIds, s.id])

  const groups = new Map<string, ToolInfo[]>()
  for (const t of tools.data ?? []) groups.set(t.group, [...(groups.get(t.group) ?? []), t])

  return (
    <div className="space-y-8">
      <section className="grid grid-cols-[auto_1fr] gap-6">
        <div className="flex flex-col items-center gap-3">
          <button type="button" onClick={() => setMaking(true)} className="group relative rounded-full" title="Customize avatar">
            <Avatar avatar={value.avatar} color={value.color} size={88} />
            <span className="absolute bottom-0 right-0 flex h-7 w-7 items-center justify-center rounded-full border border-ink-700 bg-white text-ink-300 shadow-sm group-hover:text-ink-100">
              <Paintbrush size={13} />
            </span>
          </button>
          <div className="grid grid-cols-4 gap-1">
            {QUICK.map((a) => (
              <button key={a} type="button" onClick={() => set('avatar', a)} className={cx('rounded-full p-0.5', value.avatar === a && 'ring-2 ring-ink-100')}>
                <Avatar avatar={a} color={value.color} size={28} />
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setMaking(true)} className="text-[13px] font-medium text-brand-500 hover:underline">
            Customize avatar
          </button>
          <div className="flex gap-1">
            {COLORS.map((c) => (
              <button key={c} type="button" onClick={() => set('color', c)} aria-label={`Color ${c}`} className={cx('h-4 w-4 rounded-full', value.color === c && 'ring-2 ring-ink-100 ring-offset-1')} style={{ background: c }} />
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Name">
            <Input value={value.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Ada" />
          </Field>
          <Field label="Role">
            <Input value={value.role} onChange={(e) => set('role', e.target.value)} placeholder="e.g. Software engineer" />
          </Field>
          <div className="col-span-2">
            <Field label="Model" hint="NVIDIA NIM model this teammate thinks with.">
              <ModelPicker value={value.model ?? ''} onChange={(m) => set('model', m || null)} allowDefault />
            </Field>
          </div>
        </div>
      </section>

      <section className="space-y-4">
        <Field label="How they work" hint="Responsibilities, what good output looks like, who they work with.">
          <Textarea rows={4} value={value.instructions} onChange={(e) => set('instructions', e.target.value)} />
        </Field>
        <Field label="Boundaries" hint="Things they must never do. These are given to the model as hard rules.">
          <Textarea rows={3} value={value.boundaries} onChange={(e) => set('boundaries', e.target.value)} />
        </Field>
      </section>

      <section>
        <h3 className="mb-1 text-sm font-semibold">Tools and approvals</h3>
        <p className="mb-3 text-xs text-ink-400">
          Turn on what this teammate may use. Actions marked <ShieldCheck size={12} className="inline text-amber-400" /> wait in your Approvals inbox before they run.
        </p>
        <div className="grid grid-cols-2 gap-3">
          {[...groups.entries()].map(([group, list]) => (
            <div key={group} className="rounded-xl border border-ink-700 bg-ink-850 p-3">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-400">{group}</p>
              <div className="space-y-2">
                {list.map((t) => {
                  const on = value.tools.includes(t.name)
                  const needs = value.approvalTools.includes(t.name)
                  return (
                    <div key={t.name} className="flex items-start gap-2.5">
                      <Toggle checked={on} onChange={(v) => toggleTool(t, v)} label={t.name} />
                      <div className="min-w-0 flex-1">
                        <p className="font-mono text-xs text-ink-100">{t.name}</p>
                        <p className="text-[11px] leading-snug text-ink-400">{t.description}</p>
                      </div>
                      {on && (
                        <button
                          type="button"
                          onClick={() => toggleApproval(t.name, !needs)}
                          title={needs ? 'Needs approval (click to allow without asking)' : 'Runs without asking (click to require approval)'}
                          className={cx('rounded-md p-1', needs ? 'text-amber-400 hover:bg-amber-400/10' : 'text-ink-600 hover:bg-ink-800 hover:text-ink-300')}
                        >
                          <ShieldCheck size={15} />
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h3 className="mb-1 text-sm font-semibold">Skills</h3>
        <p className="mb-3 text-xs text-ink-400">Reusable working methods. Add your own on the Skills page.</p>
        <div className="flex flex-wrap gap-2">
          {(skills.data ?? []).map((s) => {
            const on = value.skillIds.includes(s.id)
            return (
              <button
                key={s.id}
                type="button"
                title={s.description}
                onClick={() => toggleSkill(s)}
                className={cx('rounded-full border px-3 py-1 text-xs transition-colors', on ? 'border-brand-500 bg-brand-500/15 text-brand-300' : 'border-ink-700 text-ink-300 hover:border-ink-600')}
              >
                {s.name}
              </button>
            )
          })}
        </div>
      </section>
      <AvatarMaker open={making} value={value.avatar} color={value.color} name={value.name} onClose={() => setMaking(false)} onSave={(a) => set('avatar', a)} />
    </div>
  )
}
