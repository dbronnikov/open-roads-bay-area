import { angle, lerp, type Handling } from '../drive.ts'
import { vehicles } from '../vehicles.ts'
import { gateDistance, ghostFileLimit, MAX_FILE_BYTES, MAX_RUN_MS, type Course } from './course.ts'

// Increment independently for physics / timing changes and file layout changes.
export const RULES_VERSION = 2
const format = 'mah-ghost-v1'
export { MAX_RUN_MS, MAX_FILE_BYTES, ghostFileLimit }

export interface RaceKey {
  segmentId: string
  courseVersion: number
  rulesVersion: number
  handling: Handling
}
export interface Score extends RaceKey {
  id: string
  carId: string
  timeMs: number
  splitsMs: number[] // cumulative, includes the finish
}
export interface GhostPose {
  x: number
  y: number
  z: number
  yaw: number
  tilt: number
  bank: number
}
export type Ghost = { score: Score; track: ArrayBuffer }

// Every sixth physics tick plus an exact final sample. Little-endian u32 ms,
// three i32 positions in mm and three i16 angles in 0.0001 radians.
const interval = 50,
  stride = 22
const recorded = new WeakSet<Ghost>()

export function recordedHere(ghost: Ghost) {
  return recorded.has(ghost)
}

export class Recorder {
  private data: DataView<ArrayBuffer>
  private maxRunMs: number
  private count = 0

  constructor(start: GhostPose, maxRunMs = MAX_RUN_MS) {
    this.maxRunMs = maxRunMs
    this.data = new DataView(new ArrayBuffer((Math.ceil(maxRunMs / interval) + 1) * stride))
    this.write(0, start)
  }

  private write(ms: number, p: GhostPose) {
    const offset = this.count++ * stride
    this.data.setUint32(offset, ms, true)
    this.data.setInt32(offset + 4, Math.round(p.x * 1000), true)
    this.data.setInt32(offset + 8, Math.round(p.y * 1000), true)
    this.data.setInt32(offset + 12, Math.round(p.z * 1000), true)
    this.data.setInt16(offset + 16, Math.round(angle(p.yaw) * 10000), true)
    this.data.setInt16(offset + 18, Math.round(p.tilt * 10000), true)
    this.data.setInt16(offset + 20, Math.round(p.bank * 10000), true)
  }

  step(elapsedMs: number, pose: GhostPose) {
    const ms = Math.round(elapsedMs)
    if (ms === this.count * interval && ms <= this.maxRunMs) this.write(ms, pose)
  }

  finish(key: RaceKey, carId: string, splitsMs: number[], pose: GhostPose): Ghost {
    const timeMs = splitsMs.at(-1)!
    // A finish just after a full sample can round down to its timestamp.
    if (timeMs === (this.count - 1) * interval) this.count--
    if (timeMs > this.maxRunMs || this.count !== Math.ceil(timeMs / interval))
      throw Error('Incomplete ghost recording.')
    this.write(timeMs, pose)
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join(
      '',
    )
    const { segmentId, courseVersion, rulesVersion, handling } = key
    const ghost = {
      score: { segmentId, courseVersion, rulesVersion, handling, carId, timeMs, splitsMs: [...splitsMs], id },
      track: this.data.buffer.slice(0, this.count * stride),
    }
    recorded.add(ghost)
    return ghost
  }
}

function read(data: DataView, offset: number): GhostPose {
  return {
    x: data.getInt32(offset + 4, true) / 1000,
    y: data.getInt32(offset + 8, true) / 1000,
    z: data.getInt32(offset + 12, true) / 1000,
    yaw: data.getInt16(offset + 16, true) / 10000,
    tilt: data.getInt16(offset + 18, true) / 10000,
    bank: data.getInt16(offset + 20, true) / 10000,
  }
}

// Only the visual model follows this track. Never feed these poses into Car.
export function sampleGhost(ghost: Ghost, elapsedMs: number): GhostPose | null {
  if (!(elapsedMs >= 0 && elapsedMs <= ghost.score.timeMs)) return null
  const data = new DataView(ghost.track)
  const offset = Math.floor(elapsedMs / interval) * stride
  const a = read(data, offset),
    start = data.getUint32(offset, true)
  if (elapsedMs === start) return a
  const b = read(data, offset + stride)
  const u = (elapsedMs - start) / (data.getUint32(offset + stride, true) - start)
  return {
    x: lerp(a.x, b.x, u),
    y: lerp(a.y, b.y, u),
    z: lerp(a.z, b.z, u),
    yaw: a.yaw + angle(b.yaw - a.yaw) * u,
    tilt: lerp(a.tilt, b.tilt, u),
    bank: lerp(a.bank, b.bank, u),
  }
}

function check(ok: boolean, message = 'Invalid ghost file.') {
  if (!ok) throw Error(message)
}

