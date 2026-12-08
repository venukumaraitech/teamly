import { Dices, ImageUp, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Avatar, Button, ErrorNote, Modal, cx } from '../components/ui'
import { BUDDY_OPTIONS, type BuddyConfig, resolveBuddy } from './buddy'
import {
  type FaceConfig,
  NONE,
  OPTIONS,
  buddyUri,
  faceUri,
  isBuddy,
  isFace,
  isPhoto,
  labelFor,
  parseBuddy,
  parseFace,
  photoFromFile,
  serializeBuddy,
  serializeFace
} from './face'

type Section = { title: string; part: string; kind: 'shape' | 'color'; none?: boolean; head?: boolean }
type Category = { id: string; label: string; sections: Section[] }
type Conf = Record<string, string | undefined> & { seed: string }

interface Style {
  id: 'buddy' | 'person'
  label: string
  categories: Category[]
  options: Record<string, string[]>
  owns: (v: string) => boolean
  parse: (v: string) => Conf
  serialize: (c: Conf) => string
  thumb: (c: Conf, head: boolean) => string
  random: () => Conf
  initial: (name: string) => string
}

const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)]
const seed = (): string => Math.random().toString(36).slice(2, 8)

const BUDDY: Style = {
  id: 'buddy',
  label: 'Teamly Buddy',
  options: BUDDY_OPTIONS,
  categories: [
    { id: 'body', label: 'Body', sections: [{ title: 'Color', part: 'body', kind: 'color' }] },
    { id: 'face', label: 'Face', sections: [{ title: 'Eyes', part: 'eyes', kind: 'shape', head: true }, { title: 'Mouth', part: 'mouth', kind: 'shape', head: true }, { title: 'Cheeks', part: 'cheeks', kind: 'shape', head: true }] },
    { id: 'extra', label: 'Glasses & more', sections: [{ title: 'Style', part: 'extra', kind: 'shape', head: true }] },
    { id: 'hat', label: 'Headwear', sections: [{ title: 'Style', part: 'hat', kind: 'shape' }, { title: 'Color', part: 'hatColor', kind: 'color' }] },
    { id: 'outfit', label: 'Outfit', sections: [{ title: 'Style', part: 'outfit', kind: 'shape' }, { title: 'Color', part: 'outfitColor', kind: 'color' }] },
    { id: 'item', label: 'Holding', sections: [{ title: 'Item', part: 'item', kind: 'shape' }] }
  ],
  owns: isBuddy,
  // Resolve the seed's picks so the maker shows real selections that the user then changes.
  parse: (v) => resolveBuddy(parseBuddy(v)) as Conf,
  serialize: (c) => serializeBuddy(c as BuddyConfig),
  thumb: (c, head) => buddyUri(c as BuddyConfig, head),
  random: () => resolveBuddy({ seed: seed() }) as Conf,
  initial: (name) => serializeBuddy(resolveBuddy({ seed: name || 'teamly' }))
}

const PERSON: Style = {
  id: 'person',
  label: 'Person',
  options: OPTIONS,
  categories: [
    { id: 'hair', label: 'Hair', sections: [{ title: 'Style', part: 'top', kind: 'shape', none: true }, { title: 'Hair color', part: 'hairColor', kind: 'color' }, { title: 'Hat color', part: 'hatColor', kind: 'color' }] },
    { id: 'face', label: 'Face', sections: [{ title: 'Eyes', part: 'eyes', kind: 'shape' }, { title: 'Eyebrows', part: 'eyebrows', kind: 'shape' }, { title: 'Mouth', part: 'mouth', kind: 'shape' }] },
    { id: 'skin', label: 'Skin', sections: [{ title: 'Skin tone', part: 'skinColor', kind: 'color' }] },
    { id: 'beard', label: 'Facial hair', sections: [{ title: 'Style', part: 'facialHair', kind: 'shape', none: true }, { title: 'Color', part: 'facialHairColor', kind: 'color' }] },
    { id: 'glasses', label: 'Glasses', sections: [{ title: 'Style', part: 'accessories', kind: 'shape', none: true }] },
    { id: 'outfit', label: 'Outfit', sections: [{ title: 'Clothes', part: 'clothing', kind: 'shape' }, { title: 'Color', part: 'clothesColor', kind: 'color' }] }
  ],
  owns: isFace,
  parse: (v) => parseFace(v) as Conf,
  serialize: (c) => serializeFace(c as FaceConfig),
  thumb: (c) => faceUri(c as FaceConfig),
  random: () => ({
    seed: seed(),
    top: pick(OPTIONS.top),
    hairColor: pick(OPTIONS.hairColor),
    skinColor: pick(OPTIONS.skinColor),
    eyes: pick(['default', 'happy', 'side', 'squint', 'wink', 'surprised']),
    eyebrows: pick(['default', 'defaultNatural', 'raisedExcited', 'flatNatural', 'upDown']),
    mouth: pick(['default', 'smile', 'twinkle', 'serious', 'tongue']),
    facialHair: Math.random() < 0.25 ? pick(OPTIONS.facialHair) : NONE,
    facialHairColor: pick(OPTIONS.facialHairColor),
    accessories: Math.random() < 0.3 ? pick(OPTIONS.accessories.filter((a) => a !== 'eyepatch')) : NONE,
    clothing: pick(OPTIONS.clothing),
    clothesColor: pick(OPTIONS.clothesColor),
    hatColor: pick(OPTIONS.hatColor)
  }),
  initial: (name) => `face:${name || 'teamly'}`
}

