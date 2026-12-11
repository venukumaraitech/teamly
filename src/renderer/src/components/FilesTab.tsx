import { FolderOpen, Search, Trash2, Upload } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { Teammate } from '@shared/types'
import { api, timeAgo, useData } from '../lib'
import { FileIcon, fileKind, fileSize } from './FileCard'
import { Button, cx } from './ui'

const FILTERS = ['All', 'PDF', 'Word', 'Sheet', 'Slides', 'Image', 'Code', 'File'] as const

/** A teammate's work folder, like a small cloud drive: everything they made and everything you gave them. */
export function FilesTab({ teammate }: { teammate: Teammate }) {
  const files = useData(() => api.listWorkFiles(teammate.id), [teammate.id], (e) => e.type === 'message' && e.message.role === 'tool')
  const folder = useData(() => api.teammateFolder(teammate.id), [teammate.id])
  const [q, setQ] = useState('')
  const [kind, setKind] = useState<(typeof FILTERS)[number]>('All')
  const [dragging, setDragging] = useState(false)

  const upload = async (paths: string[]): Promise<void> => {
    if (!paths.length) return
    await api.attachFiles(teammate.id, paths)
    files.reload()
  }
  const list = useMemo(
    () => (files.data ?? []).filter((f) => (kind === 'All' || fileKind(f.path).label === kind) && f.path.toLowerCase().includes(q.trim().toLowerCase())),
    [files.data, q, kind]
  )
  const total = (files.data ?? []).reduce((n, f) => n + f.size, 0)

  return (
    <div
      className="relative mx-auto max-w-6xl px-8 py-6"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          setDragging(true)
        }
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setDragging(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        void upload([...e.dataTransfer.files].map((f) => api.pathForFile(f)).filter(Boolean))
      }}
    >
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div>
          <h2 className="text-[15px] font-semibold text-ink-100">Files</h2>
          <p className="text-[12px] text-ink-400">
            {(files.data ?? []).length} files · {fileSize(total)} · everything {teammate.name} made, and everything you give them
          </p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <label className="flex h-8 items-center gap-2 rounded-lg border border-ink-700 bg-white px-2.5 text-[13px] text-ink-400 focus-within:border-brand-500">
            <Search size={14} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search files" className="w-40 bg-transparent text-ink-100 placeholder:text-ink-400 focus:outline-none" />
          </label>
          <Button variant="secondary" onClick={() => folder.data && void api.openPath(folder.data)}>
            <FolderOpen size={14} /> Open folder
          </Button>
          <Button variant="primary" onClick={async () => void upload(await api.pickFiles())}>
            <Upload size={14} /> Upload
          </Button>
        </div>
      </div>
      <div className="mb-4 flex flex-wrap gap-1.5">
        {FILTERS.map((f) => (
          <button
            key={f}
            onClick={() => setKind(f)}
            className={cx('rounded-full px-3 py-1 text-[12px] transition', kind === f ? 'bg-brand-500 text-white' : 'bg-ink-850 text-ink-300 hover:text-ink-100')}
          >
            {f === 'File' ? 'Other' : f}
          </button>
        ))}
      </div>
      {list.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-ink-700 py-16 text-center">
          <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-ink-850 text-ink-400">
            <Upload size={20} />
          </span>
          <p className="text-sm font-medium text-ink-100">{files.data?.length ? 'No files match' : 'No files yet'}</p>
          <p className="mt-1 max-w-sm text-[13px] text-ink-400">
            Drop files here, or ask {teammate.name} for a deck, document, spreadsheet or PDF. They can also convert files, for example a PDF into Word.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
          {list.map((f) => {
            const name = f.path.split('/').pop() ?? f.path
            const dir = f.path.includes('/') ? f.path.slice(0, f.path.lastIndexOf('/')) : ''
            return (
              <div
                key={f.path}
                onDoubleClick={() => void api.openPath(f.absPath)}
                className="group relative flex flex-col gap-3 rounded-2xl border border-ink-700 bg-white p-3.5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition hover:-translate-y-0.5 hover:border-ink-600 hover:shadow-[0_8px_24px_rgba(16,24,40,0.08)]"
              >
                <div className="flex items-start justify-between">
                  <FileIcon name={name} size={40} />
                  <div className="flex gap-0.5 opacity-0 transition group-hover:opacity-100">
                    <button onClick={() => void api.showInFolder(f.absPath)} className="rounded-lg p-1.5 text-ink-400 hover:bg-ink-850 hover:text-ink-100" title="Show in folder">
                      <FolderOpen size={14} />
                    </button>
                    <button
                      onClick={async () => {
                        if (!confirm(`Delete ${name}? This can't be undone.`)) return
                        await api.deleteWorkFile(teammate.id, f.path)
                        files.reload()
                      }}
                      className="rounded-lg p-1.5 text-ink-400 hover:bg-rose-50 hover:text-rose-500"
                      title="Delete"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
                <button onClick={() => void api.openPath(f.absPath)} className="min-w-0 text-left">
                  <p className="truncate text-[13px] font-medium text-ink-100" title={f.path}>
                    {name}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-ink-400">
                    {fileSize(f.size)} · {timeAgo(f.modifiedAt)}
                    {dir && ` · ${dir}`}
                  </p>
                </button>
              </div>
            )
          })}
        </div>
      )}
      {dragging && (
        <div className="pointer-events-none absolute inset-4 flex items-center justify-center rounded-3xl border-2 border-dashed border-brand-500 bg-white/90 text-sm font-medium text-brand-600">
          <Upload size={18} className="mr-2" /> Drop to give these files to {teammate.name}
        </div>
      )}
    </div>
  )
}
