import { Lock, RotateCcw, Sparkles, Users } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import type { Teammate } from '@shared/types'
import { api, renderMarkdown, timeAgo } from '../lib'
import { Button, cx } from './ui'

/** The personal avatar's setup state: a prompt to finish setup, or what it learned and who may use it. */
export function AvatarPanel({ teammate }: { teammate: Teammate }) {
  const nav = useNavigate()
  const setup = teammate.avatarSetup
  if (!setup?.done) {
    return (
      <div className="flex items-center gap-4 rounded-xl border border-mint-400/30 bg-gradient-to-r from-mint-400/10 to-transparent p-5">
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-mint-400 text-white">
          <Sparkles size={20} />
        </span>
        <div className="flex-1">
          <p className="text-[15px] font-semibold text-[#141414]">Let your avatar get to know you</p>
          <p className="text-[13px] text-[#636261]">Choose what your personal avatar should learn from so it can start getting to know you.</p>
        </div>
        <Button variant="primary" onClick={() => nav('/avatar/setup')}>
          {setup?.materials.length ? 'Continue setup' : 'Start setup'}
        </Button>
      </div>
    )
  }
  return (
    <div className="rounded-xl border border-[#ececec] p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-[14px] font-semibold text-[#141414]">What your avatar knows about you</h3>
          <p className="mt-0.5 text-[12px] text-[#8e8c8b]">
            Learned {timeAgo(setup.learnedAt)} from {setup.materials.join(', ')}
          </p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" onClick={() => nav('/avatar/setup')}>
            <Sparkles size={12} /> Teach it more
          </Button>
          <Button size="sm" variant="ghost" onClick={() => void api.avatarReset()}>
            <RotateCcw size={12} /> Start over
          </Button>
        </div>
      </div>
      <div className="mt-3 inline-flex rounded-lg border border-[#e6e6e6] p-0.5">
        {(
          [
            { id: 'private', icon: <Lock size={12} />, label: 'Only my avatar' },
            { id: 'team', icon: <Users size={12} />, label: 'Shared with my teammates' }
          ] as const
        ).map((o) => (
          <button
            key={o.id}
            onClick={() => void api.avatarVisibility(o.id)}
            className={cx('flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[12px]', setup.visibility === o.id ? 'bg-brand-500 text-white' : 'text-[#636261] hover:text-[#141414]')}
          >
            {o.icon} {o.label}
          </button>
        ))}
      </div>
      <div className="prose-chat mt-4 max-h-96 overflow-y-auto rounded-lg bg-[#fafafa] p-4 text-[13px]" dangerouslySetInnerHTML={{ __html: renderMarkdown(setup.profile) }} />
    </div>
  )
}
