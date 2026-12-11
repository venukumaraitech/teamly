/**
 * The three shapes of the Teamly logo, used across the app as one visual language:
 *   coral circle = you (needs you, your request),
 *   green pill = a teammate at work,
 *   lavender square = a finished file, something delivered.
 */
export type ShapeKind = 'you' | 'mate' | 'file'

export function Glyph({ s, size = 10, className = '' }: { s: ShapeKind; size?: number; className?: string }) {
  return <i aria-hidden className={`glyph glyph-${s} ${className}`} style={{ fontSize: size }} />
}

/**
 * Shown while a teammate works: you handed it off (circle), the teammate thinks (pill bobs), it uses a tool
 * and something is being made (square spins in).
 */
export function WorkingShapes({ phase }: { phase: 'waiting' | 'thinking' | 'tool' }) {
  return (
    <span className={`working-shapes ws-${phase}`} aria-hidden>
      <i className="ws-you" />
      <i className="ws-mate" />
      <i className="ws-file" />
    </span>
  )
}

/** A small scene of the three shapes for empty states, with a line of text under it. */
export function ShapesEmpty({ focus, title, text }: { focus: ShapeKind; title: string; text?: string }) {
  return (
    <div className="flex flex-col items-center py-8 text-center">
      <span className={`shapes-scene focus-${focus}`} aria-hidden>
        <i className="sc-you" />
        <i className="sc-mate" />
        <i className="sc-file" />
      </span>
      <p className="mt-3 text-[13px] font-medium text-[#141414]">{title}</p>
      {text && <p className="mt-0.5 max-w-[220px] text-[12px] text-[#8e8c8b]">{text}</p>}
    </div>
  )
}