const STYLES = [BUDDY, PERSON]

/** Avatar maker: build a Teamly Buddy or a person part by part, roll a random one, or upload a photo. */
export function AvatarMaker({ open, value, color, name, onClose, onSave }: { open: boolean; value: string; color: string; name: string; onClose: () => void; onSave: (avatar: string) => void }) {
  const [draft, setDraft] = useState(value)
  const [styleId, setStyleId] = useState<Style['id']>('buddy')
  const [cat, setCat] = useState(BUDDY.categories[0].id)
  const [err, setErr] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    const owner = STYLES.find((s) => s.owns(value))
    setStyleId(owner?.id ?? 'buddy')
    setCat((owner ?? BUDDY).categories[0].id)
    setDraft(owner || isPhoto(value) ? value : BUDDY.initial(name))
    setErr(null)
  }, [open, value, name])

  const style = STYLES.find((s) => s.id === styleId)!
  const conf = style.owns(draft) ? style.parse(draft) : null
  const set = (part: string, v: string): void => setDraft(style.serialize({ ...(conf ?? style.parse(style.initial(name))), [part]: v }))
  const switchStyle = (s: Style): void => {
    setStyleId(s.id)
    setCat(s.categories[0].id)
    if (!isPhoto(draft)) setDraft(s.initial(name))
  }
  const category = style.categories.find((c) => c.id === cat) ?? style.categories[0]

  return (
    <Modal open={open} onClose={onClose} title="Make an avatar" wide>
      <div className="grid grid-cols-[220px_1fr] gap-6">
        <div className="flex flex-col items-center gap-3">
          <Avatar avatar={draft} color={color} size={200} full />
          <Button className="w-full" onClick={() => setDraft(style.serialize(style.random()))}>
            <Dices size={15} /> Randomize
          </Button>
          <Button className="w-full" onClick={() => file.current?.click()}>
            <ImageUp size={15} /> Upload a photo
          </Button>
          {isPhoto(draft) && (
            <Button variant="ghost" className="w-full" onClick={() => setDraft(style.initial(name))}>
              <Trash2 size={14} /> Remove photo
            </Button>
          )}
          <input
            ref={file}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) void photoFromFile(f).then(setDraft, (x: Error) => setErr(x.message))
            }}
          />
          <ErrorNote>{err}</ErrorNote>
        </div>

        <div className="min-w-0">
          <div className="mb-3 inline-flex rounded-lg bg-ink-800 p-0.5">
            {STYLES.map((s) => (
              <button key={s.id} onClick={() => switchStyle(s)} className={cx('rounded-md px-3 py-1 text-[13px] font-medium', s.id === styleId ? 'bg-white text-ink-100 shadow-sm' : 'text-ink-400 hover:text-ink-100')}>
                {s.label}
              </button>
            ))}
          </div>
          <div className="mb-4 flex flex-wrap gap-1.5">
            {style.categories.map((c) => (
              <button key={c.id} onClick={() => setCat(c.id)} className={cx('rounded-full border px-3 py-1 text-[13px]', category.id === c.id ? 'border-ink-100 bg-ink-100 text-white' : 'border-ink-700 text-ink-300 hover:border-ink-600')}>
                {c.label}
              </button>
            ))}
          </div>
          {!conf ? (
            <p className="rounded-xl bg-ink-850 p-4 text-sm text-ink-300">You're using a photo. Remove it or press Randomize to build a character instead.</p>
          ) : (
            <div className="max-h-[420px] space-y-5 overflow-y-auto pr-1">
              {category.sections.map((s) => {
                const opts = [...(s.none ? [NONE] : []), ...(style.options[s.part] ?? [])]
                const current = conf[s.part]
                return (
                  <div key={s.part}>
                    <p className="mb-2 text-[13px] font-medium text-ink-300">{s.title}</p>
                    {s.kind === 'color' ? (
                      <div className="flex flex-wrap gap-2">
                        {opts.map((o) => (
                          <button key={o} onClick={() => set(s.part, o)} aria-label={`#${o}`} className={cx('h-8 w-8 rounded-full border border-ink-600', current === o && 'ring-2 ring-ink-100 ring-offset-2')} style={{ background: `#${o}` }} />
                        ))}
                      </div>
                    ) : (
                      <div className="grid grid-cols-5 gap-2">
                        {opts.map((o) => (
                          <button key={o} onClick={() => set(s.part, o)} title={labelFor(o)} className={cx('flex flex-col items-center gap-1 rounded-xl border p-1.5', current === o ? 'border-ink-100 bg-ink-850' : 'border-ink-700 hover:border-ink-600')}>
                            <img src={style.thumb({ ...conf, [s.part]: o }, !!s.head)} alt="" className={cx('w-16', s.head || style.id === 'person' ? 'h-16' : 'h-20')} loading="lazy" />
                            <span className="w-full truncate text-center text-[11px] text-ink-400">{labelFor(o)}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
      <div className="mt-5 flex justify-end gap-2 border-t border-ink-700 pt-4">
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="primary" onClick={() => { onSave(draft); onClose() }}>
          Use this avatar
        </Button>
      </div>
    </Modal>
  )
}
