/**
 * Teamly Buddy: Teamly's own full-body cartoon character, drawn here as SVG parts.
 * Stored as `buddy:<seed>` (everything picked from the seed) or `buddy:seed=..&hat=cap&...` (built in the avatar maker).
 */
export type BuddyConfig = {
  seed: string
  body?: string
  eyes?: string
  mouth?: string
  cheeks?: string
  extra?: string
  hat?: string
  hatColor?: string
  outfit?: string
  outfitColor?: string
  item?: string
}

export const BUDDY_KEYS: (keyof BuddyConfig)[] = ['seed', 'body', 'eyes', 'mouth', 'cheeks', 'extra', 'hat', 'hatColor', 'outfit', 'outfitColor', 'item']

export const BUDDY_OPTIONS = {
  body: ['ffffff', 'fff4e0', 'e7defc', 'd5f5e6', 'd6ecff', 'ffe0d1', 'ffd9ec', 'fff3b0', 'c99a74', '6b6e80'],
  eyes: ['dots', 'big', 'happy', 'wink', 'sleepy', 'stars', 'hearts'],
  mouth: ['smile', 'grin', 'tongue', 'cat', 'flat', 'oh'],
  cheeks: ['blush', 'freckles', 'none'],
  extra: ['none', 'glasses', 'sunglasses', 'mustache', 'bandage'],
  hat: ['none', 'sprout', 'cap', 'beanie', 'headphones', 'crown', 'party', 'bow'],
  hatColor: ['6d4cff', 'ff5c5c', '2f9e6e', '3e9bff', 'f5b544', '262e33', 'ffffff', 'ff8fc7', '8a5a44', '9aa0ad'],
  outfit: ['none', 'tee', 'hoodie', 'labcoat', 'suit', 'overalls'],
  outfitColor: ['6d4cff', 'ff5c5c', '2f9e6e', '3e9bff', 'f5b544', '262e33', 'ffffff', 'ff8fc7', '8a5a44', '9aa0ad'],
  item: ['none', 'laptop', 'mug', 'book', 'wrench']
}

const OL = '#1d1d26'
const SW = 5

function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

/** Fills every part the config leaves open, picking from the seed (friendly picks only). */
export function resolveBuddy(c: BuddyConfig): Required<BuddyConfig> {
  let h = hash(c.seed || 'teamly')
  const pick = (list: string[]): string => {
    h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0
    return list[h % list.length]
  }
  return {
    seed: c.seed,
    body: c.body ?? pick(['ffffff', 'e7defc', 'd5f5e6', 'd6ecff', 'ffe0d1', 'ffd9ec', 'fff3b0']),
    eyes: c.eyes ?? pick(['dots', 'big', 'happy', 'dots']),
    mouth: c.mouth ?? pick(['smile', 'grin', 'cat', 'smile']),
    cheeks: c.cheeks ?? pick(['blush', 'blush', 'freckles', 'none']),
    extra: c.extra ?? pick(['none', 'none', 'none', 'glasses', 'sunglasses']),
    hat: c.hat ?? pick(['none', 'sprout', 'cap', 'beanie', 'headphones', 'bow']),
    hatColor: c.hatColor ?? pick(BUDDY_OPTIONS.hatColor),
    outfit: c.outfit ?? pick(['tee', 'hoodie', 'labcoat', 'suit', 'overalls', 'tee']),
    outfitColor: c.outfitColor ?? pick(['6d4cff', 'ff5c5c', '2f9e6e', '3e9bff', 'f5b544', '262e33', 'ff8fc7']),
    item: c.item ?? pick(['none', 'none', 'laptop', 'mug', 'book'])
  }
}

/** Darkens a hex color (no #) by a factor, for shading. */
function shade(hex: string, f: number): string {
  const n = parseInt(hex, 16)
  const ch = (v: number): string => Math.max(0, Math.min(255, Math.round(v * f))).toString(16).padStart(2, '0')
  return `#${ch((n >> 16) & 255)}${ch((n >> 8) & 255)}${ch(n & 255)}`
}

