import model from './course.json' with { type: 'json' }
import { calaveras, gateDistance, type Course } from '../src/race/course.ts'
import { importGhost, RULES_VERSION, sampleGhost, type Ghost } from '../src/race/ghost.ts'
import { vehicles } from '../src/vehicles.ts'

if (model.id !== calaveras.id || model.version !== calaveras.version || model.rulesVersion !== RULES_VERSION)
  throw Error('Rebuild leaderboard/course.json for the current rules')

export const rulesKey = { segmentId: model.id, courseVersion: model.version, rulesVersion: RULES_VERSION }

const cell = (a: number) => Math.floor(a / 16)
const key = (x: number, z: number) => x + 1_000_000 * z
const epsilon = 0.002 // millimetre file precision
const radius = model.halfWidth + epsilon
const square = (x: number) => x * x

type Leg = {
  x: number; z: number; y: number; dx: number; dz: number; dy: number
  s: number; length: number; min: number; max: number
}

// Index the narrow strip once per worker instance. Never scan the entire
// centreline for each of the possible 4,801 samples in a request.
function indexRoute() {
  const bins = new Map<number, Leg[]>()
  let s = 0
  for (let i = 1; i < model.points.length; i++) {
    const [x, z, y] = model.points[i - 1], [bx, bz, by] = model.points[i]
    const length = Math.hypot(bx - x, bz - z)
    const leg = {
      x, z, y, dx: (bx - x) / length, dz: (bz - z) / length, dy: (by - y) / length, s, length,
      min: i === 1 ? -Infinity : 0, max: i === model.points.length - 1 ? Infinity : length,
    }
    for (let a = cell(Math.min(x, bx) - radius); a <= cell(Math.max(x, bx) + radius); a++) {
      for (let b = cell(Math.min(z, bz) - radius); b <= cell(Math.max(z, bz) + radius); b++) {
        const k = key(a, b)
        if (!bins.has(k)) bins.set(k, [])
        bins.get(k)!.push(leg)
      }
    }
    s += length
  }
  return bins
}
const bins = indexRoute()

function progress(x: number, z: number, y: number) {
  const nearby = bins.get(key(cell(x), cell(z)))
  if (!nearby) return
  let best = Infinity, s = 0, height = 0
  for (const leg of nearby) {
    const u = x - leg.x, v = z - leg.z
    const t = Math.max(leg.min, Math.min(leg.max, u * leg.dx + v * leg.dz))
    const d2 = square(u - t * leg.dx) + square(v - t * leg.dz)
    if (d2 < best) {
      best = d2
      s = leg.s + t
      height = leg.y + t * leg.dy
    }
  }
  if (best > radius * radius || s < -0.5 - epsilon || s > model.length + 1 + epsilon || Math.abs(y - height) > 0.2)
    return
  if (best > square(model.pavement + epsilon)) {
    for (const [ax, az, bx, bz] of model.access) {
      const dx = bx - ax, dz = bz - az
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)))
      if (Math.hypot(x - ax - t * dx, z - az - t * dz) + epsilon < Math.sqrt(best)) return
    }
  }
  return s
}

// These checks screen unverified submissions. They cannot establish who
// drove a track, infer inputs or reproduce the authoritative 120 Hz run.
export async function validate(file: Blob, handling: 'arcade' | 'sim'): Promise<Ghost> {
  const positions: number[] = []
  // importGhost reads only id, version, start, gates and contains. Its Course
  // type also describes rendering and road objects that stay in the game.
  const course = {
    ...model,
    contains(x: number, z: number, y: number) {
      const s = progress(x, z, y)
      if (s === undefined) return false
      positions.push(s)
      return true
    },
  } as unknown as Course
  const ghost = await importGhost(file, { ...rulesKey, handling }, course)
  const { score, track } = ghost
  const { topSpeed, localOnly } = vehicles.find(v => v.id === score.carId)!
  if (localOnly) throw Error('Local times only.')
  const { gates, start } = course
  let previousMs = 0, from = start
  for (const [i, gate] of gates.entries()) {
    const ms = score.splitsMs[i]
    const minimum = Math.hypot(gate.x - from.x, gate.z - from.z) - gate.halfWidth - (i ? from.halfWidth : 0)
    if (minimum > topSpeed * (ms - previousMs + 2) / 1000) throw Error('Impossible split.')
    if (Math.cos(sampleGhost(ghost, ms)!.yaw - gate.yaw) < -0.02) throw Error('Wrong gate direction.')
    from = gate
    previousMs = ms
  }

  // The shared decoder has already checked the exact v1 cadence and stride.
  // Reuse those projections here, with all mutable state scoped to this POST.
  const data = new DataView(track), stride = 22
  if (positions.length * stride !== track.byteLength) throw Error('Unsupported track layout.')
  let peak = 0, passed = 0
  for (let i = 0; i < positions.length; i++) {
    const index = i * stride, ms = data.getUint32(index, true), s = positions[i]
    const x = data.getInt32(index + 4, true) / 1000, z = data.getInt32(index + 12, true) / 1000
    if (s < peak - 3.01) throw Error('Wrong way.')
    peak = Math.max(peak, s)
    if (ms <= 3000) {
      // Generous upper bound for launch from rest at 16 m/s², including
      // semi-implicit integration, height variation and contact correction.
      const t = ms / 1000
      if (Math.hypot(x - start.x, z - start.z) > 8 * t * (t + 1 / 120) + 0.25) throw Error('Impossible launch.')
    }
    if (i >= 20) {
      // Bound sustained speed too. Per-sample contact allowance must not accumulate.
      const j = index - 20 * stride
      const span = ms - data.getUint32(j, true)
      const distance = Math.hypot(x - data.getInt32(j + 4, true) / 1000, z - data.getInt32(j + 12, true) / 1000)
      if (distance > topSpeed * span / 1000 + 0.25) throw Error('Impossible speed.')
    }
    if (ms >= score.splitsMs[passed]) passed++
    const prior = gates[passed - 1], next = gates[passed]
    if (prior && ms > score.splitsMs[passed - 1] + 1 && Math.abs(s - prior.s) < 3 &&
        gateDistance(prior, { x, z }) < -epsilon) throw Error('Reversed through a gate.')
    if (next && ms < score.splitsMs[passed] - 1 &&
        (s > next.s + 2 || (Math.abs(s - next.s) < 3 && gateDistance(next, { x, z }) > epsilon)))
      throw Error('Missed checkpoint.')
  }
  return ghost
}
