/**
 * Teamly Bot: Teamly's own mascot, a sleek robot teammate drawn as flat SVG parts.
 * Stored as `buddy:<seed>` (everything picked from the seed) or `buddy:seed=..&outfit=blazer&...` (built in the avatar maker).
 */
export type BuddyConfig = {
  seed: string
  shell?: string
  eyes?: string
  glow?: string
  hat?: string
  hatColor?: string
  outfit?: string
  outfitColor?: string
  item?: string
  extra?: string
}

export const BUDDY_KEYS: (keyof BuddyConfig)[] = ['seed', 'shell', 'eyes', 'glow', 'hat', 'hatColor', 'outfit', 'outfitColor', 'item', 'extra']

export const BUDDY_OPTIONS = {
  shell: ['f4f5f8', 'd9dce3', 'cfe3ff', 'd5efe4', 'e6e0ff', 'f6dfe5', 'efe2cc', '3a3d4a'],
  eyes: ['pills', 'round', 'happy', 'wink', 'focused', 'visor'],
  glow: ['8b7bff', '4fd1ff', '3ee0a0', 'ffb547', 'ff6fae', 'ffffff'],
  hat: ['none', 'headset', 'cap', 'beanie', 'hardhat', 'beret'],
  hatColor: ['253250', '33363f', '5b45e0', '1f7a72', '7d2a3c', 'b08a5a', 'f4f5f8', '4a8fe0', 'e5484d', 'f5b544'],
  outfit: ['blazer', 'suit', 'turtleneck', 'polo', 'hoodie', 'labcoat', 'vest'],
  outfitColor: ['253250', '33363f', '5b45e0', '1f7a72', '7d2a3c', 'b08a5a', 'f4f5f8', '4a8fe0', '2f7d4f', 'e5484d'],
  item: ['none', 'laptop', 'tablet', 'coffee', 'clipboard'],
  extra: ['none', 'badge', 'pin', 'pocket']
}

function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

/** Fills every part the config leaves open, picking from the seed. */
export function resolveBuddy(c: BuddyConfig): Required<BuddyConfig> {
  let h = hash(c.seed || 'teamly')
  const pick = (list: string[]): string => {
    h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0
    return list[h % list.length]
  }
  return {
    seed: c.seed,
    shell: c.shell ?? pick(['f4f5f8', 'f4f5f8', 'd9dce3', 'cfe3ff', 'e6e0ff', 'd5efe4']),
    eyes: c.eyes ?? pick(['pills', 'round', 'happy', 'pills']),
    glow: c.glow ?? pick(['8b7bff', '4fd1ff', '3ee0a0', '8b7bff']),
    hat: c.hat ?? pick(['none', 'none', 'none', 'headset', 'cap', 'beanie']),
    hatColor: c.hatColor ?? pick(['253250', '33363f', '5b45e0', '1f7a72', '4a8fe0']),
    outfit: c.outfit ?? pick(['blazer', 'suit', 'turtleneck', 'polo', 'hoodie', 'blazer']),
    outfitColor: c.outfitColor ?? pick(['253250', '33363f', '5b45e0', '1f7a72', '7d2a3c', 'b08a5a', '4a8fe0']),
    item: c.item ?? pick(['none', 'none', 'laptop', 'tablet', 'coffee']),
    extra: c.extra ?? pick(['none', 'badge', 'pin', 'none'])
  }
}

/** Scales a hex color (no #) by a factor: <1 darkens, >1 lightens toward white. */
function tone(hex: string, f: number): string {
  const n = parseInt(hex, 16)
  const ch = (v: number): string => {
    const out = f <= 1 ? v * f : v + (255 - v) * (f - 1)
    return Math.max(0, Math.min(255, Math.round(out))).toString(16).padStart(2, '0')
  }
  return `#${ch((n >> 16) & 255)}${ch((n >> 8) & 255)}${ch(n & 255)}`
}