const line = (d: string, w = SW, color = OL): string => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`
const shape = (tag: string, attrs: string, fill: string, w = SW): string => `<${tag} ${attrs} fill="${fill}" stroke="${OL}" stroke-width="${w}" stroke-linejoin="round"/>`

function star(cx: number, cy: number, r: number): string {
  const pts: string[] = []
  for (let i = 0; i < 10; i++) {
    const a = (Math.PI / 5) * i - Math.PI / 2
    const rr = i % 2 === 0 ? r : r * 0.45
    pts.push(`${(cx + rr * Math.cos(a)).toFixed(1)},${(cy + rr * Math.sin(a)).toFixed(1)}`)
  }
  return `<polygon points="${pts.join(' ')}" fill="${OL}"/>`
}

const heart = (cx: number, cy: number): string =>
  `<path d="M${cx} ${cy + 7} C${cx - 13} ${cy - 2} ${cx - 7} ${cy - 12} ${cx} ${cy - 5} C${cx + 7} ${cy - 12} ${cx + 13} ${cy - 2} ${cx} ${cy + 7} Z" fill="#ff4d6d"/>`

function eyes(kind: string): string {
  const L = 78
  const R = 122
  const Y = 74
  const dot = (x: number, r: number): string => `<circle cx="${x}" cy="${Y}" r="${r}" fill="${OL}"/><circle cx="${x - r * 0.35}" cy="${Y - r * 0.35}" r="${r * 0.32}" fill="#fff"/>`
  const arc = (x: number): string => line(`M${x - 9} ${Y + 3} Q${x} ${Y - 8} ${x + 9} ${Y + 3}`)
  switch (kind) {
    case 'big':
      return dot(L, 10) + dot(R, 10)
    case 'happy':
      return arc(L) + arc(R)
    case 'wink':
      return dot(L, 7) + arc(R)
    case 'sleepy':
      return line(`M${L - 9} ${Y} Q${L} ${Y + 7} ${L + 9} ${Y}`) + line(`M${R - 9} ${Y} Q${R} ${Y + 7} ${R + 9} ${Y}`)
    case 'stars':
      return star(L, Y, 10) + star(R, Y, 10)
    case 'hearts':
      return heart(L, Y) + heart(R, Y)
    default:
      return dot(L, 7) + dot(R, 7)
  }
}

function mouth(kind: string): string {
  switch (kind) {
    case 'grin':
      return `<path d="M86 92 Q100 114 114 92 Z" fill="${OL}" stroke="${OL}" stroke-width="3" stroke-linejoin="round"/><path d="M93 103 Q100 98 107 103 Q100 110 93 103 Z" fill="#ff7a90"/>`
    case 'tongue':
      return `<path d="M95 99 Q95 110 100 110 Q105 110 105 99 Z" fill="#ff7a90" stroke="${OL}" stroke-width="3"/>` + line('M86 94 Q100 106 114 94')
    case 'cat':
      return line('M86 94 Q93 103 100 95 Q107 103 114 94')
    case 'flat':
      return line('M90 98 L110 98')
    case 'oh':
      return `<ellipse cx="100" cy="99" rx="6" ry="7.5" fill="${OL}"/>`
    default:
      return line('M86 94 Q100 108 114 94')
  }
}

function cheeks(kind: string): string {
  if (kind === 'blush') return `<ellipse cx="60" cy="92" rx="10" ry="6" fill="#ff8fa3" opacity=".55"/><ellipse cx="140" cy="92" rx="10" ry="6" fill="#ff8fa3" opacity=".55"/>`
  if (kind === 'freckles') {
    const f = (x: number, y: number): string => `<circle cx="${x}" cy="${y}" r="2" fill="#b0705a"/>`
    return f(56, 90) + f(63, 94) + f(58, 97) + f(144, 90) + f(137, 94) + f(142, 97)
  }
  return ''
}

function extra(kind: string): string {
  switch (kind) {
    case 'glasses':
      return `<circle cx="78" cy="74" r="15" fill="none" stroke="${OL}" stroke-width="4"/><circle cx="122" cy="74" r="15" fill="none" stroke="${OL}" stroke-width="4"/>` + line('M93 72 Q100 67 107 72', 4)
    case 'sunglasses':
      return `<rect x="60" y="62" width="34" height="22" rx="9" fill="${OL}"/><rect x="106" y="62" width="34" height="22" rx="9" fill="${OL}"/>` + line('M94 70 L106 70', 4) + `<path d="M66 67 L74 67" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".7"/><path d="M112 67 L120 67" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".7"/>`
    case 'mustache':
      return `<path d="M100 88 C92 82 80 84 76 92 C84 90 92 94 100 91 C108 94 116 90 124 92 C120 84 108 82 100 88 Z" fill="${OL}"/>`
    case 'bandage':
      return `<g transform="rotate(-20 140 90)"><rect x="126" y="84" width="28" height="11" rx="5" fill="#f3c9a2" stroke="${OL}" stroke-width="2.5"/><circle cx="137" cy="89.5" r="1.3" fill="${OL}"/><circle cx="143" cy="89.5" r="1.3" fill="${OL}"/></g>`
    default:
      return ''
  }
}

function hat(kind: string, color: string): string {
  const c = `#${color}`
  const dark = shade(color, 0.8)
  switch (kind) {
    case 'sprout':
      return line('M100 26 Q98 12 102 2', 4, '#2f7d4f') + shape('path', 'd="M101 8 C108 -6 126 -6 130 2 C120 10 108 12 101 8 Z"', '#5cc488', 3.5) + shape('path', 'd="M99 12 C92 0 76 0 72 8 C82 14 92 16 99 12 Z"', '#7dd6a0', 3.5)
    case 'cap':
      return shape('path', 'd="M46 50 Q48 10 100 8 Q152 10 154 50 Z"', c) + shape('path', 'd="M120 46 Q160 40 182 52 Q160 60 122 56 Z"', dark) + `<circle cx="100" cy="9" r="5" fill="${dark}" stroke="${OL}" stroke-width="3"/>`
    case 'beanie':
      return shape('path', 'd="M42 54 Q42 6 100 6 Q158 6 158 54 Z"', c) + shape('rect', 'x="38" y="42" width="124" height="18" rx="9"', dark) + shape('circle', 'cx="100" cy="2" r="10"', '#ffffff', 4)
    case 'headphones':
      return line('M38 72 Q36 4 100 4 Q164 4 162 72', 9) + line('M38 72 Q36 4 100 4 Q164 4 162 72', 4, c) + shape('rect', 'x="22" y="56" width="22" height="38" rx="9"', c) + shape('rect', 'x="156" y="56" width="22" height="38" rx="9"', c)
    case 'crown':
      return shape('path', 'd="M64 32 L66 2 L84 18 L100 -4 L116 18 L134 2 L136 32 Z"', '#f5c542', 4) + `<circle cx="100" cy="20" r="4" fill="#ff5c5c"/><circle cx="80" cy="25" r="3" fill="#3e9bff"/><circle cx="120" cy="25" r="3" fill="#3e9bff"/>`
    case 'party':
      return shape('path', 'd="M80 30 L100 -12 L120 30 Z"', c, 4) + `<path d="M88 14 L112 14 M84 22 L116 22" stroke="#fff" stroke-width="3" opacity=".8"/>` + shape('circle', 'cx="100" cy="-12" r="6"', '#f5c542', 3)
    case 'bow':
      return `<g transform="rotate(18 140 30)">${shape('path', 'd="M140 30 L118 16 L118 44 Z"', c, 4)}${shape('path', 'd="M140 30 L162 16 L162 44 Z"', c, 4)}${shape('circle', 'cx="140" cy="30" r="7"', dark, 4)}</g>`
    default:
      return ''
  }
}

