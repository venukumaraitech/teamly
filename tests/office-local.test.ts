import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { convertFile } from '../src/main/convert'

// Manual check against the Office apps installed on this machine; not part of the suite.
describe.skipIf(!process.env.TEAMLY_OFFICE)('office apps', () => {
  it('Word turns a docx into a PDF', async () => {
    const dir = process.env.TEAMLY_OFFICE!
    const t0 = Date.now()
    const r = await convertFile(`${dir}/in.docx`, `${dir}/out.pdf`, { renderPdf: null, loadImage: async () => null })
    console.log(r, Date.now() - t0, 'ms')
    expect(existsSync(`${dir}/out.pdf`)).toBe(true)
    expect(readFileSync(`${dir}/out.pdf`).subarray(0, 4).toString()).toBe('%PDF')
  }, 200_000)
})
