export function isRandomTestGame(search: string): boolean {
  return new URLSearchParams(search.startsWith('?') ? search.slice(1) : search).get('randomTestGame') === 'true'
}

export function isE2eMode(search: string): boolean {
  return new URLSearchParams(search.startsWith('?') ? search.slice(1) : search).get('e2e') === '1'
}
