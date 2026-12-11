import { Check, ChevronDown, ExternalLink, KeyRound, Loader2, LogOut, Plug, Plus, RefreshCw, Search, Trash2, Wrench } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { MarketConnector, McpServer, McpServerInput, McpStatus } from '@shared/types'
import { Badge, Button, Card, Empty, ErrorNote, Field, Input, Modal, PageHeader, Tabs, Toggle, cx } from '../components/ui'
import { api, useData } from '../lib'

const STATE_TONE: Record<McpStatus['state'], 'mint' | 'amber' | 'rose' | 'neutral'> = { connected: 'mint', connecting: 'amber', auth: 'amber', error: 'rose', off: 'neutral' }
const STATE_LABEL: Record<McpStatus['state'], string> = { connected: 'Connected', connecting: 'Connecting…', auth: 'Needs sign-in', error: 'Error', off: 'Off' }

const TINTS = ['#e8f5ec', '#e9f0ff', '#fff3e6', '#f3ecff', '#e6f7f7', '#ffeef0']
/** A lettered badge per service (no remote logos, so nothing is fetched from third parties). */
function Logo({ name }: { name: string }) {
  const n = [...name].reduce((a, ch) => a + ch.charCodeAt(0), 0)
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-ink-700 text-sm font-semibold text-ink-100" style={{ background: TINTS[n % TINTS.length] }}>
      {name.replace(/[^A-Za-z0-9]/g, '').slice(0, 1).toUpperCase() || <Plug size={16} />}
    </span>
  )
}