/** Torso-shaped clothes, clipped to the torso. Returns [behind-head layer, torso layer]. */
function outfit(kind: string, color: string, body: string): [string, string] {
  const c = `#${color}`
  const dark = shade(color, 0.78)
  const clip = (inner: string): string => `<g clip-path="url(#torso)">${inner}</g>`
  switch (kind) {
    case 'tee':
      return ['', clip(`<rect x="60" y="110" width="80" height="62" fill="${c}"/><ellipse cx="100" cy="116" rx="15" ry="10" fill="${body}" stroke="${OL}" stroke-width="3"/>`) ]
    case 'hoodie':
      return [
        shape('path', 'd="M58 112 Q100 140 142 112 L142 124 Q100 150 58 124 Z"', dark, 4),
        clip(`<rect x="60" y="110" width="80" height="90" fill="${c}"/><rect x="78" y="156" width="44" height="22" rx="8" fill="${dark}" stroke="${OL}" stroke-width="3"/>`) + line('M92 124 L90 142', 3) + line('M108 124 L110 142', 3)
      ]
    case 'labcoat':
      return ['', clip(`<rect x="60" y="110" width="80" height="90" fill="#ffffff"/><path d="M88 112 L100 136 L112 112 Z" fill="${c}"/>`) + line('M86 114 L100 140 L114 114', 3) + line('M100 140 L100 192', 3) + `<rect x="110" y="150" width="14" height="10" rx="2" fill="none" stroke="${OL}" stroke-width="2.5"/>`]
    case 'suit':
      return ['', clip(`<rect x="60" y="110" width="80" height="90" fill="${c}"/><path d="M86 112 L100 144 L114 112 Z" fill="#ffffff"/>`) + `<path d="M100 120 L95 126 L100 146 L105 126 Z" fill="#e5484d" stroke="${OL}" stroke-width="2.5" stroke-linejoin="round"/>` + line('M86 112 L100 144 L114 112', 3)]
    case 'overalls':
      return ['', clip(`<rect x="60" y="168" width="80" height="40" fill="${c}"/><rect x="80" y="140" width="40" height="40" rx="6" fill="${c}" stroke="${OL}" stroke-width="3"/>`) + line('M84 142 L76 118', 4, OL) + line('M116 142 L124 118', 4, OL) + `<circle cx="86" cy="148" r="3" fill="#f5c542"/><circle cx="114" cy="148" r="3" fill="#f5c542"/>`]
    default:
      return ['', '']
  }
}

