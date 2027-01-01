import { readFileSync, writeFileSync } from 'node:fs'
import { HUMAN_SKILLS } from '../src/engine/humanWeakness.ts'

const source = process.argv[2] ?? new URL('../calibration/refit.json', import.meta.url)
const batchPath = process.argv[3] ?? new URL('../calibration/batch.json', import.meta.url)
const fitted = JSON.parse(readFileSync(source, 'utf8'))
const batch = JSON.parse(readFileSync(batchPath, 'utf8'))
const profiles = Object.fromEntries(batch.table.filter((row) => row.profile).map((row) => [row.id, row.profile]))

const samples = fitted.table
  .filter((row) => row.profile || profiles[row.id])
  .map((row) => ({ id: row.id, elo: row.scaledElo, profile: row.profile ?? profiles[row.id] }))
  .filter((row) => row.profile)
  .sort((a, b) => a.elo - b.elo)

function lerp(a, b, t) {
  return a + (b - a) * t
}

function mix(left, right, t) {
  const skills = {}
  for (const skill of HUMAN_SKILLS) skills[skill] = +lerp(left.skills[skill], right.skills[skill], t).toFixed(4)
  return {
    skills,
    engineWeight: +lerp(left.engineWeight, right.engineWeight, t).toFixed(4),
    temperature: +Math.max(0, lerp(left.temperature, right.temperature, t)).toFixed(2),
    depth: Math.max(1, Math.round(lerp(left.depth, right.depth, t))),
    stockfishSkill: Math.max(0, Math.round(lerp(left.stockfishSkill, right.stockfishSkill, t))),
  }
}

function interpolate(target) {
  if (samples.length === 1) return samples[0].profile
  if (target <= samples[0].elo) {
    const left = samples[0]
    const right = samples[1]
    const span = right.elo - left.elo || 1
    return mix(left.profile, right.profile, (target - left.elo) / span)
  }
  if (target >= samples[samples.length - 1].elo) {
    const right = samples[samples.length - 1]
    const left = samples[samples.length - 2]
    const span = right.elo - left.elo || 1
    return mix(left.profile, right.profile, (target - left.elo) / span)
  }
  for (let i = 0; i < samples.length - 1; i++) {
    const left = samples[i]
    const right = samples[i + 1]
    if (target >= left.elo && target <= right.elo) {
      const span = right.elo - left.elo || 1
      return mix(left.profile, right.profile, (target - left.elo) / span)
    }
  }
  return samples[samples.length - 1].profile
}

const curve = []
for (let rating = 500; rating <= 1300; rating += 50) {
  curve.push({ rating, id: `r${rating}`, ...interpolate(rating) })
}

const report = {
  anchors: fitted.anchors,
  samples: samples.map((sample) => ({ id: sample.id, elo: sample.elo })),
  span: { low: samples[0]?.elo, high: samples[samples.length - 1]?.elo },
  curve,
}
writeFileSync(new URL('../calibration/curve.json', import.meta.url), JSON.stringify(report, null, 2))
console.log(JSON.stringify({ span: report.span, samples: report.samples, curve: curve.map((row) => ({ rating: row.rating, engineWeight: row.engineWeight, temperature: row.temperature, depth: row.depth })) }, null, 2))
