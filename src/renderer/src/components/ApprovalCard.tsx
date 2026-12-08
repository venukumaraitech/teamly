import { Check, ChevronDown, X } from 'lucide-react'
import { useState } from 'react'
import type { Approval, Teammate } from '@shared/types'
import { api, timeAgo } from '../lib'
import { Avatar, Badge, Button, Input } from './ui'

export function ApprovalCard({ approval, teammate }: { approval: Approval; teammate?: Teammate }) {
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const decide = async (ok: boolean): Promise<void> => {
    setBusy(true)
    try {
      await api.decideApproval(approval.id, ok, note || undefined)
    } finally {
      setBusy(false)
    }
  }
  let input = approval.toolInput
  try {
    input = JSON.stringify(JSON.parse(approval.toolInput), null, 2)
  } catch {}

  return (
    <div className="rounded-xl border border-ink-700/70 bg-ink-900 p-4">
      <div className="flex items-start gap-3">
        {teammate && <Avatar emoji={teammate.avatar} color={teammate.color} size={32} />}
        <div className="min-w-0 flex-1">
          <p className="text-sm">
            <span className="font-medium">{teammate?.name ?? 'A teammate'}</span> <span className="text-ink-400">wants to</span>
          </p>
          <p className="mt-0.5 text-sm text-ink-100">{approval.summary}</p>
          <div className="mt-1.5 flex items-center gap-2 text-[11px] text-ink-400">
            <span className="font-mono">{approval.toolName}</span>·<span>{timeAgo(approval.createdAt)}</span>
            {approval.status !== 'pending' && <Badge tone={approval.status === 'approved' ? 'mint' : 'rose'}>{approval.status}</Badge>}
          </div>
        </div>
        <button onClick={() => setOpen(!open)} className="rounded p-1 text-ink-400 hover:bg-ink-800 hover:text-ink-100" aria-label="Show details">
          <ChevronDown size={16} className={open ? 'rotate-180' : ''} />
        </button>
      </div>
      {open && (
        <div className="mt-3 space-y-2">
          <pre className="max-h-64 overflow-auto rounded-lg border border-ink-700 bg-ink-950 p-3 text-[11.5px] text-ink-300">{input}</pre>
          {approval.result && <pre className="max-h-40 overflow-auto rounded-lg border border-ink-700 bg-ink-950 p-3 text-[11.5px] text-ink-300">{approval.result}</pre>}
        </div>
      )}
      {approval.status === 'pending' && (
        <div className="mt-3 flex items-center gap-2">
          <Input className="h-8 text-xs" placeholder="Optional note for the teammate" value={note} onChange={(e) => setNote(e.target.value)} />
          <Button size="sm" variant="danger" onClick={() => void decide(false)} disabled={busy}>
            <X size={13} /> Reject
          </Button>
          <Button size="sm" variant="primary" onClick={() => void decide(true)} disabled={busy}>
            <Check size={13} /> Approve
          </Button>
        </div>
      )}
    </div>
  )
}
