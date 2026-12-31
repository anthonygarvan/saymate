// Renders app icon and favicon candidates into design/icon-options for review.
// Usage: node scripts/render-icon-options.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const dest = join(dirname(fileURLToPath(import.meta.url)), '..', 'design', 'icon-options')
const GREEN = '#3dcc7a'
const DEEP = '#1f8f52'
const BLACK = '#000'

// Knight adapted from Cburnett's chess pieces (GPL-2.0-or-later, see NOTICE). Spans x 6-38, y 7-39.
const knight = (fill, eye, x, y, scale) => `
  <g fill="${fill}" transform="translate(${x} ${y}) scale(${scale})">
    <path d="M 22,10 C 32.5,11 38.5,18 38,39 L 15,39 C 15,30 25,32.5 23,18"/>
    <path d="M 24,18 C 24.38,20.91 18.45,25.37 16,27 C 13,29 13.18,31.34 11,31 C 9.958,30.06 12.41,27.96 11,28 C 10,28 11.19,29.23 10,30 C 9,30 5.997,31 6,26 C 6,24 12,14 12,14 C 12,14 13.89,12.1 14,10.5 C 13.27,9.506 13.5,8.5 13.5,7.5 C 14.5,6.5 16.5,10 16.5,10 L 18.5,10 C 18.5,10 19.28,8.008 21,7 C 22,7 22,10 22,10"/>
    <circle cx="9" cy="25.5" r="0.7" fill="${eye}"/>
    <ellipse cx="15.2" cy="14.8" rx="0.9" ry="1.8" transform="rotate(30 15.2 14.8)" fill="${eye}"/>
  </g>`

const disc = `<circle cx="32" cy="32" r="30" fill="${BLACK}"/>`
const tile = `<rect width="64" height="64" fill="${BLACK}"/>`

const talkingKnight = `${knight(GREEN, BLACK, 18.5, 10, 0.95)}
  <g fill="none" stroke="${GREEN}" stroke-width="3" stroke-linecap="round">
    <path d="M 18.5 29.5 A 8 8 0 0 0 18.5 40.5"/>
    <path d="M 12.8 25 A 15 15 0 0 0 12.8 45"/>
  </g>`

const bubble = `<path d="M 20 9 H 44 A 12 12 0 0 1 56 21 V 35 A 12 12 0 0 1 44 47 H 33 L 20 57 V 47 A 12 12 0 0 1 8 35 V 21 A 12 12 0 0 1 20 9 Z" fill="${GREEN}"/>
  ${knight(BLACK, GREEN, 12.2, 7.3, 0.9)}`

const micPawn = `<rect x="23.5" y="8" width="17" height="27" rx="8.5" fill="${GREEN}"/>
  <path d="M 28 16.5 H 36 M 28 21.5 H 36 M 28 26.5 H 36" stroke="${BLACK}" stroke-width="2.2" stroke-linecap="round"/>
  <path d="M 17.5 26 V 27 A 14.5 14.5 0 0 0 46.5 27 V 26 M 32 41.5 V 48" fill="none" stroke="${GREEN}" stroke-width="3.6" stroke-linecap="round"/>
  <path d="M 26 46.5 H 38 L 43 53 A 1.8 1.8 0 0 1 41.6 56 H 22.4 A 1.8 1.8 0 0 1 21 53 Z" fill="${GREEN}"/>`

const waveCrown = `<g fill="none" stroke="${GREEN}" stroke-width="5.4" stroke-linecap="round">
    <path d="M 15 22 V 41 M 23.5 31 V 41 M 32 13.5 V 41 M 40.5 31 V 41 M 49 22 V 41"/>
  </g>
  <rect x="13" y="46.5" width="38" height="6" rx="3" fill="${GREEN}"/>`

const board = (clip) => `<g clip-path="url(#${clip})">
    <rect width="64" height="64" fill="${GREEN}"/>
    <path d="M 32 0 H 64 V 32 H 32 Z M 0 32 H 32 V 64 H 0 Z" fill="${DEEP}"/>
  </g>${knight(BLACK, GREEN, 6.7, 7, 1.12)}`

// Round 2: a real pawn silhouette first, with one microphone cue each.
const pawnBody = `<rect x="21.5" y="28.5" width="21" height="4.6" rx="2.3" fill="${GREEN}"/>
  <path d="M 27 32 H 37 C 37.3 40 40 44 44.5 48.5 H 19.5 C 24 44 26.7 40 27 32 Z" fill="${GREEN}"/>
  <rect x="16" y="49.6" width="32" height="6" rx="2.6" fill="${GREEN}"/>`
const head = (r = 10.5, cy = 19) => `<circle cx="32" cy="${cy}" r="${r}" fill="${GREEN}"/>`
const lines = (d, width) => `<path d="${d}" fill="none" stroke="${BLACK}" stroke-width="${width}" stroke-linecap="round"/>`

const grillePawn = `${head()}${pawnBody}${lines('M 28 14.5 H 36 M 26.5 19 H 37.5 M 28 23.5 H 36', 2)}`

