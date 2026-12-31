import { copyFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dest = join(root, 'public', 'stockfish')
mkdirSync(dest, { recursive: true })

const files = [
  'stockfish-19-lite-single.js',
  'stockfish-19-lite-single.wasm',
]

for (const file of files) {
  copyFileSync(join(root, 'node_modules', 'stockfish', 'bin', file), join(dest, file))
}

copyFileSync(join(root, 'node_modules', 'stockfish', 'Copying.txt'), join(dest, 'COPYING.txt'))
console.log('Copied Stockfish lite-single engine into public/stockfish')
