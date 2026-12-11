import { Hash, MessageSquare, MessagesSquare as Slack } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { ConnectorStatus, Group, Teammate } from '@shared/types'
import { STATUS_LABEL, api, useData } from '../lib'
import { Avatar, Badge, cx } from './ui'

const DOT: Record<string, string> = { idle: 'bg-mint-400', working: 'bg-brand-400 pulse-dot', waiting: 'bg-amber-400', paused: 'bg-ink-600' }

/** Table of teammates with role, status, model and working folder. */
export function MembersTable({ members, leaderId, defaultModel }: { members: Teammate[]; leaderId?: string; defaultModel: string }) {
  const folders = useData(() => Promise.all(members.map((m) => api.teammateFolder(m.id))), [members.map((m) => m.id).join()])
  return (
    <div className="overflow-hidden rounded-xl border border-ink-700">
      <table className="w-full text-[14px]">
        <thead className="bg-ink-850 text-left text-[14px] text-ink-400">
          <tr>
            <th className="px-5 py-3 font-normal">Teammate</th>
            <th className="px-5 py-3 font-normal">Role</th>
            <th className="px-5 py-3 font-normal">Status</th>
            <th className="px-5 py-3 font-normal">Model</th>
            <th className="px-5 py-3 font-normal">Workspace</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-700">
          {members.map((m, i) => (
            <tr key={m.id} className="hover:bg-ink-850/60">
              <td className="px-5 py-3.5">
                <Link to={`/teammates/${m.id}`} className="flex items-center gap-2.5 hover:underline">
                  <Avatar avatar={m.avatar} color={m.color} size={26} />
                  {m.name}
                  {m.id === leaderId && <span className="rounded-md bg-ink-800 px-2 py-0.5 text-[13px] text-ink-400">Leader</span>}
                </Link>
              </td>
              <td className="px-5 py-3.5">{m.role}</td>
              <td className="px-5 py-3.5">
                <span className="flex items-center gap-2 text-ink-400">
                  <span className={cx('h-1.5 w-1.5 rounded-full', DOT[m.status])} />
                  {m.status === 'idle' ? 'Online' : STATUS_LABEL[m.status]}
                </span>
              </td>
              <td className="max-w-[14rem] truncate px-5 py-3.5" title={m.model ?? defaultModel}>
                {(m.model ?? defaultModel).split('/').pop()}
              </td>
              <td className="max-w-[22rem] truncate px-5 py-3.5 font-mono text-[13px] text-ink-300" title={folders.data?.[i]}>
                {folders.data?.[i]?.replace(/^\/(Users|home)\/[^/]+/, '~')}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Where this teammate or group can be reached: Teamly's own chat (always on) and, optionally, Slack. */
export function ChatAppCards({ status, group }: { status: ConnectorStatus | null; group?: Group }) {
  const connected = status?.slack === 'connected'
  return (
    <div className="grid grid-cols-2 gap-4">
      <div className="flex items-center gap-4 rounded-xl border border-ink-700 bg-white p-5">
        <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-mint-400/10 text-mint-400">{group ? <Hash size={22} /> : <MessageSquare size={22} />}</span>
        <div>
          <p className="text-[14px] font-medium">Teamly chat</p>
          <p className="text-[14px] text-ink-400">
            {group ? `Always on · ${group.memberIds.length} teammates in this group` : 'Always on · chat or @mention here, no setup needed'}
          </p>
        </div>
      </div>
      <Link to="/settings" className="flex items-center gap-4 rounded-xl border border-dashed border-ink-700 bg-white p-5 hover:border-ink-600">
        <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-ink-850 text-[#4A154B]">
          <Slack size={22} />
        </span>
        <div>
          <p className="text-[14px] font-medium">
            Slack <span className="text-[13px] font-normal text-ink-400">· optional</span>
          </p>
          <p className="text-[14px] text-ink-400">
            {connected
              ? group?.slackChannel
                ? `Connected · channel ${group.slackChannel}`
                : 'Connected'
              : status?.slack === 'error'
                ? 'Connection error. Check Settings.'
                : 'Also answer in Slack. Set up in Settings.'}
          </p>
        </div>
      </Link>
    </div>
  )
}

/** Small key/value facts row. */
export function Facts({ items }: { items: { label: string; value: React.ReactNode }[] }) {
  return (
    <div className="grid grid-cols-4 overflow-hidden rounded-xl border border-ink-700">
      {items.map((it, i) => (
        <div key={it.label} className={cx('px-5 py-4', i > 0 && 'border-l border-ink-700')}>
          <p className="text-[13px] text-ink-400">{it.label}</p>
          <div className="mt-1 truncate text-[14px] font-medium">{it.value}</div>
        </div>
      ))}
    </div>
  )
}

export { Badge }
