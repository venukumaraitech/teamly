import { avatarSrc, isBuddy, isFace } from '../avatar/face'
import { X } from 'lucide-react'
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from 'react'
import { createContext, useContext, useEffect } from 'react'

const cx = (...c: (string | false | null | undefined)[]): string => c.filter(Boolean).join(' ')

type Variant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger'
export function Button({
  variant = 'secondary',
  size = 'md',
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' }) {
  return (
    <button
      {...props}
      className={cx(
        'inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] font-medium transition-[background-color,box-shadow,transform,color] duration-200 ease-out active:scale-[0.97] disabled:opacity-50 disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-brand-400',
        size === 'sm' ? 'h-7 px-2.5 text-xs' : 'h-8 px-3 text-[13px]',
        variant === 'primary' &&
          'bg-[linear-gradient(180deg,#2bc067_0%,#16a34a_55%,#12893e_100%)] text-white shadow-[0_1px_2px_rgba(15,111,51,0.35),inset_0_1px_0_rgba(255,255,255,0.25)] hover:shadow-[0_8px_20px_-6px_rgba(22,163,74,0.6),inset_0_1px_0_rgba(255,255,255,0.28)]',
        variant === 'accent' &&
          'bg-[linear-gradient(180deg,#2bc067_0%,#16a34a_55%,#12893e_100%)] text-white shadow-[0_1px_2px_rgba(15,111,51,0.35),inset_0_1px_0_rgba(255,255,255,0.25)] hover:shadow-[0_8px_20px_-6px_rgba(22,163,74,0.6),inset_0_1px_0_rgba(255,255,255,0.28)]',
        variant === 'secondary' && 'bg-white text-ink-100 hover:bg-ink-850 border border-ink-700 shadow-[0_1px_2px_rgba(16,24,40,0.05)] hover:border-ink-600',
        variant === 'ghost' && 'text-ink-300 hover:text-ink-100 hover:bg-ink-800',
        variant === 'danger' && 'bg-white text-rose-400 hover:bg-rose-400/5 border border-rose-400/30',
        className
      )}
    />
  )
}

export function Card({ className, children, ...rest }: { className?: string; children: ReactNode } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} className={cx('rounded-2xl border border-ink-700 bg-white shadow-[var(--shadow-card)]', className)}>
      {children}
    </div>
  )
}

export function SectionTitle({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-4">
      <div>
        <h2 className="text-[15px] font-semibold text-ink-100">{title}</h2>
        {hint && <p className="mt-0.5 text-xs text-ink-400">{hint}</p>}
      </div>
      {action}
    </div>
  )
}

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={cx(
        'h-9 w-full rounded-lg border border-ink-700 bg-ink-950 px-3 text-sm text-ink-100 placeholder:text-ink-400 focus:border-brand-500 focus:outline-none',
        props.className
      )}
    />
  )
}

export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={cx(
        'w-full rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 text-sm text-ink-100 placeholder:text-ink-400 focus:border-brand-500 focus:outline-none',
        props.className
      )}
    />
  )
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-ink-300">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-ink-400">{hint}</span>}
    </label>
  )
}

const TONES = {
  neutral: 'bg-ink-800 text-ink-300 border-ink-700',
  brand: 'bg-brand-50 text-brand-300 border-brand-500/20',
  amber: 'bg-amber-400/8 text-amber-400 border-amber-400/25',
  mint: 'bg-mint-400/8 text-mint-400 border-mint-400/25',
  rose: 'bg-rose-400/8 text-rose-400 border-rose-400/25',
  sky: 'bg-sky-50 text-sky-700 border-sky-200'
}
export function Badge({ tone = 'neutral', children, dot }: { tone?: keyof typeof TONES; children: ReactNode; dot?: boolean }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium', TONES[tone])}>
      {dot && <span className={cx('h-1.5 w-1.5 rounded-full bg-current', tone === 'brand' && 'pulse-dot')} />}
      {children}
    </span>
  )
}

export function Avatar({ avatar, color, size = 36, full }: { avatar: string; color: string; size?: number; full?: boolean }) {
  const src = avatarSrc(avatar, !full)
  return (
    <span
      className={cx('inline-flex shrink-0 items-center justify-center overflow-hidden', full && (isBuddy(avatar) || isFace(avatar)) ? 'rounded-3xl' : 'rounded-full')}
      style={{ width: size, height: full && isBuddy(avatar) ? size * 1.22 : size, background: `${color}26`, boxShadow: `inset 0 0 0 1px ${color}40`, fontSize: size * 0.5 }}
    >
      {src ? <img src={src} alt="" draggable={false} className="h-full w-full object-cover" /> : avatar}
    </span>
  )
}

export function Empty({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-ink-700 px-6 py-10 text-center">
      {icon && <div className="mb-3 text-ink-400">{icon}</div>}
      <p className="text-sm font-medium text-ink-100">{title}</p>
      {children && <div className="mt-1 max-w-md text-xs text-ink-400">{children}</div>}
    </div>
  )
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cx('relative h-5 w-9 shrink-0 rounded-full transition-colors', checked ? 'bg-brand-500' : 'bg-ink-600')}
    >
      <span className={cx('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all', checked ? 'left-[18px]' : 'left-0.5')} />
    </button>
  )
}

export function Tabs<T extends string>({ value, onChange, tabs }: { value: T; onChange: (v: T) => void; tabs: { id: T; label: string; count?: number }[] }) {
  return (
    <div className="flex gap-5 border-b border-ink-700">
      {tabs.map((t) => (
        <button
          key={t.id}
          onClick={() => onChange(t.id)}
          className={cx(
            '-mb-px border-b-2 px-0.5 pb-2.5 pt-1 text-[14px] transition-colors',
            value === t.id ? 'border-ink-100 font-medium text-ink-100' : 'border-transparent text-ink-400 hover:text-ink-100'
          )}
        >
          {t.label}
          {t.count ? <span className="ml-1.5 rounded-full bg-amber-400/10 px-1.5 text-[11px] text-amber-400">{t.count}</span> : null}
        </button>
      ))}
    </div>
  )
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-6" onMouseDown={onClose}>
      <div
        className={cx('max-h-full w-full overflow-y-auto rounded-2xl border border-ink-700 bg-white shadow-2xl', wide ? 'max-w-4xl' : 'max-w-lg')}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-ink-700 px-5 py-3.5">
          <h3 className="text-sm font-semibold">{title}</h3>
          <button onClick={onClose} className="text-ink-400 hover:text-ink-100" aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  )
}

export function ErrorNote({ children }: { children: ReactNode }) {
  if (!children) return null
  return <div className="rounded-lg border border-rose-400/30 bg-rose-400/5 px-3 py-2 text-xs text-rose-400">{children}</div>
}

/** Pages shown inside a hub (Capabilities & Resources) hide their own header. */
const Embedded = createContext(false)
export function EmbeddedPage({ children }: { children: ReactNode }) {
  return <Embedded.Provider value={true}>{children}</Embedded.Provider>
}

export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  const embedded = useContext(Embedded)
  if (embedded) return null
  return (
    <div className="drag flex items-start justify-between gap-4 px-10 pb-5 pt-9">
      <div className="no-drag">
        <h1 className="text-[24px] font-semibold tracking-tight text-[#141414]">{title}</h1>
        {subtitle && <p className="mt-1 text-[13px] text-[#636261]">{subtitle}</p>}
      </div>
      {actions && <div className="no-drag flex items-center gap-2">{actions}</div>}
    </div>
  )
}

export { cx }
