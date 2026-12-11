import { Check, Download, FolderUp, Loader2, Plus, Search, Store } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { MarketSkill, Skill } from '@shared/types'
import { SkillIcon } from '../components/SkillIcon'
import { Badge, Button, Card, Empty, ErrorNote, Field, Input, Modal, PageHeader, Tabs, Textarea, Toggle } from '../components/ui'
import { api, useData } from '../lib'

const compact = (n: number): string =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k` : String(n)

function sourceBadge(s: Skill): React.ReactNode {
  if (s.builtin) return <Badge>Built in</Badge>
  if (s.source?.startsWith('learned:')) return <Badge tone="mint">Self-learned</Badge>
  if (s.source === 'upload') return <Badge tone="sky">Uploaded</Badge>
  if (s.source?.startsWith('bundled:')) return <Badge>Included</Badge>
  if (s.source?.startsWith('plugin:')) return <Badge tone="brand">Plugin</Badge>
  if (s.source) return <Badge tone="brand">Skill Market</Badge>
  return <Badge tone="sky">Yours</Badge>
}

function MySkills({ onBrowse }: { onBrowse: () => void }) {
  const skills = useData(() => api.listSkills(), [], (e) => e.type === 'skills')
  const teammates = useData(() => api.listTeammates(), [], (e) => e.type === 'teammate')
  const [edit, setEdit] = useState<Partial<Skill> | null>(null)
  const [view, setView] = useState<Skill | null>(null)
  const [files, setFiles] = useState<string[]>([])
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (view) void api.skillFiles(view.id).then(setFiles)
  }, [view])

  const save = async (): Promise<void> => {
    if (!edit?.name || !edit.instructions) return
    await api.saveSkill({ id: edit.id, name: edit.name, description: edit.description ?? '', instructions: edit.instructions })
    setEdit(null)
  }
  const upload = async (): Promise<void> => {
    setErr(null)
    const dir = await api.pickFolder('Choose a skill folder (it must contain SKILL.md)')
    if (!dir) return
    try {
      await api.uploadSkill(dir, true)
    } catch (e) {
      setErr((e as Error).message)
    }
  }
  const usedBy = (id: string): number => (teammates.data ?? []).filter((t) => t.skillIds.includes(id)).length

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-ink-400">Teammates see each skill's name and description, and load the full skill only when a task needs it.</p>
        <div className="flex gap-2">
          <Button onClick={() => void upload()}>
            <FolderUp size={14} /> Upload skill
          </Button>
          <Button onClick={() => setEdit({})}>
            <Plus size={14} /> Write a skill
          </Button>
          <Button variant="primary" onClick={onBrowse}>
            <Store size={14} /> Skill Market
          </Button>
        </div>
      </div>
      <ErrorNote>{err}</ErrorNote>
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-3">
        {(skills.data ?? []).map((s) => (
          <Card key={s.id} className="flex cursor-pointer flex-col p-4 transition-colors hover:border-ink-600" onClick={() => setView(s)}>
            <div className="flex items-start gap-3">
              <SkillIcon name={s.name} description={s.description} learned={s.source?.startsWith('learned:')} size={34} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s.name) ? pretty(s.name) : s.name}</p>
                <p className="mt-0.5 line-clamp-2 text-xs text-ink-400">{s.description || 'No description'}</p>
              </div>
            </div>
            <div className="mt-3 flex items-center gap-2">
              {sourceBadge(s)}
              <span className="text-[11px] text-ink-400">{usedBy(s.id) === 1 ? '1 teammate' : `${usedBy(s.id)} teammates`}</span>
            </div>
          </Card>
        ))}
      </div>

      <Modal open={!!view} onClose={() => setView(null)} title={view?.name ?? ''} wide>
        {view && (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              {sourceBadge(view)}
              {view.source && !view.builtin && !/^(learned|bundled|plugin):/.test(view.source) && view.source !== 'upload' && (
                <button className="text-xs text-brand-300 hover:underline" onClick={() => void api.openExternal(`https://skills.sh/${view.source}`)}>
                  {view.source}
                </button>
              )}
            </div>
            <p className="text-sm text-ink-300">{view.description}</p>
            <pre className="max-h-[45vh] overflow-y-auto whitespace-pre-wrap rounded-lg border border-ink-700 bg-ink-850 p-3 text-xs text-ink-300">{view.instructions}</pre>
            {files.length > 0 && (
              <div>
                <p className="mb-1 text-xs font-medium text-ink-300">Bundled files</p>
                <p className="font-mono text-[11px] text-ink-400">{files.join(' · ')}</p>
              </div>
            )}
            {!view.builtin && (
              <div className="flex justify-end gap-2">
                {!view.source && (
                  <Button onClick={() => { setEdit(view); setView(null) }}>Edit</Button>
                )}
                <Button variant="danger" onClick={() => void api.deleteSkill(view.id).then(() => setView(null))}>
                  Remove
                </Button>
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit skill' : 'Write a skill'} wide>
        <div className="space-y-3">
          <Field label="Name">
            <Input value={edit?.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="e.g. release-notes" />
          </Field>
          <Field label="When to use it" hint="Teammates decide whether to load the skill from this line, so say when it applies.">
            <Input value={edit?.description ?? ''} onChange={(e) => setEdit({ ...edit, description: e.target.value })} />
          </Field>
          <Field label="Instructions" hint="Write it like a checklist for a new colleague: steps, format, what to avoid.">
            <Textarea rows={12} value={edit?.instructions ?? ''} onChange={(e) => setEdit({ ...edit, instructions: e.target.value })} />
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

/** "frontend-design" → "Frontend design" */
const pretty = (name: string): string => {
  const t = name.replace(/[-_]+/g, ' ').trim()
  return t.charAt(0).toUpperCase() + t.slice(1)
}


function SkillMarket() {
  const categories = useData(() => api.skillCategories(), [])
  const [q, setQ] = useState('')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<MarketSkill[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [assignAll, setAssignAll] = useState(true)
  const [sort, setSort] = useState<'installs' | 'name'>('installs')
  const [hideInstalled, setHideInstalled] = useState(false)

  // Show the last popular list straight away; the fresh one replaces it when it arrives.
  useEffect(() => {
    void api.cachedSkillMarket().then((c) => setResults((r) => r ?? (c.length ? c : null)))
  }, [])

  // Search as you type, a moment after the last key.
  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim().length >= 2 ? q.trim() : ''), 350)
    return () => clearTimeout(t)
  }, [q])

  useEffect(() => {
    let live = true
    setLoading(true)
    setErr(null)
    api
      .searchSkillMarket(query)
      .then(
        (r) => live && setResults(r),
        (e: Error) => live && setErr(e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
      )
      .finally(() => live && setLoading(false))
    return () => {
      live = false
    }
  }, [query])

  const install = async (s: MarketSkill): Promise<void> => {
    setBusy(s.id)
    setErr(null)
    try {
      await api.installSkill(s.id, assignAll)
      setResults((r) => r?.map((x) => (x.id === s.id ? { ...x, installed: true } : x)) ?? null)
    } catch (e) {
      setErr((e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
    } finally {
      setBusy(null)
    }
  }

  const shown = [...(results ?? [])]
    .filter((s) => !hideInstalled || !s.installed)
    .sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) : b.installs - a.installs))

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <div className="relative flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search thousands of free skills: pdf, research, code review, marketing…" className="pl-9" />
          {loading && <Loader2 size={14} className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-ink-400" />}
        </div>
        <label className="flex items-center gap-2 text-xs text-ink-300">
          <Toggle checked={assignAll} onChange={setAssignAll} label="Give to all teammates" /> Give to all teammates
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          onClick={() => setQ('')}
          className={`rounded-full border px-3 py-1 text-xs ${!query ? 'border-brand-500 bg-brand-500 text-white' : 'border-ink-700 text-ink-300 hover:text-ink-100'}`}
        >
          Popular
        </button>
        {(categories.data ?? []).map((c) => (
          <button
            key={c}
            onClick={() => setQ(c)}
            className={`rounded-full border px-3 py-1 text-xs capitalize ${query.toLowerCase() === c ? 'border-brand-500 bg-brand-500 text-white' : 'border-ink-700 text-ink-300 hover:text-ink-100'}`}
          >
            {c}
          </button>
        ))}
        <span className="flex-1" />
        <label className="flex items-center gap-1.5 text-xs text-ink-400">
          <input type="checkbox" checked={hideInstalled} onChange={(e) => setHideInstalled(e.target.checked)} /> Hide installed
        </label>
        <select value={sort} onChange={(e) => setSort(e.target.value as 'installs' | 'name')} className="h-7 rounded-md border border-ink-700 bg-white px-2 text-xs">
          <option value="installs">Most installed</option>
          <option value="name">Name</option>
        </select>
      </div>
      <p className="text-xs text-ink-400">
        {!results ? 'Loading skills' : query ? `${shown.length} results for "${query}"` : `${shown.length} popular skills`} from the open{' '}
        <button className="text-brand-300 hover:underline" onClick={() => void api.openExternal('https://skills.sh')}>
          skills.sh
        </button>{' '}
        directory. Skills use the open SKILL.md format, so ones made for other agents work here too.
      </p>
      <ErrorNote>{err}</ErrorNote>
      {!results && loading ? (
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
          {Array.from({ length: 9 }, (_, i) => (
            <div key={i} className="h-[92px] animate-pulse rounded-xl border border-ink-700 bg-ink-850" />
          ))}
        </div>
      ) : results && shown.length === 0 ? (
        <Empty icon={<Search size={20} />} title="No skills found">
          Try a broader word.
        </Empty>
      ) : (
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
          {shown.map((s) => {
            return (
              <Card key={s.id} className="flex flex-col p-4">
                <div className="flex items-start gap-3">
                  <SkillIcon name={s.name} size={36} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium" title={s.name}>
                      {pretty(s.name)}
                    </p>
                    <button className="block max-w-full truncate text-left text-[11px] text-ink-400 hover:text-brand-300" onClick={() => void api.openExternal(`https://skills.sh/${s.id}`)} title="Open on skills.sh">
                      {s.source}
                    </button>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between">
                  <span className="flex items-center gap-1 text-[11px] text-ink-400">
                    <Download size={11} /> {compact(s.installs)} installs
                  </span>
                  {s.installed ? (
                    <Badge tone="mint">
                      <Check size={11} /> Installed
                    </Badge>
                  ) : (
                    <Button size="sm" onClick={() => void install(s)} disabled={busy !== null}>
                      {busy === s.id ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />} Install
                    </Button>
                  )}
                </div>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}

export function SkillsPage() {
  const [tab, setTab] = useState<'mine' | 'market'>('mine')
  return (
    <div>
      <PageHeader title="Skills" subtitle="Working methods your teammates load when a task needs them. Install from the Skill Market, upload your own, or let teammates learn them." />
      <div className="px-10">
        <Tabs value={tab} onChange={setTab} tabs={[{ id: 'mine', label: 'My skills' }, { id: 'market', label: 'Skill Market' }]} />
      </div>
      <div className="px-10 py-6">{tab === 'mine' ? <MySkills onBrowse={() => setTab('market')} /> : <SkillMarket />}</div>
    </div>
  )
}