const isDark = (hex: string): boolean => {
  const n = parseInt(hex, 16)
  return ((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114 < 110
}

function eyes(kind: string, glow: string): string {
  const g = `#${glow}`
  const halo = (x: number, y: number, rx: number, ry: number): string => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${g}" opacity=".22"/>`
  const stroke = (d: string): string => `<path d="${d}" fill="none" stroke="${g}" stroke-width="5" stroke-linecap="round"/>`
  switch (kind) {
    case 'round':
      return halo(84, 66, 12, 12) + halo(116, 66, 12, 12) + `<circle cx="84" cy="66" r="7" fill="${g}"/><circle cx="116" cy="66" r="7" fill="${g}"/>`
    case 'happy':
      return halo(84, 66, 12, 9) + halo(116, 66, 12, 9) + stroke('M77 69 Q84 59 91 69') + stroke('M109 69 Q116 59 123 69')
    case 'wink':
      return halo(84, 66, 10, 12) + halo(116, 66, 12, 9) + `<rect x="79" y="57" width="10" height="18" rx="5" fill="${g}"/>` + stroke('M109 69 Q116 59 123 69')
    case 'focused':
      return halo(84, 66, 12, 7) + halo(116, 66, 12, 7) + `<rect x="75" y="63" width="18" height="6" rx="3" fill="${g}"/><rect x="107" y="63" width="18" height="6" rx="3" fill="${g}"/>`
    case 'visor':
      return `<rect x="70" y="58" width="60" height="16" rx="8" fill="${g}" opacity=".25"/><rect x="74" y="62" width="52" height="8" rx="4" fill="${g}"/>`
    default:
      return halo(84, 66, 10, 13) + halo(116, 66, 10, 13) + `<rect x="79" y="57" width="10" height="18" rx="5" fill="${g}"/><rect x="111" y="57" width="10" height="18" rx="5" fill="${g}"/>`
  }
}

function hat(kind: string, color: string): string {
  const c = `#${color}`
  const d = tone(color, 0.78)
  switch (kind) {
    case 'headset':
      return `<path d="M50 64 Q50 16 100 16 Q150 16 150 64" fill="none" stroke="#2a2c38" stroke-width="6" stroke-linecap="round"/><rect x="40" y="52" width="16" height="28" rx="7" fill="#2a2c38"/><rect x="144" y="52" width="16" height="28" rx="7" fill="#2a2c38"/><path d="M48 78 Q52 100 76 100" fill="none" stroke="#2a2c38" stroke-width="4" stroke-linecap="round"/><circle cx="78" cy="100" r="4.5" fill="${c}"/>`
    case 'cap':
      return `<path d="M54 46 Q56 14 100 13 Q144 14 146 46 Z" fill="${c}"/><path d="M118 42 Q156 38 172 48 Q156 54 120 50 Z" fill="${d}"/><circle cx="100" cy="14" r="4" fill="${d}"/>`
    case 'beanie':
      return `<path d="M52 50 Q52 10 100 10 Q148 10 148 50 Z" fill="${c}"/><rect x="48" y="40" width="104" height="15" rx="7" fill="${d}"/>`
    case 'hardhat':
      return `<path d="M54 44 Q56 10 100 10 Q144 10 146 44 Z" fill="${c}"/><rect x="44" y="40" width="112" height="10" rx="5" fill="${d}"/><rect x="95" y="10" width="10" height="32" rx="4" fill="${d}"/>`
    case 'beret':
      return `<ellipse cx="94" cy="28" rx="48" ry="14" fill="${c}"/><circle cx="96" cy="14" r="3.5" fill="${d}"/>`
    default:
      return ''
  }
}

/** Clothes on the torso: returns the clothes layer and the sleeve color. */
function outfit(kind: string, color: string): { layer: string; sleeve: string } {
  const c = `#${color}`
  const d = tone(color, 0.8)
  const l = tone(color, 1.25)
  const torso = (fill: string): string => `<path d="M62 132 Q62 114 82 112 L118 112 Q138 114 138 132 L135 190 Q135 196 128 196 L72 196 Q65 196 65 190 Z" fill="${fill}"/>`
  const shirt = (fill: string): string => `<path d="M86 113 L100 140 L114 113 Z" fill="${fill}"/>`
  switch (kind) {
    case 'suit':
      return {
        sleeve: c,
        layer:
          torso(c) + shirt('#ffffff') + `<path d="M100 118 L96 123 L100 142 L104 123 Z" fill="#c43d4b"/>` +
          `<path d="M84 113 L100 142 L92 150 L80 120 Z" fill="${d}"/><path d="M116 113 L100 142 L108 150 L120 120 Z" fill="${d}"/>` +
          `<circle cx="100" cy="160" r="2.4" fill="${d}"/><circle cx="100" cy="172" r="2.4" fill="${d}"/>`
      }
    case 'turtleneck':
      return { sleeve: c, layer: torso(c) + `<rect x="84" y="104" width="32" height="14" rx="7" fill="${d}"/>` }
    case 'polo':
      return {
        sleeve: c,
        layer: torso(c) + `<path d="M84 112 L100 122 L116 112 L112 126 L100 122 L88 126 Z" fill="${l}"/><path d="M100 122 L100 142" stroke="${d}" stroke-width="2.5"/><circle cx="100" cy="132" r="1.8" fill="${d}"/>`
      }
    case 'hoodie':
      return {
        sleeve: c,
        layer:
          `<path d="M64 118 Q100 136 136 118 L134 130 Q100 146 66 130 Z" fill="${d}"/>` + torso(c) +
          `<path d="M76 116 Q100 132 124 116" fill="none" stroke="${d}" stroke-width="4"/>` +
          `<rect x="80" y="160" width="40" height="20" rx="8" fill="${d}"/><path d="M93 126 L92 144 M107 126 L108 144" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round"/>`
      }
    case 'labcoat':
      return {
        sleeve: '#f4f5f8',
        layer:
          torso('#f4f5f8') + shirt(c) + `<path d="M84 113 L100 146 L116 113" fill="none" stroke="#d4d7e0" stroke-width="3"/>` +
          `<path d="M100 146 L100 196" stroke="#d4d7e0" stroke-width="2.5"/><rect x="108" y="150" width="16" height="12" rx="2" fill="none" stroke="#d4d7e0" stroke-width="2.5"/>`
      }
    case 'vest':
      return {
        sleeve: '#f4f5f8',
        layer:
          torso('#f4f5f8') + `<path d="M70 120 L88 113 L100 150 L112 113 L130 120 L134 190 Q134 196 128 196 L72 196 Q66 196 66 190 Z" fill="${c}"/>` +
          `<path d="M100 118 L96 123 L100 142 L104 123 Z" fill="${d}"/><circle cx="100" cy="164" r="2.4" fill="${d}"/><circle cx="100" cy="178" r="2.4" fill="${d}"/>`
      }
    default: // blazer over a crew-neck tee
      return {
        sleeve: c,
        layer:
          torso(c) + `<path d="M86 112 L114 112 L112 170 L88 170 Z" fill="#ffffff"/>` +
          `<path d="M84 113 L94 150 L88 196 L72 196 Q66 196 66 190 L68 128 Z" fill="${c}"/><path d="M116 113 L106 150 L112 196 L128 196 Q134 196 134 190 L132 128 Z" fill="${c}"/>` +
          `<path d="M84 113 L94 150" stroke="${d}" stroke-width="3"/><path d="M116 113 L106 150" stroke="${d}" stroke-width="3"/>`
      }
  }
}

function extra(kind: string, glow: string): string {
  switch (kind) {
    case 'badge':
      return `<path d="M88 114 L104 150 M112 114 L104 150" stroke="#2a2c38" stroke-width="2"/><rect x="96" y="148" width="16" height="22" rx="3" fill="#ffffff" stroke="#d4d7e0" stroke-width="1.5"/><rect x="99" y="152" width="10" height="7" rx="1.5" fill="#${glow}"/><rect x="99" y="162" width="10" height="2" rx="1" fill="#c9ccd6"/>`
    case 'pin':
      return `<circle cx="120" cy="134" r="5" fill="#${glow}"/><circle cx="120" cy="134" r="2" fill="#ffffff"/>`
    case 'pocket':
      return `<path d="M110 140 L126 140 L125 144 L111 144 Z" fill="#ffffff"/><path d="M112 140 L114 134 L117 140 M118 140 L121 135 L124 140" fill="#${glow}"/>`
    default:
      return ''
  }
}

function item(kind: string): string {
  switch (kind) {
    case 'laptop':
      return `<rect x="64" y="152" width="72" height="44" rx="5" fill="#c3c7d1"/><rect x="64" y="152" width="72" height="44" rx="5" fill="url(#sheen)"/><circle cx="100" cy="174" r="4" fill="#ffffff" opacity=".9"/>`
    case 'tablet':
      return `<g transform="rotate(-8 150 170)"><rect x="138" y="144" width="28" height="40" rx="4" fill="#2a2c38"/><rect x="141" y="148" width="22" height="32" rx="2" fill="#4a8fe0" opacity=".85"/></g>`
    case 'coffee':
      return `<path d="M160 168 q8 0 8 7 q0 7 -8 7" fill="none" stroke="#e9e3d8" stroke-width="4"/><path d="M142 162 L162 162 L159 190 Q158 194 154 194 L150 194 Q146 194 145 190 Z" fill="#e9e3d8"/><rect x="141" y="158" width="22" height="6" rx="3" fill="#8a5a44"/><rect x="143" y="172" width="18" height="8" fill="#8a5a44" opacity=".85"/>`
    case 'clipboard':
      return `<rect x="140" y="146" width="28" height="38" rx="3" fill="#b08a5a"/><rect x="143" y="152" width="22" height="29" rx="1.5" fill="#ffffff"/><rect x="148" y="142" width="12" height="7" rx="2" fill="#9aa0ad"/><path d="M146 160 L162 160 M146 166 L162 166 M146 172 L156 172" stroke="#c9ccd6" stroke-width="2"/>`
    default:
      return ''
  }
}

export function buddySvg(input: BuddyConfig, crop = false): string {
  const c = resolveBuddy(input)
  const shell = `#${c.shell}`
  const dark = isDark(c.shell)
  const shellShade = tone(c.shell, dark ? 0.8 : 0.9)
  const shellLight = tone(c.shell, dark ? 1.15 : 1.4)
  const { layer: clothes, sleeve } = outfit(c.outfit, c.outfitColor)
  const sleeveShade = sleeve.startsWith('#') ? tone(sleeve.slice(1), 0.85) : sleeve
  const front = c.item === 'laptop'
  const handL = front ? [70, 160] : [52, 176]
  const handR = front ? [130, 160] : [148, 176]
  const arm = (x1: number, y1: number, x2: number, y2: number): string =>
    `<path d="M${x1} ${y1} L${x2} ${y2}" stroke="${sleeveShade}" stroke-width="20" stroke-linecap="round"/><path d="M${x1} ${y1} L${x2} ${y2}" stroke="${sleeve}" stroke-width="17" stroke-linecap="round"/>`
  const hands = `<circle cx="${handL[0]}" cy="${handL[1]}" r="9" fill="${shell}"/><circle cx="${handR[0]}" cy="${handR[1]}" r="9" fill="${shell}"/>`
  const arms = arm(68, 124, handL[0], handL[1] - 6) + arm(132, 124, handR[0], handR[1] - 6)

  const parts = [
    `<ellipse cx="100" cy="224" rx="46" ry="6" fill="#16171d" opacity=".08"/>`,
    // legs and shoes
    `<rect x="78" y="182" width="19" height="38" rx="8" fill="#2b2e3b"/><rect x="103" y="182" width="19" height="38" rx="8" fill="#2b2e3b"/>`,
    `<path d="M74 222 Q74 213 86 213 L97 213 L97 224 L78 224 Q74 224 74 222 Z" fill="#16171d"/><path d="M126 222 Q126 213 114 213 L103 213 L103 224 L122 224 Q126 224 126 222 Z" fill="#16171d"/>`,
    // neck
    `<rect x="90" y="100" width="20" height="16" rx="4" fill="${shellShade}"/>`,
    clothes,
    extra(c.extra, c.glow),
    front ? arms + item(c.item) + hands : arms + hands + item(c.item),
    // head: shell with soft light, side pods, dark glass face
    `<rect x="48" y="58" width="10" height="24" rx="5" fill="#${c.glow}"/><rect x="142" y="58" width="10" height="24" rx="5" fill="#${c.glow}"/>`,
    `<rect x="52" y="22" width="96" height="86" rx="34" fill="${shell}"/>`,
    `<rect x="52" y="22" width="96" height="86" rx="34" fill="url(#shellGrad)"/>`,
    `<path d="M66 36 Q76 28 92 27" fill="none" stroke="${shellLight}" stroke-width="5" stroke-linecap="round" opacity=".9"/>`,
    `<rect x="62" y="42" width="76" height="50" rx="22" fill="#171926"/>`,
    `<rect x="62" y="42" width="76" height="50" rx="22" fill="url(#glass)"/>`,
    eyes(c.eyes, c.glow),
    hat(c.hat, c.hatColor)
  ].join('')

  const defs =
    `<defs>` +
    `<linearGradient id="shellGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity="${dark ? 0.12 : 0.5}"/><stop offset="1" stop-color="#000000" stop-opacity="${dark ? 0.2 : 0.08}"/></linearGradient>` +
    `<linearGradient id="glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity=".16"/><stop offset=".45" stop-color="#ffffff" stop-opacity="0"/></linearGradient>` +
    `<linearGradient id="sheen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity=".35"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></linearGradient>` +
    `</defs>`
  const viewBox = crop ? '26 0 148 148' : '0 -4 200 236'
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${defs}${parts}</svg>`
}
