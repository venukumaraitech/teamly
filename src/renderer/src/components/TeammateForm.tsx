import { ChevronDown, Cpu, FolderOpen, Paintbrush, Plug, ShieldAlert, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { AvatarMaker } from '../avatar/AvatarMaker'
import { DEFAULT_MODEL_OPTIONS, type ModelOptions, type Skill, type TeammateInput, type ToolInfo } from '@shared/types'
import { api, useData } from '../lib'
import { ModelPicker } from './ModelPicker'
import { Avatar, Field, Input, Textarea, Toggle, cx } from './ui'

const QUICK = ['Ada', 'Milo', 'Iris', 'Kai', 'Nova', 'Tess', 'Pip', 'Quinn'].map((s) => `face:${s}`)
const COLORS = ['#5B5BD6', '#E5484D', '#12A594', '#F5B544', '#3E9BFF', '#D864D8', '#30A46C', '#F76B15']

export function TeammateForm({ value, onChange }: { value: TeammateInput; onChange: (v: TeammateInput) => void }) {
  const tools = useData(() => api.tools(), [])
  const skills = useData(() => api.listSkills(), [], (e) => e.type === 'skills')
  const connectors = useData(() => api.listConnectors(), [], (e) => e.type === 'mcp')
  const statuses = useData(() => api.connectorStatuses(), [], (e) => e.type === 'mcp')
  const toggleConnector = (id: string, on: boolean): void => {
    const key = `mcp:${id}`
    onChange({
      ...value,
      tools: on ? [...new Set([...value.tools, key])] : value.tools.filter((x) => x !== key),
      approvalTools: on ? [...new Set([...value.approvalTools, key])] : value.approvalTools.filter((x) => x !== key)
    })
  }
  const pickWorkDir = async (): Promise<void> => {
    const dir = await api.pickFolder('Choose the project folder this teammate works in')
    if (dir) set('workDir', dir)
  }
  const [making, setMaking] = useState(false)
  const settings = useData(() => api.settings(), [], (e) => e.type === 'settings')
  const opts: ModelOptions = { ...DEFAULT_MODEL_OPTIONS, ...value.modelOptions }
  const setOpt = <K extends keyof ModelOptions>(k: K, v: ModelOptions[K]): void => onChange({ ...value, modelOptions: { ...opts, [k]: v } })
  const tuned = opts.temperature != null || opts.maxTokens != null || opts.timeoutSec != null
  const [advanced, setAdvanced] = useState(tuned)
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
    <div className="@container">
    <div className="grid items-start gap-x-10 gap-y-8 @[56rem]:grid-cols-2">
      <div className="min-w-0 space-y-8">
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
        <div className="grid content-start gap-4">
          <Field label="Name">
            <Input value={value.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Ada" />
          </Field>
          <Field label="Role">
            <Input value={value.role} onChange={(e) => set('role', e.target.value)} placeholder="e.g. Software engineer" />
          </Field>
        </div>
      </section>

      <section className="rounded-xl border border-ink-700 p-4">
        <div className="mb-3 flex items-center gap-2">
          <Cpu size={15} className="text-ink-400" />
          <h3 className="text-sm font-semibold">Model</h3>
          <span className="text-xs text-ink-400">Each teammate can think with a different NVIDIA NIM model.</span>
        </div>
        <ModelPicker value={value.model ?? ''} onChange={(m) => set('model', m || null)} allowDefault defaultModel={settings.data?.defaultModel} enabled={settings.data?.hasNimKey ?? true} />
        <button type="button" onClick={() => setAdvanced(!advanced)} className="mt-3 flex items-center gap-1 text-xs font-medium text-ink-300 hover:text-ink-100">
          <ChevronDown size={13} className={cx('transition-transform', !advanced && '-rotate-90')} /> Advanced model settings{tuned && !advanced ? ' (changed)' : ''}
        </button>
        {advanced && (
          <div className="mt-3 grid grid-cols-3 gap-4">
            <Field label="Creativity" hint={opts.temperature == null ? "The model's default." : opts.temperature <= 0.3 ? 'Focused and repeatable.' : opts.temperature >= 1 ? 'Varied and creative.' : 'Balanced.'}>
              <div className="flex h-9 items-center gap-2">
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.1}
                  value={opts.temperature ?? 0.6}
                  onChange={(e) => setOpt('temperature', Number(e.target.value))}
                  className={cx('flex-1 accent-[#141414]', opts.temperature == null && 'opacity-40')}
                />
                <span className="w-8 text-right text-xs tabular-nums text-ink-300">{opts.temperature == null ? 'Auto' : opts.temperature.toFixed(1)}</span>
              </div>
            </Field>
            <Field label="Longest reply" hint="In tokens. Lower is quicker. Empty means 8192.">
              <Input
                type="number"
                min={256}
                max={65536}
                step={256}
                placeholder="8192"
                value={opts.maxTokens ?? ''}
                onChange={(e) => setOpt('maxTokens', e.target.value ? Number(e.target.value) : null)}
              />
            </Field>
            <Field label="Give up after" hint="Seconds of silence from the model. Empty means 90.">
              <Input
                type="number"
                min={15}
                max={600}
                step={5}
                placeholder="90"
                value={opts.timeoutSec ?? ''}
                onChange={(e) => setOpt('timeoutSec', e.target.value ? Number(e.target.value) : null)}
              />
            </Field>
            {tuned && (
              <button type="button" onClick={() => onChange({ ...value, modelOptions: { ...DEFAULT_MODEL_OPTIONS } })} className="col-span-3 justify-self-start text-xs text-ink-400 hover:text-ink-100">
                Reset to defaults
              </button>
            )}
          </div>
        )}
      </section>

      <section className="space-y-4">
        <Field label="How they work" hint="Responsibilities, what good output looks like, who they work with.">
          <Textarea rows={4} value={value.instructions} onChange={(e) => set('instructions', e.target.value)} />
        </Field>
        <Field label="Boundaries" hint="Things they must never do. These are given to the model as hard rules.">
          <Textarea rows={3} value={value.boundaries} onChange={(e) => set('boundaries', e.target.value)} />
        </Field>
      </section>
      </div>

      <div className="min-w-0 space-y-8">
      <section>
        <h3 className="mb-1 text-sm font-semibold">Work folder</h3>
        <p className="mb-3 text-xs text-ink-400">Where this teammate reads and writes files and runs commands. Point it at a project to let it work on real code or documents.</p>
        <div className="flex items-center gap-2 rounded-lg border border-ink-700 bg-ink-950 px-3 py-2.5 font-mono text-xs">
          <FolderOpen size={14} className="text-ink-400" />
          <span className="flex-1 truncate">{value.workDir || 'Their own folder in the Teamly workspace'}</span>
          {value.workDir && (
            <button type="button" className="text-ink-300 hover:text-ink-100" onClick={() => set('workDir', null)}>
              Reset
            </button>
          )}
          <button type="button" className="text-brand-300 hover:underline" onClick={() => void pickWorkDir()}>
            Choose folder
          </button>
        </div>
        <div className="mt-3 flex items-start gap-3 rounded-xl border border-ink-700 bg-ink-850 p-3">
          <ShieldAlert size={16} className="mt-0.5 text-amber-400" />
          <div className="flex-1">
            <p className="text-sm font-medium">Confirm risky commands</p>
            <p className="text-xs text-ink-400">
              Pause shell commands that delete or move files, need admin rights, download and run code, kill processes or touch SSH keys, and ask you in Approvals first.
            </p>
          </div>
          <Toggle checked={value.riskCheck !== false} onChange={(v) => set('riskCheck', v)} label="Confirm risky commands" />
        </div>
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
        <h3 className="mb-1 text-sm font-semibold">Connectors</h3>
        <p className="mb-3 text-xs text-ink-400">
          Services this teammate can use through MCP. With <ShieldCheck size={12} className="inline text-amber-400" /> on, actions that change things wait for approval; read-only tools run directly. Add more on the Connectors page.
        </p>
        {(connectors.data ?? []).length === 0 ? (
          <p className="text-xs text-ink-400">No connectors yet.</p>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {(connectors.data ?? []).map((c) => {
              const key = `mcp:${c.id}`
              const on = value.tools.includes(key)
              const needs = value.approvalTools.includes(key)
              const st = statuses.data?.[c.id]
              return (
                <div key={c.id} className="flex items-center gap-2.5 rounded-xl border border-ink-700 bg-ink-850 p-3">
                  <Toggle checked={on} onChange={(v) => toggleConnector(c.id, v)} label={c.name} />
                  <Plug size={14} className="text-ink-400" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-ink-100">{c.name}</p>
                    <p className="text-[11px] text-ink-400">{st?.state === 'connected' ? `${st.tools.length} tools` : st?.state ?? 'off'}</p>
                  </div>
                  {on && (
                    <button
                      type="button"
                      onClick={() => toggleApproval(key, !needs)}
                      title={needs ? 'Actions need approval (click to allow without asking)' : 'Runs without asking (click to require approval)'}
                      className={cx('rounded-md p-1', needs ? 'text-amber-400 hover:bg-amber-400/10' : 'text-ink-600 hover:bg-ink-800 hover:text-ink-300')}
                    >
                      <ShieldCheck size={15} />
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </section>

      <section>
        <h3 className="mb-1 text-sm font-semibold">Skills</h3>
        <p className="mb-3 text-xs text-ink-400">Working methods this teammate can load when a task needs them. Find more in the Skill Market.</p>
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
      </div>
    </div>
      <AvatarMaker open={making} value={value.avatar} color={value.color} name={value.name} onClose={() => setMaking(false)} onSave={(a) => set('avatar', a)} />
    </div>
  )
}