/** Install form for a market connector: asks for the values it needs, then saves and connects it. */
function InstallModal({ item, onClose, onDone }: { item: MarketConnector | null; onClose: () => void; onDone: () => void }) {
  const [values, setValues] = useState<Record<string, string>>({})
  const [assignAll, setAssignAll] = useState(true)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    setValues({})
    setErr(null)
  }, [item])
  if (!item?.install) return null
  const missing = item.inputs.some((i) => i.required && !values[i.name]?.trim())
  const go = async (): Promise<void> => {
    setBusy(true)
    setErr(null)
    try {
      const secrets = Object.fromEntries(Object.entries(values).filter(([, v]) => v.trim()).map(([k, v]) => [k, v.trim()]))
      const saved = await api.saveConnector({ ...item.install!, secrets, enabled: true }, assignAll)
      if (item.signIn) await api.signInConnector(saved.id)
      onDone()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const cmd = item.install.transport === 'http' ? item.install.url : [item.install.command, ...item.install.args].join(' ')
  return (
    <Modal open onClose={onClose} title={`Add ${item.name}`}>
      <div className="space-y-4">
        <p className="text-sm text-ink-300">{item.description}</p>
        <div className="rounded-lg border border-ink-700 bg-ink-850 px-3 py-2 font-mono text-[11px] text-ink-400">{cmd}</div>
        {item.install.transport === 'stdio' && (
          <p className="text-xs text-ink-400">
            Runs on this computer with {item.install.command === 'uvx' ? 'uv (Python)' : 'Node.js'}, which must be installed.
          </p>
        )}
        {item.signIn && (
          <p className="flex items-start gap-2 rounded-lg border border-ink-700 bg-ink-850 px-3 py-2 text-xs text-ink-300">
            <KeyRound size={14} className="mt-0.5 shrink-0" /> Your browser will open {item.name}'s own sign-in page. Teamly keeps the access it grants, encrypted, on this computer.
          </p>
        )}
        {item.inputs.map((i) => (
          <Field key={i.name} label={`${i.name.replace(/[{}]/g, '')}${i.required ? '' : ' (optional)'}`} hint={i.description}>
            <Input type={i.secret ? 'password' : 'text'} placeholder={i.placeholder} value={values[i.name] ?? ''} onChange={(e) => setValues({ ...values, [i.name]: e.target.value })} />
          </Field>
        ))}
        <label className="flex items-center gap-2 text-sm text-ink-300">
          <Toggle checked={assignAll} onChange={setAssignAll} label="Give to all teammates" /> Give to all teammates (actions that change things need approval)
        </label>
        <ErrorNote>{err}</ErrorNote>
        <div className="flex justify-end">
          <Button variant="primary" onClick={() => void go()} disabled={busy || missing}>
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Plug size={14} />} {busy && item.signIn ? 'Waiting for sign-in…' : item.signIn ? 'Add and sign in' : 'Add connector'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

/** Add or edit a connector by hand: a local command (stdio) or a remote URL (HTTP). */
function CustomModal({ open, editing, onClose }: { open: boolean; editing: McpServer | null; onClose: () => void }) {
  const blank: McpServerInput = { name: '', description: '', transport: 'stdio', command: 'npx', args: [], url: '', secrets: {}, enabled: true, origin: null }
  const [v, setV] = useState<McpServerInput>(blank)
  const [argText, setArgText] = useState('')
  const [pairs, setPairs] = useState<{ k: string; v: string }[]>([])
  const [assignAll, setAssignAll] = useState(true)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    if (!open) return
    setErr(null)
    if (editing) {
      setV({ ...editing, url: editing.url ?? '', command: editing.command ?? '', secrets: {} })
      setArgText(editing.args.join(' '))
      setPairs(editing.secretKeys.map((k) => ({ k, v: '' })))
    } else {
      setV(blank)
      setArgText('')
      setPairs([])
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing])
  const save = async (): Promise<void> => {
    setErr(null)
    try {
      const secrets: Record<string, string> = {}
      for (const p of pairs) if (p.k.trim() && p.v) secrets[p.k.trim()] = p.v
      const args = argText.match(/"[^"]*"|\S+/g)?.map((a) => a.replace(/^"|"$/g, '')) ?? []
      await api.saveConnector({ ...v, args, secrets }, !editing && assignAll)
      onClose()
    } catch (e) {
      setErr((e as Error).message)
    }
  }
  const http = v.transport === 'http'
  return (
    <Modal open={open} onClose={onClose} title={editing ? `Edit ${editing.name}` : 'Add a custom connector'}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          {(['stdio', 'http'] as const).map((t) => (
            <button key={t} onClick={() => setV({ ...v, transport: t })} className={cx('rounded-lg border px-3 py-2 text-left text-sm', v.transport === t ? 'border-brand-500 bg-brand-500/10' : 'border-ink-700')}>
              <p className="font-medium">{t === 'stdio' ? 'Local command' : 'Remote URL'}</p>
              <p className="text-xs text-ink-400">{t === 'stdio' ? 'Runs an MCP server on this computer' : 'Streamable HTTP MCP endpoint'}</p>
            </button>
          ))}
        </div>
        <Field label="Name">
          <Input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="e.g. Linear" />
        </Field>
        {http ? (
          <Field label="URL">
            <Input value={v.url ?? ''} onChange={(e) => setV({ ...v, url: e.target.value })} placeholder="https://example.com/mcp" />
          </Field>
        ) : (
          <div className="grid grid-cols-[140px_1fr] gap-2">
            <Field label="Command">
              <Input value={v.command ?? ''} onChange={(e) => setV({ ...v, command: e.target.value })} />
            </Field>
            <Field label="Arguments">
              <Input value={argText} onChange={(e) => setArgText(e.target.value)} placeholder="-y @scope/some-mcp-server" />
            </Field>
          </div>
        )}
        <div>
          <p className="mb-1.5 text-[13px] font-medium text-ink-300">{http ? 'Headers' : 'Environment variables'}</p>
          <div className="space-y-2">
            {pairs.map((p, i) => (
              <div key={i} className="flex gap-2">
                <Input value={p.k} onChange={(e) => setPairs(pairs.map((x, j) => (j === i ? { ...x, k: e.target.value } : x)))} placeholder={http ? 'Authorization' : 'API_KEY'} className="w-44" />
                <Input type="password" value={p.v} onChange={(e) => setPairs(pairs.map((x, j) => (j === i ? { ...x, v: e.target.value } : x)))} placeholder={editing ? '•••• saved (type to replace)' : 'value'} />
                <Button variant="ghost" onClick={() => setPairs(pairs.filter((_, j) => j !== i))} aria-label="Remove">
                  <Trash2 size={14} />
                </Button>
              </div>
            ))}
            <Button size="sm" variant="ghost" onClick={() => setPairs([...pairs, { k: '', v: '' }])}>
              <Plus size={13} /> Add {http ? 'header' : 'variable'}
            </Button>
          </div>
          <p className="mt-1 text-xs text-ink-400">Values are encrypted with your system keychain.</p>
        </div>
        {!editing && (
          <label className="flex items-center gap-2 text-sm text-ink-300">
            <Toggle checked={assignAll} onChange={setAssignAll} label="Give to all teammates" /> Give to all teammates
          </label>
        )}
        <ErrorNote>{err}</ErrorNote>
        <div className="flex justify-end">
          <Button variant="primary" onClick={() => void save()}>
            Save and connect
          </Button>
        </div>
      </div>
    </Modal>
  )
}

function MyConnectors({ onBrowse }: { onBrowse: () => void }) {
  const servers = useData(() => api.listConnectors(), [], (e) => e.type === 'mcp')
  const statuses = useData(() => api.connectorStatuses(), [], (e) => e.type === 'mcp')
  const [open, setOpen] = useState<string | null>(null)
  const [custom, setCustom] = useState<{ editing: McpServer | null } | null>(null)
  const list = servers.data ?? []

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-ink-400">Connectors are MCP servers. Their tools become available to the teammates you give them to.</p>
        <div className="flex gap-2">
          <Button onClick={() => setCustom({ editing: null })}>
            <Plus size={14} /> Custom connector
          </Button>
          <Button variant="primary" onClick={onBrowse}>
            <Plug size={14} /> Connector Market
          </Button>
        </div>
      </div>
      {list.length === 0 ? (
        <Empty icon={<Plug size={20} />} title="No connectors yet">
          Add a browser, GitHub, Notion, docs search and more from the Connector Market.
        </Empty>
      ) : (
        <div className="space-y-3">
          {list.map((s) => {
            const st = statuses.data?.[s.id] ?? { state: 'off' as const, tools: [] }
            return (
              <Card key={s.id} className="p-4">
                <div className="flex items-center gap-3">
                  <Logo name={s.name} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium">{s.name}</p>
                      <Badge tone={STATE_TONE[st.state]} dot={st.state === 'connecting'}>
                        {STATE_LABEL[st.state]}
                      </Badge>
                    </div>
                    <p className="truncate font-mono text-[11px] text-ink-400">{s.transport === 'http' ? s.url : [s.command, ...s.args].join(' ')}</p>
                    {st.error && <p className={cx('mt-0.5 text-xs', st.state === 'auth' ? 'text-amber-400' : 'text-rose-400')}>{st.error}</p>}
                  </div>
                  {st.tools.length > 0 && (
                    <button onClick={() => setOpen(open === s.id ? null : s.id)} className="flex items-center gap-1 text-xs text-ink-300 hover:text-ink-100">
                      <Wrench size={12} /> {st.tools.length} tools <ChevronDown size={12} className={cx('transition-transform', open === s.id && 'rotate-180')} />
                    </button>
                  )}
                  {st.state === 'auth' && (
                    <Button size="sm" variant="primary" onClick={() => void api.signInConnector(s.id).catch(() => undefined)}>
                      <KeyRound size={13} /> Sign in
                    </Button>
                  )}
                  {s.signedIn && (
                    <Button size="sm" variant="ghost" onClick={() => void api.signOutConnector(s.id)} title="Sign out">
                      <LogOut size={13} />
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => void api.reconnectConnector(s.id)} title="Reconnect">
                    <RefreshCw size={13} />
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setCustom({ editing: s })}>
                    Edit
                  </Button>
                  <Toggle checked={s.enabled} onChange={(v) => void api.setConnectorEnabled(s.id, v).then(servers.reload)} label="Enabled" />
                  <Button size="sm" variant="ghost" onClick={() => void api.removeConnector(s.id).then(servers.reload)} aria-label="Remove">
                    <Trash2 size={13} />
                  </Button>
                </div>
                {open === s.id && (
                  <div className="mt-3 grid grid-cols-2 gap-2 border-t border-ink-700 pt-3">
                    {st.tools.map((t) => (
                      <div key={t.name} className="text-xs">
                        <span className="font-mono text-ink-100">{t.name}</span> {t.readOnly && <Badge>read-only</Badge>}
                        <p className="line-clamp-2 text-ink-400">{t.description}</p>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            )
          })}
        </div>
      )}
      <CustomModal open={!!custom} editing={custom?.editing ?? null} onClose={() => { setCustom(null); servers.reload() }} />
    </div>
  )
}

function ConnectorCard({ c, onAdd }: { c: MarketConnector; onAdd: () => void }) {
  return (
    <Card className="flex flex-col p-4">
      <div className="flex items-start gap-3">
        <Logo name={c.name} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium capitalize">{c.name}</p>
          <p className="mt-0.5 line-clamp-2 text-xs text-ink-400">{c.description}</p>
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Badge>{c.signIn ? 'Sign in' : c.install?.transport === 'http' ? 'Remote' : c.install ? 'Local' : 'Unsupported'}</Badge>
          {c.websiteUrl && (
            <button className="text-ink-400 hover:text-ink-100" onClick={() => void api.openExternal(c.websiteUrl!)} aria-label="Website">
              <ExternalLink size={13} />
            </button>
          )}
        </div>
        {c.installed ? (
          <Badge tone="mint">
            <Check size={11} /> Added
          </Badge>
        ) : (
          <Button size="sm" onClick={onAdd} disabled={!c.install}>
            <Plus size={13} /> Add
          </Button>
        )}
      </div>
    </Card>
  )
}

function ConnectorMarket({ onAdded }: { onAdded: () => void }) {
  const featured = useData(() => api.featuredConnectors(), [], (e) => e.type === 'mcp')
  const [q, setQ] = useState('')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<MarketConnector[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [adding, setAdding] = useState<MarketConnector | null>(null)
  const [cat, setCat] = useState('All')
  const cats = ['All', ...new Set((featured.data ?? []).map((c) => c.category))]
  const shown = (featured.data ?? []).filter((c) => cat === 'All' || c.category === cat)

  useEffect(() => {
    let live = true
    setLoading(true)
    setErr(null)
    api.searchConnectorRegistry(query).then(
      (r) => live && setResults(r),
      (e: Error) => live && setErr(e.message)
    ).finally(() => live && setLoading(false))
    return () => {
      live = false
    }
  }, [query])

  return (
    <div className="space-y-6">
      <section>
        <h3 className="mb-1 text-sm font-semibold">Catalogue · {featured.data?.length ?? 0} connectors</h3>
        <p className="mb-3 text-xs text-ink-400">Each one connects straight to the service's own official MCP server. "Sign in" ones open the service's login page in your browser.</p>
        <div className="mb-3 flex flex-wrap gap-1.5">
          {cats.map((c) => (
            <button key={c} onClick={() => setCat(c)} className={cx('rounded-full border px-2.5 py-1 text-xs', cat === c ? 'border-brand-500 bg-brand-500 text-white' : 'border-ink-700 text-ink-300 hover:text-ink-100')}>
              {c}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {shown.map((c) => (
            <ConnectorCard key={c.id} c={c} onAdd={() => setAdding(c)} />
          ))}
        </div>
      </section>
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold">MCP Registry</h3>
          <form
            className="relative w-96"
            onSubmit={(e) => {
              e.preventDefault()
              setQuery(q)
            }}
          >
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the official MCP Registry…" className="pl-9" />
          </form>
        </div>
        <ErrorNote>{err}</ErrorNote>
        {loading && !results ? (
          <div className="flex justify-center py-12 text-ink-400">
            <Loader2 className="animate-spin" size={20} />
          </div>
        ) : results && results.length === 0 ? (
          <Empty icon={<Search size={20} />} title="Nothing found">Try another word.</Empty>
        ) : (
          <div className={cx('grid grid-cols-2 gap-3 xl:grid-cols-3', loading && 'opacity-60')}>
            {(results ?? []).map((c) => (
              <ConnectorCard key={c.id} c={c} onAdd={() => setAdding(c)} />
            ))}
          </div>
        )}
      </section>
      <InstallModal
        item={adding}
        onClose={() => setAdding(null)}
        onDone={() => {
          setAdding(null)
          featured.reload()
          setResults((r) => r?.map((x) => (x.id === adding?.id ? { ...x, installed: true } : x)) ?? null)
          onAdded()
        }}
      />
    </div>
  )
}

export function ConnectorsPage() {
  const [tab, setTab] = useState<'mine' | 'market'>('mine')
  return (
    <div>
      <PageHeader title="Connectors" subtitle="Connect teammates to the tools and services your team uses, through MCP." />
      <div className="px-10">
        <Tabs value={tab} onChange={setTab} tabs={[{ id: 'mine', label: 'My connectors' }, { id: 'market', label: 'Connector Market' }]} />
      </div>
      <div className="px-10 py-6">{tab === 'mine' ? <MyConnectors onBrowse={() => setTab('market')} /> : <ConnectorMarket onAdded={() => setTab('mine')} />}</div>
    </div>
  )
}
