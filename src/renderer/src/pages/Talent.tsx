import { Plus, ShieldCheck, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { avatarBg, avatarSrc } from '../avatar/face'
import { Button, PageHeader, cx } from '../components/ui'
import { api, useData } from '../lib'

export function TalentPage() {
  const nav = useNavigate()
  const templates = useData(() => api.templates(), [])
  const skills = useData(() => api.listSkills(), [])
  const [cat, setCat] = useState<string>('All')
  const [busy, setBusy] = useState<string | null>(null)
  const skillName = new Map((skills.data ?? []).map((s) => [s.id, s.name]))
  const cats = ['All', ...new Set((templates.data ?? []).map((t) => t.category))]
  const list = (templates.data ?? []).filter((t) => cat === 'All' || t.category === cat)

  const hire = async (id: string): Promise<void> => {
    const t = templates.data?.find((x) => x.templateId === id)
    if (!t) return
    setBusy(id)
    const { templateId: _a, blurb: _b, category: _c, ...input } = t
    const created = await api.createTeammate(input)
    nav(`/teammates/${created.id}`)
  }

  return (
    <div>
      <PageHeader
        title="Talent Market"
        subtitle="Ready-made roles with tools, limits and skills already set up. Hire one, then shape it to your team."
        actions={
          <Button onClick={() => nav('/teammates/new')}>
            <Plus size={15} /> Build your own
          </Button>
        }
      />
      <div className="px-10 pb-10">
        <div className="mb-6 flex gap-2">
          {cats.map((c) => (
            <button key={c} onClick={() => setCat(c)} className={cx('rounded-full border px-3.5 py-1.5 text-[14px]', cat === c ? 'border-brand-500 bg-brand-500 text-white' : 'border-ink-700 text-ink-300 hover:border-ink-600')}>
              {c}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-4">
          {list.map((t) => (
            <div key={t.templateId} className="flex flex-col overflow-hidden rounded-2xl border border-ink-700 bg-white hover:border-ink-600 hover:shadow-[0_4px_16px_rgba(0,0,0,0.06)]">
              <div className="flex h-48 justify-center overflow-hidden pt-3" style={{ background: avatarBg(t.avatar) ?? `${t.color}26` }}>
                <img src={avatarSrc(t.avatar, false) ?? ''} alt="" className="h-full w-auto" />
              </div>
              <div className="flex flex-1 flex-col p-5 pt-4">
              <div>
                <p className="text-[17px] font-semibold">{t.role}</p>
                <p className="text-[13px] text-ink-400">{t.name} · {t.category}</p>
              </div>
              <p className="mt-3 flex-1 text-[14px] text-ink-300">{t.blurb}</p>
              <div className="mt-4 flex flex-wrap gap-1.5">
                {t.skillIds.map((s) => (
                  <span key={s} className="flex items-center gap-1 rounded-full bg-ink-850 px-2.5 py-0.5 text-[12px] text-ink-300">
                    <Sparkles size={11} /> {skillName.get(s) ?? s}
                  </span>
                ))}
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-ink-700 pt-4 text-[13px] text-ink-400">
                <span className="flex items-center gap-1.5">
                  <ShieldCheck size={14} /> {t.tools.length} tools · {t.approvalTools.length} need approval
                </span>
                <Button size="sm" variant="primary" disabled={busy === t.templateId} onClick={() => void hire(t.templateId)}>
                  Hire {t.name}
                </Button>
              </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
