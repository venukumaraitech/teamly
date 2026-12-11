import { AlertTriangle, Check, Download, ExternalLink, Loader2, Puzzle, Search, Trash2 } from 'lucide-react'
import { PluginLogo } from '../components/PluginLogo'
import { useEffect, useMemo, useState } from 'react'
import type { InstalledPlugin, MarketPlugin } from '@shared/types'
import { Badge, Button, Card, Empty, ErrorNote, Input, PageHeader, Tabs, Toggle, cx } from '../components/ui'
import { api } from '../lib'

const label = (c: string): string => c.charAt(0).toUpperCase() + c.slice(1)

function Market({ onInstalled }: { onInstalled: () => void }) {
  const [all, setAll] = useState<MarketPlugin[] | null>(null)
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('all')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [assignAll, setAssignAll] = useState(true)

  useEffect(() => {
    api.pluginMarket('').then(setAll, (e: Error) => setErr(e.message))
  }, [])

  const cats = useMemo(() => {
    const counts = new Map<string, number>()
    for (const p of all ?? []) counts.set(p.category, (counts.get(p.category) ?? 0) + 1)
    return [...counts.entries()].sort((a, b) => b[1] - a[1])
  }, [all])
  const term = q.trim().toLowerCase()
  const shown = (all ?? []).filter((p) => (cat === 'all' || p.category === cat) && (!term || `${p.name} ${p.description} ${p.author}`.toLowerCase().includes(term)))

  const install = async (p: MarketPlugin): Promise<void> => {
    setBusy(p.id)
    setErr(null)
    try {
      await api.installPlugin(p.id, assignAll)
      setAll((list) => list?.map((x) => (x.id === p.id ? { ...x, installed: true } : x)) ?? null)
      onInstalled()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <div className="relative flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${all?.length ?? ''} plugins…`} className="pl-9" />
        </div>
        <label className="flex items-center gap-2 text-xs text-ink-300">
          <Toggle checked={assignAll} onChange={setAssignAll} label="Give to all teammates" /> Give to all teammates
        </label>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {[['all', all?.length ?? 0] as const, ...cats].map(([c, n]) => (
          <button key={c} onClick={() => setCat(c)} className={cx('rounded-full border px-2.5 py-1 text-xs', cat === c ? 'border-brand-500 bg-brand-500 text-white' : 'border-ink-700 text-ink-300 hover:text-ink-100')}>
            {c === 'all' ? 'All' : label(c)} <span className="opacity-60">{n}</span>
          </button>
        ))}
      </div>
      <p className="text-xs text-ink-400">
        Plugins use the open Claude Code plugin format. Installing one adds its skills and commands as skills, and its MCP servers as connectors.
      </p>
      <ErrorNote>{err}</ErrorNote>
      {!all ? (
        <div className="flex justify-center py-16 text-ink-400">{!err && <Loader2 className="animate-spin" size={20} />}</div>
      ) : shown.length === 0 ? (
        <Empty icon={<Search size={20} />} title="No plugins found" />
      ) : (
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
          {shown.map((p) => (
            <Card key={p.id} className="flex flex-col p-4">
              <div className="flex items-start gap-3">
                <PluginLogo name={p.name} description={p.description} category={p.category} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{p.name}</p>
                  <p className="truncate text-[11px] text-ink-400">{p.author || 'Community'}</p>
                </div>
              </div>
              <p className="mt-2 line-clamp-3 flex-1 text-xs text-ink-400">{p.description}</p>
              <div className="mt-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Badge>{label(p.category)}</Badge>
                  {p.homepage && (
                    <button className="text-ink-400 hover:text-ink-100" onClick={() => void api.openExternal(p.homepage!)} aria-label="Website">
                      <ExternalLink size={13} />
                    </button>
                  )}
                </div>
                {p.installed ? (
                  <Badge tone="mint">
                    <Check size={11} /> Installed
                  </Badge>
                ) : (
                  <Button size="sm" onClick={() => void install(p)} disabled={busy !== null || !p.installable} title={p.installable ? undefined : 'Not hosted on GitHub'}>
                    {busy === p.id ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />} Install
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}

function Mine({ version }: { version: number }) {
  const [list, setList] = useState<InstalledPlugin[]>([])
  const load = (): void => void api.installedPlugins().then(setList)
  useEffect(load, [version])
  if (list.length === 0) return <Empty icon={<Puzzle size={20} />} title="No plugins installed">Browse the Plugin Market to add bundles of skills and connectors.</Empty>
  return (
    <div className="space-y-3">
      {list.map((p) => (
        <Card key={p.name} className="flex items-start gap-3 p-4">
          <PluginLogo name={p.name} />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">{p.name}</p>
            <p className="text-xs text-ink-400">
              {p.skillIds.length} skill(s) · {p.serverIds.length} connector(s)
            </p>
            {p.needs.length > 0 && (
              <p className="mt-1 flex items-start gap-1.5 text-xs text-amber-400">
                <AlertTriangle size={12} className="mt-0.5 shrink-0" /> Set these on the Connectors page: {p.needs.join(', ')}
              </p>
            )}
          </div>
          <Button size="sm" variant="ghost" onClick={() => void api.removePlugin(p.name).then(load)} aria-label="Remove">
            <Trash2 size={13} />
          </Button>
        </Card>
      ))}
    </div>
  )
}

export function PluginsPage() {
  const [tab, setTab] = useState<'market' | 'mine'>('market')
  const [version, setVersion] = useState(0)
  return (
    <div>
      <PageHeader title="Plugins" subtitle="Ready-made bundles of skills, commands and connectors for a job, from the open plugin marketplace." />
      <div className="px-10">
        <Tabs value={tab} onChange={setTab} tabs={[{ id: 'market', label: 'Plugin Market' }, { id: 'mine', label: 'My plugins' }]} />
      </div>
      <div className="px-10 py-6">{tab === 'market' ? <Market onInstalled={() => setVersion((v) => v + 1)} /> : <Mine version={version} />}</div>
    </div>
  )
}
