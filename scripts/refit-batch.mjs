import { readFileSync, writeFileSync } from 'node:fs'

const batch = JSON.parse(readFileSync(new URL('../calibration/batch.json', import.meta.url), 'utf8'))
const players = batch.table.map((row) => ({ id: row.id }))
const games = [...batch.gamesLog]
// Dedicated anchor match: 1450 scored 0.833 over 24 games vs 1350.
for (let i = 0; i < 24; i++) {
  const strongWhite = i % 2 === 0
  const strongScore = i < 20 ? 1 : 0
  games.push({
    white: strongWhite ? 'sf1450' : 'sf1350',
    black: strongWhite ? 'sf1350' : 'sf1450',
    whiteScore: strongWhite ? strongScore : 1 - strongScore,
  })
}

function expectedScore(rating, opponent) {
  return 1 / (1 + 10 ** ((opponent - rating) / 400))
}

function fitElos(players, games) {
  const ratings = Object.fromEntries(players.map((player) => [player.id, 1000]))
  const priorGames = 0.25
  for (let iter = 0; iter < 80; iter++) {
    for (const player of players) {
      const prior = expectedScore(ratings[player.id], 1000)
      let actual = priorGames * 0.5
      let expected = priorGames * prior
      let weight = priorGames * prior * (1 - prior)
      for (const game of games) {
        if (game.white !== player.id && game.black !== player.id) continue
        const opponent = game.white === player.id ? game.black : game.white
        const score = game.white === player.id ? game.whiteScore : 1 - game.whiteScore
        const p = expectedScore(ratings[player.id], ratings[opponent])
        actual += score
        expected += p
        weight += p * (1 - p)
      }
      if (weight > 0) {
        const step = (actual - expected) / ((Math.LN10 / 400) * weight)
        ratings[player.id] += Math.max(-60, Math.min(60, step))
      }
    }
  }
  return ratings
}

const raw = fitElos(players, games)
const span = raw.sf1450 - raw.sf1350
const scale = span > 20 ? 100 / span : 1
const scaled = Object.fromEntries(
  Object.entries(raw).map(([id, rating]) => [id, 1350 + (rating - raw.sf1350) * scale]),
)
const table = batch.table.map((row) => ({
  id: row.id,
  games: row.games,
  score: row.score,
  rawElo: +raw[row.id].toFixed(1),
  scaledElo: +scaled[row.id].toFixed(1),
}))
const report = { anchors: { raw1350: raw.sf1350, raw1450: raw.sf1450, span, scale }, table }
writeFileSync(new URL('../calibration/refit.json', import.meta.url), JSON.stringify(report, null, 2))
console.log(JSON.stringify(report, null, 2))
