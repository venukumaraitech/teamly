import { CheckCircle2 } from 'lucide-react'
import { useState } from 'react'
import { ApprovalCard } from '../components/ApprovalCard'
import { Empty, PageHeader, Tabs } from '../components/ui'
import { api, useData } from '../lib'

export function ApprovalsPage() {
  const [tab, setTab] = useState<'pending' | 'history'>('pending')
  const list = useData(() => (tab === 'pending' ? api.listApprovals('pending') : api.listApprovals()), [tab], (e) => e.type === 'approval')
  const teammates = useData(() => api.listTeammates(), [])
  const byId = new Map((teammates.data ?? []).map((t) => [t.id, t]))
  const items = (list.data ?? []).filter((a) => (tab === 'pending' ? a.status === 'pending' : a.status !== 'pending'))
  return (
    <div className="mx-auto w-full max-w-[960px]">
      <PageHeader title="Approvals" subtitle="Teammates stop and ask here before risky actions such as posting, opening pull requests or filing issues." />
      <div className="px-10 py-6">
        <Tabs value={tab} onChange={setTab} tabs={[{ id: 'pending', label: 'Waiting' }, { id: 'history', label: 'History' }]} />
        <div className="mt-5 space-y-3">
          {items.map((a) => (
            <ApprovalCard key={a.id} approval={a} teammate={byId.get(a.teammateId)} />
          ))}
          {list.data && items.length === 0 && <Empty icon={<CheckCircle2 size={22} />} title={tab === 'pending' ? 'Nothing waiting on you' : 'No decisions yet'} />}
        </div>
      </div>
    </div>
  )
}
