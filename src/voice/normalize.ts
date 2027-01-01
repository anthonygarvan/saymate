const NUMBER_WORDS: Record<string, string> = {
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  to: 'to',
  too: '2',
  for: '4',
  ate: '8',
}

/** NATO file names, including the ICAO spelling Alfa. */
export const NATO_FILES: Record<string, readonly string[]> = {
  a: ['alpha', 'alfa'],
  b: ['bravo'],
  c: ['charlie'],
  d: ['delta'],
  e: ['echo'],
  f: ['foxtrot'],
  g: ['golf'],
  h: ['hotel'],
}

const FILE_WORDS: Record<string, string> = {
  a: 'a',
  ay: 'a',
  eh: 'a',
  hey: 'a',
  alpha: 'a',
  alfa: 'a',
  b: 'b',
  be: 'b',
  bee: 'b',
  bravo: 'b',
  c: 'c',
  see: 'c',
  sea: 'c',
  charlie: 'c',
  d: 'd',
  dee: 'd',
  delta: 'd',
  e: 'e',
  echo: 'e',
  f: 'f',
  ef: 'f',
  foxtrot: 'f',
  g: 'g',
  gee: 'g',
  golf: 'g',
  h: 'h',
  aitch: 'h',
  haitch: 'h',
  hotel: 'h',
}

export function fileSpellings(file: string): string[] {
  return [file, ...(NATO_FILES[file] ?? [])]
}

const PIECE_WORDS: Record<string, string> = {
  pawn: 'pawn',
  pond: 'pawn',
  upon: 'pawn',
  knight: 'knight',
  night: 'knight',
  horse: 'knight',
  bishop: 'bishop',
  rook: 'rook',
  rock: 'rook',
  look: 'rook',
  queen: 'queen',
  king: 'king',
}

export function normalizeTranscript(raw: string): string {
  const lowered = raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  const tokens = lowered.split(' ').filter(Boolean)
  const mapped = tokens.map((token) => {
    if (PIECE_WORDS[token]) return PIECE_WORDS[token]
    if (FILE_WORDS[token]) return FILE_WORDS[token]
    if (NUMBER_WORDS[token] && NUMBER_WORDS[token] !== 'to') return NUMBER_WORDS[token]
    if (token === 'castles' || token === 'castle' || token === 'castling') return 'castles'
    if (token === 'kingside') return 'kingside'
    if (token === 'queenside') return 'queenside'
    if (token === 'captures' || token === 'capture' || token === 'takes' || token === 'take') return 'takes'
    if (token === 'move' || token === 'moves') return 'moves'
    return token
  })

  const joined: string[] = []
  for (let i = 0; i < mapped.length; i++) {
    const current = mapped[i]!
    const next = mapped[i + 1]
    if (/^[a-h]$/.test(current) && next && /^[1-8]$/.test(next)) {
      joined.push(`${current}${next}`)
      i++
      continue
    }
    if (current === 'king' && next === 'side') {
      joined.push('kingside')
      i++
      continue
    }
    if (current === 'queen' && next === 'side') {
      joined.push('queenside')
      i++
      continue
    }
    joined.push(current)
  }

  return squashSquares(joined.join(' '))
}

function squashSquares(text: string): string {
  return text.replace(/\b([a-h])\s*([1-8])\b/g, '$1$2')
}

export function lastWords(text: string, count = 10): string {
  const words = text.trim().split(/\s+/).filter(Boolean)
  return words.slice(-count).join(' ')
}
