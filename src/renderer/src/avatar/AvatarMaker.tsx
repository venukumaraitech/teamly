import { Dices, ImageUp, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Avatar, Button, ErrorNote, Modal, cx } from '../components/ui'
import { type FaceConfig, NONE, OPTIONS, faceUri, isFace, isPhoto, labelFor, parseFace, photoFromFile, serializeFace } from './face'

type Part = keyof Omit<FaceConfig, 'seed'>
type Section = { title: string; part: Part; kind: 'shape' | 'color'; none?: boolean }
type Category = { id: string; label: string; sections: Section[] }

const CATEGORIES: Category[] = [
  { id: 'hair', label: 'Hair', sections: [{ title: 'Style', part: 'top', kind: 'shape', none: true }, { title: 'Hair color', part: 'hairColor', kind: 'color' }, { title: 'Hat color', part: 'hatColor', kind: 'color' }] },
  { id: 'face', label: 'Face', sections: [{ title: 'Eyes', part: 'eyes', kind: 'shape' }, { title: 'Eyebrows', part: 'eyebrows', kind: 'shape' }, { title: 'Mouth', part: 'mouth', kind: 'shape' }] },
  { id: 'skin', label: 'Skin', sections: [{ title: 'Skin tone', part: 'skinColor', kind: 'color' }] },
  { id: 'beard', label: 'Facial hair', sections: [{ title: 'Style', part: 'facialHair', kind: 'shape', none: true }, { title: 'Color', part: 'facialHairColor', kind: 'color' }] },
  { id: 'glasses', label: 'Glasses', sections: [{ title: 'Style', part: 'accessories', kind: 'shape', none: true }] },
  { id: 'outfit', label: 'Outfit', sections: [{ title: 'Clothes', part: 'clothing', kind: 'shape' }, { title: 'Color', part: 'clothesColor', kind: 'color' }] }
]

const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)]

function randomFace(): FaceConfig {
  return {
    seed: Math.random().toString(36).slice(2, 8),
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
  }
}

/** Avatar maker: build a face part by part, roll a random one, or upload a photo. */
export function AvatarMaker({ open, value, color, name, onClose, onSave }: { open: boolean; value: string; color: string; name: string; onClose: () => void; onSave: (avatar: string) => void }) {
  const [draft, setDraft] = useState(value)
  const [cat, setCat] = useState('hair')
  const [err, setErr] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (open) {
      setDraft(isFace(value) || isPhoto(value) ? value : `face:${name || 'teamly'}`)
      setErr(null)
    }
  }, [open, value, name])

  const face = isFace(draft) ? parseFace(draft) : null
  const set = (part: Part, v: string): void => setDraft(serializeFace({ ...(face ?? { seed: name || 'teamly' }), [part]: v }))
  const category = CATEGORIES.find((c) => c.id === cat)!

  return (
    <Modal open={open} onClose={onClose} title="Make an avatar" wide>
      <div className="grid grid-cols-[220px_1fr] gap-6">
        <div className="flex flex-col items-center gap-3">
          <Avatar avatar={draft} color={color} size={200} />
          <div className="flex w-full gap-2">
            <Button className="flex-1" onClick={() => setDraft(serializeFace(randomFace()))}>
              <Dices size={15} /> Randomize
            </Button>
          </div>
          <Button className="w-full" onClick={() => file.current?.click()}>
            <ImageUp size={15} /> Upload a photo
          </Button>
          {isPhoto(draft) && (
            <Button variant="ghost" className="w-full" onClick={() => setDraft(`face:${name || 'teamly'}`)}>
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
          <div className="mb-4 flex flex-wrap gap-1.5">
            {CATEGORIES.map((c) => (
              <button key={c.id} onClick={() => setCat(c.id)} className={cx('rounded-full border px-3 py-1 text-[13px]', cat === c.id ? 'border-ink-100 bg-ink-100 text-white' : 'border-ink-700 text-ink-300 hover:border-ink-600')}>
                {c.label}
              </button>
            ))}
          </div>
          {!face ? (
            <p className="rounded-xl bg-ink-850 p-4 text-sm text-ink-300">You're using a photo. Remove it or press Randomize to build a face instead.</p>
          ) : (
            <div className="max-h-[440px] space-y-5 overflow-y-auto pr-1">
              {category.sections.map((s) => {
                const opts = [...(s.none ? [NONE] : []), ...OPTIONS[s.part]]
                const current = face[s.part]
                return (
                  <div key={s.part}>
                    <p className="mb-2 text-[13px] font-medium text-ink-300">{s.title}</p>
                    {s.kind === 'color' ? (
                      <div className="flex flex-wrap gap-2">
                        {opts.map((o) => (
                          <button key={o} onClick={() => set(s.part, o)} aria-label={`#${o}`} className={cx('h-8 w-8 rounded-full border border-ink-700', current === o && 'ring-2 ring-ink-100 ring-offset-2')} style={{ background: `#${o}` }} />
                        ))}
                      </div>
                    ) : (
                      <div className="grid grid-cols-6 gap-2">
                        {opts.map((o) => (
                          <button key={o} onClick={() => set(s.part, o)} title={labelFor(o)} className={cx('flex flex-col items-center gap-1 rounded-xl border p-1.5', current === o ? 'border-ink-100 bg-ink-850' : 'border-ink-700 hover:border-ink-600')}>
                            <img src={faceUri({ ...face, [s.part]: o })} alt="" className="h-14 w-14" loading="lazy" />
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
