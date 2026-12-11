// Downloads the openly licensed (Apache-2.0) skills Teamly ships with into resources/default-skills.
// Run with: node scripts/fetch-default-skills.mjs
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = 'anthropics/skills'
const SKILLS = ['skill-creator', 'pdf', 'docx', 'xlsx', 'pptx', 'frontend-design', 'webapp-testing', 'mcp-builder', 'internal-comms', 'brand-guidelines', 'theme-factory', 'canvas-design', 'algorithmic-art', 'web-artifacts-builder']
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'resources', 'default-skills')
const headers = { 'user-agent': 'teamly-build', ...(process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) }

const tree = await (await fetch(`https://api.github.com/repos/${REPO}/git/trees/main?recursive=1`, { headers })).json()
if (!tree.tree) throw new Error(`GitHub: ${JSON.stringify(tree).slice(0, 200)}`)
rmSync(out, { recursive: true, force: true })
for (const skill of SKILLS) {
  const files = tree.tree.filter((f) => f.type === 'blob' && f.path.startsWith(`skills/${skill}/`))
  const license = files.find((f) => f.path === `skills/${skill}/LICENSE.txt`)
  if (!license) throw new Error(`${skill} has no LICENSE.txt; not bundling it`)
  const text = await (await fetch(`https://raw.githubusercontent.com/${REPO}/main/${license.path}`)).text()
  if (!/Apache License/.test(text)) throw new Error(`${skill} is not Apache-2.0 licensed; not bundling it`)
  for (const f of files) {
    const res = await fetch(`https://raw.githubusercontent.com/${REPO}/main/${f.path}`)
    if (!res.ok) throw new Error(`${f.path}: HTTP ${res.status}`)
    const dest = join(out, f.path.slice('skills/'.length))
    mkdirSync(dirname(dest), { recursive: true })
    writeFileSync(dest, Buffer.from(await res.arrayBuffer()))
  }
  console.log(`${skill}: ${files.length} files`)
}
writeFileSync(join(out, 'SOURCE.md'), `Skills in this folder come from https://github.com/${REPO} and are licensed under Apache-2.0 (see each LICENSE.txt).\n`)
