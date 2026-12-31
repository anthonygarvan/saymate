// Rasterizes the mesh-head mic pawn into the PWA icons. Geometry matches public/favicon.svg,
// drawn on a square so the maskable crop still shows the whole pawn.
import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const dest = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons')
mkdirSync(dest, { recursive: true })

const GREEN = [61, 204, 122, 255]
const BLACK = [0, 0, 0, 255]
const MESH = [
  [18, 15, 36, 33],
  [22, 11, 40, 29],
  [26, 7, 44, 25],
  [46, 15, 28, 33],
  [42, 11, 24, 29],
  [38, 7, 20, 25],
]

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
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

function inCircle(x, y, cx, cy, r) {
  const dx = x - cx
  const dy = y - cy
  return dx * dx + dy * dy <= r * r
}

function inRoundRect(x, y, rx, ry, w, h, radius) {
  const cx = Math.min(Math.max(x, rx + radius), rx + w - radius)
  const cy = Math.min(Math.max(y, ry + radius), ry + h - radius)
  return inCircle(x, y, cx, cy, radius)
}

function inBody(x, y) {
  // The SVG path flares from x 27–37 at y 32 out to x 19.5–44.5 at y 48.5.
  if (y < 32 || y > 48.5) return false
  const t = (y - 32) / 16.5
  const left = 27 + (19.5 - 27) * t * t
  const right = 37 + (44.5 - 37) * t * t
  return x >= left && x <= right
}

function distToSegment(x, y, x1, y1, x2, y2) {
  const dx = x2 - x1
  const dy = y2 - y1
  const length = dx * dx + dy * dy
  const t = length === 0 ? 0 : Math.min(1, Math.max(0, ((x - x1) * dx + (y - y1) * dy) / length))
  const px = x1 + t * dx - x
  const py = y1 + t * dy - y
  return Math.hypot(px, py)
}

function inPawn(x, y) {
  return (
    inCircle(x, y, 32, 19, 10.5) ||
    inRoundRect(x, y, 21.5, 28.5, 21, 4.6, 2.3) ||
    inBody(x, y) ||
    inRoundRect(x, y, 16, 49.6, 32, 6, 2.6)
  )
}

function inMesh(x, y) {
  if (!inCircle(x, y, 32, 19, 8.6)) return false
  return MESH.some(([x1, y1, x2, y2]) => distToSegment(x, y, x1, y1, x2, y2) <= 0.75)
}

// App icons are square. The pawn sits a little small so a circular mask still keeps it.
const SCALE = 0.94
const SHIFT = (64 - 64 * SCALE) / 2

function paint(x, y, size) {
  const sx = (((x + 0.5) / size) * 64 - SHIFT) / SCALE
  const sy = (((y + 0.5) / size) * 64 - SHIFT) / SCALE
  if (inMesh(sx, sy)) return BLACK
  if (inPawn(sx, sy)) return GREEN
  return BLACK
}

for (const size of [192, 512]) {
  writeFileSync(join(dest, `icon-${size}.png`), png(size, paint))
}

console.log('Wrote PWA icons')
