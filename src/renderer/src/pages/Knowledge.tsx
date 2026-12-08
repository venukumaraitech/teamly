import { BookOpen, FilePlus2, Search, Trash2, Type } from 'lucide-react'
import { useState } from 'react'
import type { KnowledgeHit } from '@shared/types'
import { Button, Card, Empty, ErrorNote, Field, Input, Modal, PageHeader, SectionTitle, Textarea } from '../components/ui'
import { api, timeAgo, useData } from '../lib'

export function KnowledgePage() {
  const docs = useData(() => api.listDocs(), [], (e) => e.type === 'activity' && e.entry.kind === 'knowledge')
  const connectors = useData(() => api.connectors(), [], (e) => e.type === 'connectors')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [paste, setPaste] = useState<{ title: string; text: string } | null>(null)
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<KnowledgeHit[] | null>(null)
  const ready = connectors.data?.embedder === 'ready'

  const run = async (p: Promise<unknown>): Promise<void> => {
    setBusy(true)
    setErr(null)
    try {
      await p
      docs.reload()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <PageHeader
        title="Knowledge"
        subtitle="Documents every teammate can search. Text is embedded on this computer by the bundled model; nothing is uploaded."
        actions={
          <>
            <Button onClick={() => setPaste({ title: '', text: '' })} disabled={!ready}>
              <Type size={14} /> Paste text
            </Button>
            <Button variant="primary" disabled={!ready || busy} onClick={() => void api.pickFiles().then((p) => { if (p.length) void run(api.addDocFiles(p)) })}>
              <FilePlus2 size={14} /> Add files
            </Button>
          </>
        }
      />
      <div className="mx-auto max-w-4xl space-y-8 px-8 py-6">
        {!ready && (
          <div className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-400">
            {connectors.data?.embedder === 'loading' ? 'Loading the local embedding model…' : connectors.data?.embedder === 'missing' ? 'The local embedding model is missing from this build. Run "npm run fetch-model" and restart.' : `Embedding model error: ${connectors.data?.embedderError ?? ''}`}
          </div>
        )}
        <ErrorNote>{err}</ErrorNote>
        <section>
          <SectionTitle title="Try a search" hint="This is what teammates see when they use search_knowledge." />
          <div className="flex gap-2">
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. how do we deploy to production?" onKeyDown={(e) => e.key === 'Enter' && q && void api.searchKnowledge(q).then(setHits)} />
            <Button disabled={!q || !ready} onClick={() => void api.searchKnowledge(q).then(setHits)}>
              <Search size={14} /> Search
            </Button>
          </div>
          {hits && (
            <div className="mt-3 space-y-2">
              {hits.map((h, i) => (
                <Card key={i} className="p-3">
                  <p className="mb-1 text-[11px] text-ink-400">
                    {h.title} · match {(h.score * 100).toFixed(0)}%
                  </p>
                  <p className="line-clamp-4 whitespace-pre-wrap text-xs text-ink-300">{h.text}</p>
                </Card>
              ))}
              {hits.length === 0 && <p className="text-xs text-ink-400">No matches.</p>}
            </div>
          )}
        </section>
        <section>
          <SectionTitle title={`Documents (${docs.data?.length ?? 0})`} />
          <Card className="divide-y divide-ink-700/60">
            {(docs.data ?? []).map((d) => (
              <div key={d.id} className="group flex items-center gap-3 px-4 py-3">
                <BookOpen size={15} className="text-ink-400" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">{d.title}</p>
                  <p className="truncate text-[11px] text-ink-400">
                    {d.chunks} passages · added {timeAgo(d.createdAt)}
                    {d.path ? ` · ${d.path}` : ''}
                  </p>
                </div>
                <button onClick={() => void run(api.deleteDoc(d.id))} className="hidden rounded p-1 text-ink-400 hover:text-rose-400 group-hover:block" aria-label="Remove">
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </Card>
          {docs.data?.length === 0 && <Empty icon={<BookOpen size={20} />} title="No documents yet">Add Markdown, text, CSV, JSON or code files.</Empty>}
        </section>
      </div>
      <Modal open={!!paste} onClose={() => setPaste(null)} title="Add text" wide>
        <div className="space-y-3">
          <Field label="Title">
            <Input value={paste?.title ?? ''} onChange={(e) => paste && setPaste({ ...paste, title: e.target.value })} />
          </Field>
          <Field label="Text">
            <Textarea rows={12} value={paste?.text ?? ''} onChange={(e) => paste && setPaste({ ...paste, text: e.target.value })} />
          </Field>
          <div className="flex justify-end">
            <Button
              variant="primary"
              disabled={!paste?.title || !paste.text || busy}
              onClick={() => {
                if (paste) void run(api.addDocText(paste.title, paste.text))
                setPaste(null)
              }}
            >
              Add to knowledge
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
