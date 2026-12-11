import { AtSign, Hash, MessagesSquare, Plus } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Group } from '@shared/types'
import { Avatar, Badge, Button, cx } from '../components/ui'
import { api, useData } from '../lib'

type Filter = 'all' | 'teamly' | 'slack'

/** Where teammates can be @mentioned: Teamly's own group chats (always on) and Slack channels (optional). */
export function AtTeammatePage() {
  const nav = useNavigate()
  const groups = useData(() => api.listGroups(), [], (e) => e.type === 'group' || e.type === 'teammate')
  const teammates = useData(() => api.listTeammates(), [], (e) => e.type === 'teammate')
  const status = useData(() => api.connectors(), [], (e) => e.type === 'connectors')
  const [filter, setFilter] = useState<Filter>('all')
  const byId = new Map((teammates.data ?? []).map((t) => [t.id, t]))
  const slackOn = status.data?.slack === 'connected'

  type Row = { key: string; group: Group; kind: 'teamly' | 'slack' }
  const rows: Row[] = (groups.data ?? []).flatMap((g): Row[] => [
    { key: `t:${g.id}`, group: g, kind: 'teamly' },
    ...(g.slackChannel ? [{ key: `s:${g.id}`, group: g, kind: 'slack' as const }] : [])
  ])
  const shown = rows.filter((r) => filter === 'all' || r.kind === filter)

  return (
    <div className="min-h-full bg-white px-10 pb-12 pt-9">
      <div className="flex items-start justify-between gap-6">
        <div>
          <h1 className="flex items-center gap-1 text-[24px] font-semibold tracking-tight text-[#141414]">
            <AtSign size={22} className="text-brand-500" />
            Teammate
          </h1>
          <p className="mt-1 text-[13px] text-[#636261]">Bring teammates into group chats or DMs. Keep team work moving in chat.</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => nav('/settings')}>Bots &amp; accounts</Button>
          <Button variant="primary" onClick={() => nav('/groups/new')}>
            <Plus size={15} /> Connect chat
          </Button>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-4">
        <div className="flex items-center gap-4 rounded-lg border border-[#ececec] p-5">
          <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-mint-400/10 text-mint-400">
            <MessagesSquare size={20} />
          </span>
          <div className="flex-1">
            <p className="text-[14px] font-medium text-[#141414]">Teamly chat</p>
            <p className="text-[12px] text-[#8e8c8b]">Built in and always on. Create a group, then @mention any teammate in it.</p>
          </div>
          <Badge tone="mint">Ready</Badge>
        </div>
        <button onClick={() => nav('/settings')} className="flex items-center gap-4 rounded-lg border border-dashed border-[#e0e0e0] p-5 text-left hover:border-[#cfcfcf]">
          <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#f4f4f4] text-[#4A154B]">
            <Hash size={20} />
          </span>
          <div className="flex-1">
            <p className="text-[14px] font-medium text-[#141414]">
              Slack <span className="font-normal text-[#8e8c8b]">· optional</span>
            </p>
            <p className="text-[12px] text-[#8e8c8b]">{slackOn ? 'Connected. Bind a channel to a group to answer there too.' : 'Also answer in Slack. Add the bot in Settings.'}</p>
          </div>
          <Badge tone={slackOn ? 'mint' : 'neutral'}>{slackOn ? 'Connected' : 'Off'}</Badge>
        </button>
      </div>

      <div className="mt-8 flex items-center justify-between">
        <h2 className="text-[15px] font-semibold text-[#141414]">Connected chats</h2>
        <div className="flex items-center gap-2 text-[12px] text-[#8e8c8b]">
          Conversation type
          {(['all', 'teamly', 'slack'] as const).map((f) => (
            <button key={f} onClick={() => setFilter(f)} className={cx('rounded-full border px-2.5 py-1', filter === f ? 'border-brand-500 bg-brand-500 text-white' : 'border-[#e6e6e6] text-[#636261]')}>
              {f === 'all' ? 'All' : f === 'teamly' ? 'Teamly' : 'Slack'}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-3 overflow-hidden rounded-lg border border-[#ececec]">
        <table className="w-full text-left text-[13px]">
          <thead className="bg-[#fafafa] text-[12px] text-[#8e8c8b]">
            <tr>
              <th className="px-4 py-2.5 font-normal">Conversation name</th>
              <th className="px-4 py-2.5 font-normal">Chat connection</th>
              <th className="px-4 py-2.5 font-normal">Responding teammates</th>
              <th className="px-4 py-2.5 font-normal">Status</th>
              <th className="px-4 py-2.5 font-normal">Actions</th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-12 text-center">
                  <p className="text-[13px] text-[#141414]">No chats connected yet</p>
                  <p className="mt-1 text-[12px] text-[#8e8c8b]">Select “Connect chat” to create a group, choose its teammates, and start @mentioning them.</p>
                </td>
              </tr>
            ) : (
              shown.map(({ key, group: g, kind }) => (
                <tr key={key} className="border-t border-[#f0f0f0]">
                  <td className="px-4 py-3 font-medium text-[#141414]">{g.name}</td>
                  <td className="px-4 py-3 text-[#636261]">{kind === 'teamly' ? 'Teamly chat' : `Slack · ${g.slackChannel}`}</td>
                  <td className="px-4 py-3">
                    <span className="flex -space-x-2">
                      {g.memberIds.slice(0, 5).map((id) => {
                        const m = byId.get(id)
                        return m ? (
                          <span key={id} title={m.name} className="rounded-full ring-2 ring-white">
                            <Avatar avatar={m.avatar} color={m.color} size={24} />
                          </span>
                        ) : null
                      })}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={kind === 'slack' && !slackOn ? 'amber' : 'mint'}>{kind === 'slack' && !slackOn ? 'Slack off' : 'Active'}</Badge>
                  </td>
                  <td className="px-4 py-3">
                    <button onClick={() => nav(`/groups/${g.id}`)} className="text-[13px] text-brand-500 hover:underline">
                      Open
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
