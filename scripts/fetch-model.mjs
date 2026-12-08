// Downloads the local embedding model into resources/models so it ships inside the app.
// Runs at build time (npm run dist) and in dev before first launch (npm run fetch-model).
import { mkdir, writeFile, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'

const MODEL = 'Xenova/bge-small-en-v1.5'
const FILES = ['config.json', 'tokenizer.json', 'tokenizer_config.json', 'special_tokens_map.json', 'onnx/model_quantized.onnx']
const root = join(process.cwd(), 'resources', 'models', MODEL)

for (const file of FILES) {
  const target = join(root, file)
  try {
    if ((await stat(target)).size > 0) {
      console.log(`have ${file}`)
      continue
    }
  } catch {}
  const url = `https://huggingface.co/${MODEL}/resolve/main/${file}`
  console.log(`fetching ${url}`)
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Failed to download ${url}: ${res.status} ${res.statusText}`)
  await mkdir(dirname(target), { recursive: true })
  await writeFile(target, Buffer.from(await res.arrayBuffer()))
}
console.log(`Embedding model ready in ${root}`)