function item(kind: string): string {
  switch (kind) {
    case 'laptop':
      return shape('rect', 'x="62" y="148" width="76" height="46" rx="6"', '#c9ccd6') + `<circle cx="100" cy="171" r="5" fill="#ffffff"/>`
    case 'mug':
      return shape('path', 'd="M162 172 q8 0 8 8 q0 8 -8 8"', 'none', 4) + shape('rect', 'x="142" y="164" width="22" height="26" rx="4"', '#ffffff', 4) + line('M148 156 q-3 -5 0 -10', 2.5, '#9aa0ad') + line('M156 156 q-3 -5 0 -10', 2.5, '#9aa0ad')
    case 'book':
      return shape('rect', 'x="140" y="150" width="30" height="38" rx="3"', '#3e9bff', 4) + line('M146 152 L146 186', 3) + line('M152 162 L164 162', 2.5, '#ffffff')
    case 'wrench':
      return `<g transform="rotate(-35 156 168)">${shape('rect', 'x="151" y="160" width="11" height="40" rx="5"', '#9aa0ad', 4)}${shape('path', 'd="M146 140 a14 14 0 1 0 22 0 l-5 8 h-12 z"', '#9aa0ad', 4)}</g>`
    default:
      return ''
  }
}

const SLEEVES = new Set(['hoodie', 'labcoat', 'suit'])

export function buddySvg(input: BuddyConfig, crop = false): string {
  const c = resolveBuddy(input)
  const body = `#${c.body}`
  const sleeve = SLEEVES.has(c.outfit) ? (c.outfit === 'labcoat' ? '#ffffff' : `#${c.outfitColor}`) : body
  const [behind, clothes] = outfit(c.outfit, c.outfitColor, body)
  const holdsInFront = c.item === 'laptop'
  const arms =
    shape('rect', 'x="42" y="122" width="22" height="50" rx="11" transform="rotate(14 53 126)"', sleeve) +
    shape('rect', 'x="136" y="122" width="22" height="50" rx="11" transform="rotate(-14 147 126)"', sleeve) +
    shape('circle', `cx="${holdsInFront ? 62 : 44}" cy="${holdsInFront ? 168 : 170}" r="10"`, body, 4) +
    shape('circle', `cx="${holdsInFront ? 138 : 156}" cy="${holdsInFront ? 168 : 170}" r="10"`, body, 4)
  const parts = [
    behind,
    shape('rect', 'x="76" y="176" width="21" height="42" rx="10"', body),
    shape('rect', 'x="103" y="176" width="21" height="42" rx="10"', body),
    shape('rect', 'x="62" y="112" width="76" height="82" rx="32"', body),
    clothes,
    `<rect x="62" y="112" width="76" height="82" rx="32" fill="none" stroke="${OL}" stroke-width="${SW}"/>`,
    holdsInFront ? item(c.item) + arms : arms + item(c.item),
    shape('rect', 'x="34" y="22" width="132" height="104" rx="50"', body),
    `<path d="M46 60 Q50 34 76 28" fill="none" stroke="#ffffff" stroke-width="6" stroke-linecap="round" opacity=".6"/>`,
    cheeks(c.cheeks),
    eyes(c.eyes),
    mouth(c.mouth),
    extra(c.extra),
    hat(c.hat, c.hatColor)
  ].join('')
  const viewBox = crop ? '18 -8 164 164' : '0 -18 200 244'
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}"><defs><clipPath id="torso"><rect x="62" y="112" width="76" height="82" rx="32"/></clipPath></defs>${parts}</svg>`
}