const cradlePawn = `${head(8.6, 17.5)}
  <path d="M 18.5 17.5 A 13.5 13.5 0 0 0 45.5 17.5" fill="none" stroke="${GREEN}" stroke-width="3.4" stroke-linecap="round"/>
  <path d="M 28 30 H 36 C 36.5 39 40 44 44.5 48.5 H 19.5 C 24 44 27.5 39 28 30 Z" fill="${GREEN}"/>
  <rect x="16" y="49.6" width="32" height="6" rx="2.6" fill="${GREEN}"/>`

const meshPawn = `<defs><clipPath id="ball"><circle cx="32" cy="19" r="8.6"/></clipPath></defs>${head()}${pawnBody}
  <g clip-path="url(#ball)">${lines('M 18 15 L 36 33 M 22 11 L 40 29 M 26 7 L 44 25 M 46 15 L 28 33 M 42 11 L 24 29 M 38 7 L 20 25', 1.5)}</g>`

const speakingPawn = `${head(9.5, 19.5)}${pawnBody}
  <g fill="none" stroke="${GREEN}" stroke-width="3" stroke-linecap="round">
    <path d="M 17.6 13.5 A 15.5 15.5 0 0 0 17.6 25.5 M 46.4 13.5 A 15.5 15.5 0 0 1 46.4 25.5"/>
    <path d="M 11.4 11.5 A 22 22 0 0 0 11.4 27.5 M 52.6 11.5 A 22 22 0 0 1 52.6 27.5"/>
  </g>`

const wavePawn = `${head()}${pawnBody}${lines('M 26.5 17.8 V 20.2 M 30.2 14.5 V 23.5 M 33.8 16.5 V 21.5 M 37.5 17.8 V 20.2', 2)}`

const scaled = (inner, k) => `<g transform="translate(${32 - 32 * k} ${32 - 32 * k}) scale(${k})">${inner}</g>`
const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${body}</svg>\n`

const pawnOption = (slug, title, art) => ({ slug: `mic-pawn/${slug}`, title, app: tile + scaled(art, 0.94), fav: disc + art })
const micPawns = [
  pawnOption('a-grille', '3a. Grille head', grillePawn),
  pawnOption('b-cradle', '3b. Mic cradle', cradlePawn),
  pawnOption('c-mesh', '3c. Mesh head', meshPawn),
  pawnOption('d-speaking', '3d. Speaking pawn', speakingPawn),
  pawnOption('e-waveform', '3e. Waveform head', wavePawn),
]

const options = [
  { slug: '1-talking-knight', title: '1. Talking knight', app: tile + scaled(talkingKnight, 0.94), fav: disc + talkingKnight },
  { slug: '2-speech-bubble', title: '2. Speech bubble', app: tile + scaled(bubble, 0.88), fav: bubble },
  { slug: '3-mic-pawn', title: '3. Mic pawn', app: tile + scaled(micPawn, 0.94), fav: disc + micPawn },
  { slug: '4-soundwave-crown', title: '4. Soundwave crown', app: tile + scaled(waveCrown, 0.94), fav: disc + waveCrown },
  {
    slug: '5-board-knight',
    title: '5. Board knight',
    app: `<defs><clipPath id="sq"><rect width="64" height="64"/></clipPath></defs>${board('sq')}`,
    fav: `<defs><clipPath id="rd"><circle cx="32" cy="32" r="30"/></clipPath></defs>${board('rd')}`,
  },
]

const browser = await chromium.launch()
const page = await browser.newPage()
const uri = (source) => `data:image/svg+xml;base64,${Buffer.from(source).toString('base64')}`

async function render(source, size, path) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<style>*{margin:0}img{display:block}</style><img src="${uri(source)}" width="${size}" height="${size}">`)
  await page.screenshot({ path, omitBackground: true })
}

for (const option of [...options, ...micPawns]) {
  const dir = join(dest, option.slug)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'app-icon.svg'), svg(option.app))
  writeFileSync(join(dir, 'favicon.svg'), svg(option.fav))
  await render(svg(option.app), 512, join(dir, 'app-icon-512.png'))
  await render(svg(option.fav), 32, join(dir, 'favicon-32.png'))
}

async function overview(set, path) {
  const rows = set
    .map(({ title, app, fav }) => {
      const small = [64, 32, 16].map((size) => `<img src="${uri(svg(fav))}" width="${size}" height="${size}">`).join('')
      return `<section><h2>${title}</h2><img class="app" src="${uri(svg(app))}" width="150" height="150">
        <div class="light">${small}</div><div class="dark">${small}</div></section>`
    })
    .join('')
  await page.setViewportSize({ width: 1000, height: 440 })
  await page.setContent(`<style>
    *{margin:0;box-sizing:border-box} body{display:flex;gap:16px;padding:20px;background:#8a8f8c;font:600 14px sans-serif}
    section{flex:1;display:flex;flex-direction:column;gap:12px;align-items:center} h2{font-size:15px}
    .app{border-radius:33px} .light,.dark{display:flex;gap:12px;align-items:center;justify-content:center;width:100%;padding:12px 0;border-radius:8px}
    .light{background:#fff}.dark{background:#2b2d30}</style>${rows}`)
  await page.screenshot({ path, fullPage: true })
}

await overview(options, join(dest, 'overview.png'))
await overview(micPawns, join(dest, 'mic-pawn', 'overview.png'))
await browser.close()
console.log(`Wrote ${options.length + micPawns.length} icon options to ${dest}`)
