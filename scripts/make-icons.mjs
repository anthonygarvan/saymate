import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dest = join(root, 'public', 'icons')
mkdirSync(dest, { recursive: true })

function crc32(buf) {
  let c = ~0
  for (const byte of buf) {
    c ^= byte
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1))
  }
  return ~c >>> 0
}

function chunk(type, data) {
  const typeBuf = Buffer.from(type)
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])))
  return Buffer.concat([len, typeBuf, data, crc])
}

function png(size, paint) {
  const raw = Buffer.alloc((size * 4 + 1) * size)
  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1)
    raw[row] = 0
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = paint(x, y, size)
      const i = row + 1 + x * 4
      raw[i] = r
      raw[i + 1] = g
      raw[i + 2] = b
      raw[i + 3] = a
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

function paint(x, y, size) {
  const nx = (x + 0.5) / size
  const ny = (y + 0.5) / size
  const bg = [18, 22, 20, 255]
  const gold = [61, 204, 122, 255]
  const cream = [236, 228, 210, 255]
  const dx = nx - 0.5
  const dy = ny - 0.52
  const inCircle = dx * dx + dy * dy < 0.34 * 0.34
  const inHead = (nx - 0.5) ** 2 / 0.045 + (ny - 0.34) ** 2 / 0.03 < 1
  const inBody = nx > 0.38 && nx < 0.62 && ny > 0.4 && ny < 0.68
  const inBase = nx > 0.32 && nx < 0.68 && ny > 0.68 && ny < 0.78
  if (inHead || inBody || inBase) return cream
  if (inCircle) return gold
  return bg
}

for (const size of [192, 512]) {
  writeFileSync(join(dest, `icon-${size}.png`), png(size, paint))
}

writeFileSync(
  join(root, 'public', 'favicon.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0b0e0c"/><circle cx="32" cy="33" r="20" fill="#3dcc7a"/><circle cx="32" cy="22" r="7" fill="#e7eee8"/><rect x="24" y="26" width="16" height="18" rx="3" fill="#e7eee8"/><rect x="20" y="44" width="24" height="6" rx="2" fill="#e7eee8"/></svg>\n`,
)
console.log('Wrote PWA icons')
