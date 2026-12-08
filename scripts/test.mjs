// Runs the test suite with whichever runtime better-sqlite3 was built for.
// After `npm install` it is built for Electron, so tests run under Electron's Node.
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
let useElectron = false
try {
  const Database = require('better-sqlite3')
  new Database(':memory:').close()
} catch (err) {
  if (/NODE_MODULE_VERSION|was compiled against a different Node/.test(String(err))) useElectron = true
  else throw err
}
const vitest = fileURLToPath(new URL('../node_modules/vitest/vitest.mjs', import.meta.url))
const args = [vitest, 'run', ...process.argv.slice(2)]
const cmd = useElectron ? require('electron') : process.execPath
const r = spawnSync(cmd, args, { stdio: 'inherit', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } })
process.exit(r.status ?? 1)