export function validScore(s: Score, maxRunMs = MAX_RUN_MS) {
  return (
    typeof s.id === 'string' &&
    vehicles.some((v) => v.id === s.carId) &&
    Number.isSafeInteger(s.timeMs) &&
    s.timeMs > 0 &&
    s.timeMs <= maxRunMs &&
    Array.isArray(s.splitsMs) &&
    s.splitsMs.at(-1) === s.timeMs &&
    s.splitsMs.every((t, i) => Number.isSafeInteger(t) && t > (s.splitsMs[i - 1] ?? 0))
  )
}

// Screens for damaged or incompatible playback. Poses cannot prove the
// player's inputs or the authenticity of a time.
export function validateGhost(ghost: Ghost, course: Course) {
  const { score, track } = ghost
  const maxRunMs = course?.maxRunMs ?? MAX_RUN_MS
  check(
    score.segmentId === course.id &&
      score.courseVersion === course.version &&
      score.rulesVersion === RULES_VERSION &&
      ['arcade', 'sim'].includes(score.handling),
  )
  check(validScore(score, maxRunMs) && score.splitsMs.length === course.gates.length, 'Invalid ghost times or car.')
  const topSpeed = vehicles.find((v) => v.id === score.carId)!.topSpeed
  const last = Math.ceil(score.timeMs / interval)
  check(track instanceof ArrayBuffer && track.byteLength === (last + 1) * stride, 'Incomplete ghost track.')
  const data = new DataView(track)
  let prev = { x: course.start.x, z: course.start.z, yaw: course.start.yaw },
    previousMs = 0
  for (let i = 0; i <= last; i++) {
    const ms = data.getUint32(i * stride, true),
      p = read(data, i * stride)
    check(ms === Math.min(i * interval, score.timeMs), 'Invalid ghost timestamps.')
    check(Math.abs(p.yaw) <= 3.1416 && Math.abs(p.tilt) <= 1.571 && Math.abs(p.bank) <= 1.571)
    check(course.contains(p.x, p.z, p.y, 0.002), 'Ghost leaves the course.')
    const distance = Math.hypot(p.x - prev.x, p.z - prev.z)
    if (!i) check(distance < 0.002 && Math.abs(angle(p.yaw - prev.yaw)) < 0.001, 'Wrong ghost start.')
    else check(distance <= (topSpeed * (ms - previousMs)) / 1000 + 0.25, 'Invalid ghost speed.')
    prev = p
    previousMs = ms
  }
  for (const [i, gate] of course.gates.entries()) {
    const ms = score.splitsMs[i]
    const point = sampleGhost(ghost, ms)!
    const before = sampleGhost(ghost, Math.max(0, ms - interval))!
    const after = sampleGhost(ghost, Math.min(score.timeMs, ms + interval))!
    // A 20 Hz chord may miss the exact 120 Hz crossing by a few cm.
    const tolerance = i === course.gates.length - 1 ? 0.002 : 0.25
    check(
      Math.abs(gateDistance(gate, point)) <= tolerance &&
        Math.hypot(point.x - gate.x, point.z - gate.z) <= gate.halfWidth + tolerance &&
        gateDistance(gate, before) <= 0.002 &&
        gateDistance(gate, after) >= -0.002,
      'Ghost missed a checkpoint.',
    )
  }
}

function base64(track: ArrayBuffer) {
  const bytes = new Uint8Array(track)
  let text = ''
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(text)
}

export function exportGhost({ score, track }: Ghost) {
  // Explicit allowlist. Local record IDs stay in IndexedDB.
  const { segmentId, courseVersion, rulesVersion, handling, carId, timeMs, splitsMs } = score
  const file = {
    format,
    segmentId,
    courseVersion,
    rulesVersion,
    handling,
    carId,
    timeMs,
    splitsMs,
    track: base64(track),
  }
  return new Blob([JSON.stringify(file)], { type: 'application/json' })
}

export async function importGhost(file: Blob, key: RaceKey, course: Course): Promise<Ghost> {
  const maxRunMs = course?.maxRunMs ?? MAX_RUN_MS
  const maxFileBytes = course?.maxFileBytes ?? ghostFileLimit(maxRunMs)
  check(file.size <= maxFileBytes, 'Ghost file exceeds ' + Math.round(maxFileBytes / 1000) + ' KB.')
  let obj
  try {
    obj = JSON.parse(await file.text())
  } catch {
    throw Error('Could not read a ghost file.')
  }
  check(obj?.format === format, 'Unsupported ghost format.')
  const { segmentId, courseVersion, rulesVersion, handling, carId, timeMs, splitsMs } = obj
  check(
    segmentId === key.segmentId &&
      courseVersion === key.courseVersion &&
      rulesVersion === key.rulesVersion &&
      handling === key.handling,
    'Ghost needs the same course, rules and handling.',
  )
  check(Object.keys(obj).length === 9 && typeof obj.track === 'string')
  let binary
  try {
    binary = atob(obj.track)
  } catch {
    throw Error('Invalid ghost track.')
  }
  check(btoa(binary) === obj.track)
  const ghost = {
    score: { segmentId, courseVersion, rulesVersion, handling, carId, timeMs, splitsMs, id: 'imported' },
    track: Uint8Array.from(binary, (c) => c.charCodeAt(0)).buffer,
  }
  validateGhost(ghost, course)
  return ghost
}
