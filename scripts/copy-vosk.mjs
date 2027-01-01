import { createWriteStream, existsSync, mkdirSync, copyFileSync, renameSync, statSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { Readable } from 'node:stream'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dest = join(root, 'public', 'vosk')
const cache = join(root, 'node_modules', '.cache', 'saymate-vosk')
const modelName = 'vosk-model-small-en-us-0.15'
const zipName = `${modelName}.zip`
const zipUrl = `https://alphacephei.com/vosk/models/${zipName}`
// Avoid a .gz suffix: static servers treat that as Content-Encoding: gzip,
// and the browser then unpacks the archive before Vosk can read it.
const archiveName = 'model-en-us-0.15'
const archivePath = join(dest, archiveName)
const legacyArchivePath = join(dest, 'model-en-us-0.15.tar.gz')
const runtimeFiles = ['vosk.worker.js', 'vosk.wasm']

mkdirSync(dest, { recursive: true })
mkdirSync(cache, { recursive: true })

for (const file of runtimeFiles) {
  copyFileSync(join(root, 'node_modules', '@lichess-org', 'vosk-browser', 'dist', file), join(dest, file))
}

if (!existsSync(archivePath) && existsSync(legacyArchivePath) && statSync(legacyArchivePath).size > 30_000_000) {
  renameSync(legacyArchivePath, archivePath)
}
if (existsSync(legacyArchivePath)) rmSync(legacyArchivePath)

if (existsSync(archivePath) && statSync(archivePath).size > 30_000_000) {
  console.log('Vosk runtime and English model are ready in public/vosk')
  process.exit(0)
}

const zipPath = join(cache, zipName)
if (!existsSync(zipPath) || statSync(zipPath).size < 30_000_000) {
  console.log(`Downloading ${zipUrl}`)
  const response = await fetch(zipUrl)
  if (!response.ok || !response.body) {
    throw new Error(`Could not download the Vosk model (${response.status})`)
  }
  await pipeline(Readable.fromWeb(response.body), createWriteStream(zipPath))
}

const extractDir = join(cache, 'extract')
rmSync(extractDir, { recursive: true, force: true })
mkdirSync(extractDir, { recursive: true })

const unzip = spawnSync('unzip', ['-q', zipPath, '-d', extractDir], { stdio: 'inherit' })
if (unzip.status !== 0) {
  throw new Error('Could not extract the Vosk model zip. Install unzip and try again.')
}

const packed = spawnSync('tar', ['-czf', archivePath, '-C', extractDir, modelName], { stdio: 'inherit' })
if (packed.status !== 0) {
  throw new Error('Could not pack the Vosk model for the browser.')
}

console.log('Copied Vosk runtime and packed the small English model into public/vosk')
