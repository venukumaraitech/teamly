import { ExternalLink, File, FileCode2, FileImage, FileSpreadsheet, FileText, FolderOpen, Presentation, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { api } from '../lib'
import { cx } from './ui'

const KINDS: { test: RegExp; icon: typeof File; tint: string; label: string }[] = [
  { test: /\.pdf$/i, icon: FileText, tint: 'bg-[#FDECEC] text-[#D93025]', label: 'PDF' },
  { test: /\.(docx?|odt|rtf)$/i, icon: FileText, tint: 'bg-[#E8F0FE] text-[#1A5FD6]', label: 'Word' },
  { test: /\.(xlsx?|csv|tsv|ods)$/i, icon: FileSpreadsheet, tint: 'bg-[#E6F4EA] text-[#188038]', label: 'Sheet' },
  { test: /\.(pptx?|odp|key)$/i, icon: Presentation, tint: 'bg-[#FEF1E6] text-[#D2570F]', label: 'Slides' },
  { test: /\.(png|jpe?g|gif|webp|svg)$/i, icon: FileImage, tint: 'bg-[#F3E8FD] text-[#8430CE]', label: 'Image' },
  { test: /\.(js|ts|tsx|py|json|html?|css|sql|sh|ps1|ya?ml|xml|md)$/i, icon: FileCode2, tint: 'bg-[#EEF0F3] text-[#3C4043]', label: 'Code' }
]

export const fileKind = (name: string) => KINDS.find((k) => k.test.test(name)) ?? { icon: File, tint: 'bg-[#EEF0F3] text-[#5F6368]', label: 'File' }

export const fileSize = (n: number): string => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`)

export function FileIcon({ name, size = 36 }: { name: string; size?: number }) {
  const k = fileKind(name)
  const Icon = k.icon
  return (
    <span className={cx('flex shrink-0 items-center justify-center rounded-xl', k.tint)} style={{ width: size, height: size }}>
      <Icon size={Math.round(size * 0.5)} strokeWidth={1.8} />
    </span>
  )
}

/** A file a teammate made: opens with the system app, or shows it in its folder. */
export function FileCard({ path, meta }: { path: string; meta?: ReactNode }) {
  const name = path.split(/[\\/]/).pop() ?? path
  const k = fileKind(name)
  return (
    <div className="group flex max-w-md items-center gap-3 rounded-2xl border border-ink-700 bg-white p-2.5 pr-3 shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition hover:border-ink-600 hover:shadow-[0_4px_16px_rgba(16,24,40,0.08)]">
      <button onClick={() => void api.openPath(path)} className="flex min-w-0 flex-1 items-center gap-3 text-left" title={`Open ${name}`}>
        <FileIcon name={name} />
        <span className="min-w-0">
          <span className="block truncate text-[13px] font-medium text-ink-100">{name}</span>
          <span className="block text-[11px] text-ink-400">{meta ?? `${k.label} · click to open`}</span>
        </span>
      </button>
      <button onClick={() => void api.showInFolder(path)} className="rounded-lg p-1.5 text-ink-400 opacity-0 transition hover:bg-ink-850 hover:text-ink-100 group-hover:opacity-100" title="Show in folder">
        <FolderOpen size={15} />
      </button>
      <button onClick={() => void api.openPath(path)} className="rounded-lg p-1.5 text-ink-400 transition hover:bg-ink-850 hover:text-ink-100" title="Open">
        <ExternalLink size={15} />
      </button>
    </div>
  )
}

/** A file waiting to be sent with a message. */
export function AttachmentChip({ name, onRemove }: { name: string; onRemove?: () => void }) {
  return (
    <span className="inline-flex max-w-[220px] items-center gap-2 rounded-xl border border-ink-700 bg-white py-1 pl-1 pr-2 text-[12px] text-ink-200 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      <FileIcon name={name} size={24} />
      <span className="truncate">{name}</span>
      {onRemove && (
        <button onClick={onRemove} className="rounded p-0.5 text-ink-400 hover:text-ink-100" aria-label={`Remove ${name}`}>
          <X size={12} />
        </button>
      )}
    </span>
  )
}
