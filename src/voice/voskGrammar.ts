import { fileSpellings, NATO_FILES } from './normalize.ts'
import type { PhraseHint } from './phrases.ts'

const RANK_WORDS: Record<string, string> = {
  '1': 'one',
  '2': 'two',
  '3': 'three',
  '4': 'four',
  '5': 'five',
  '6': 'six',
  '7': 'seven',
  '8': 'eight',
}

const COMMAND_PHRASES = [
  'repeat',
  'pause game',
  'pause',
  'resume game',
  'resume',
  'start a new game',
  'new game',
  'forfeit',
  'resign',
  'i resign',
  'undo last move',
  'undo my last move',
  'check',
  'checkmate',
  'whose turn',
  'whose move',
  'castles king side',
  'castles queen side',
  'castle king side',
  'castle queen side',
]

/** Spoken chess vocabulary for the small Vosk English model. */
const WORDS = [
  '[unk]',
  'a',
  'b',
  'c',
  'd',
  'e',
  'f',
  'g',
  'h',
  ...Object.values(NATO_FILES).flat(),
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'to',
  'too',
  'for',
  'pawn',
  'knight',
  'night',
  'bishop',
  'rook',
  'queen',
  'king',
  'takes',
  'castle',
  'castles',
  'side',
  'repeat',
  'pause',
  'resume',
  'game',
  'start',
  'new',
  'forfeit',
  'resign',
  'check',
  'checkmate',
  'whose',
  'turn',
  'undo',
  'my',
  'last',
  'move',
]

export function chessWords(): string[] {
  return [...WORDS]
}

export function spokenPhrase(phrase: string): string {
  return phrase
    .toLowerCase()
    .replace(/\bkingside\b/g, 'king side')
    .replace(/\bqueenside\b/g, 'queen side')
    .replace(/\b([a-h])([1-8])\b/g, (_match, file: string, rank: string) => `${file} ${RANK_WORDS[rank]}`)
    .replace(/\s+/g, ' ')
    .trim()
}

/** Letter and NATO readings of a spoken chess phrase, including mixed files. */
export function spokenVariants(phrase: string): string[] {
  const spoken = spokenPhrase(phrase)
  if (!spoken) return []
  const tokens = spoken.split(' ')
  const fileAt = tokens.flatMap((token, index) => (/^[a-h]$/.test(token) ? [index] : []))
  if (fileAt.length === 0) return [spoken]

  const variants = new Set<string>()
  const walk = (depth: number, next: string[]) => {
    if (depth === fileAt.length) {
      variants.add(next.join(' '))
      return
    }
    const index = fileAt[depth]!
    for (const spelling of fileSpellings(tokens[index]!)) {
      next[index] = spelling
      walk(depth + 1, next)
    }
  }
  walk(0, [...tokens])
  return [...variants]
}

export function chessGrammar(phrases: PhraseHint[] = []): string {
  const spoken = new Set<string>(['[unk]', ...COMMAND_PHRASES])
  if (phrases.length === 0) {
    for (const word of WORDS) spoken.add(word)
  } else {
    for (const hint of phrases) {
      for (const phrase of spokenVariants(hint.phrase)) {
        if (isGrammarPhrase(phrase)) spoken.add(phrase)
      }
    }
  }
  return JSON.stringify([...spoken])
}

function isGrammarPhrase(phrase: string): boolean {
  return phrase.includes(' ') || COMMAND_PHRASES.includes(phrase)
}

export function heardChessSpeech(text: string): string {
  return text
    .replace(/\[unk\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
