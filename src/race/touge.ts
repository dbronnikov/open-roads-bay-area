import type * as T from 'three'
import { Car, angle, clamp, dt, lerp, type Controls, type Handling, type Pose } from '../drive.ts'
import type { Road, Terrain } from '../map.ts'
import { vehicles, type Vehicle } from '../vehicles.ts'
import { getCarDefinition, getPerfClass, type PerfClass } from '../cars/registry.ts'
import { crossing, type Course, type Gate } from './course.ts'
import type { GhostPose } from './records.ts'

export type TougeDifficulty = 'street' | 'touge' | 'ace'
export type TougeOutcome = 'win' | 'loss'
export type TougeReason = 'finish' | 'gap-out' | 'wrong-way' | 'interrupted'

export interface TougeTier {
  id: TougeDifficulty
  label: string
  pace: number
  pool: readonly Vehicle['id'][]
}

export const TOUGE_TIERS: Record<TougeDifficulty, TougeTier> = {
  street: { id: 'street', label: 'Street', pace: 0.82, pool: ['frs', 'miata', '135i'] },
  touge: { id: 'touge', label: 'Touge', pace: 0.93, pool: ['s2000', 'evo9', 'sti04', 'z3m'] },
  ace: { id: 'ace', label: 'Ace', pace: 1.0, pool: ['e46', 'nsx91', 'gt310', 'z06'] },
}

export const TOUGE_TIER_ORDER: readonly TougeDifficulty[] = ['street', 'touge', 'ace']

const TOUGE_COURSE_IDS = new Set([
  'calaveras-climb',
  'calaveras-downhill',
  'felter-switchbacks',
  'sierra-summit-descent',
  'sierra-vista-loop',
])

const WINS_KEY = 'mah-touge-wins-v1'

export interface TougeWinRecord {
  bestTier: TougeDifficulty
  bestMarginM: number
  bestTimeMs: number
  updatedAt: number
}

export interface TougeResult {
  courseId: string
  courseName: string
  difficulty: TougeDifficulty
  outcome: TougeOutcome
  reason: TougeReason
  elapsedMs: number
  gapM: number
  rivalCarId: Vehicle['id']
  playerCarId: Vehicle['id']
  priorBestTier?: TougeDifficulty
  upgraded?: boolean
}

export interface TougeGrid {
  player: Gate
  rival: Gate
  staggered: boolean
}

const tierRank = (tier: TougeDifficulty) => TOUGE_TIER_ORDER.indexOf(tier) + 1

export function isTougeCourse(course: Course): boolean {
  if (TOUGE_COURSE_IDS.has(course.id)) return true
  const ys = course.points.map((p) => p[2])
  const peak = Math.max(...ys)
  const low = Math.min(...ys)
  return Math.abs(course.rise) >= 35 || peak - low >= 80
}

export function gapOutLimit(course: Course): number {
  return course.length > 10_000 ? 400 : 150
}

function hashString(input: string): number {
  let h = 2166136261
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

const DIFFICULTY_PI_OFFSET: Record<TougeDifficulty, number> = {
  street: -35,
  touge: 0,
  ace: 45,
}

export const TIER_CLASSES: Record<TougeDifficulty, readonly PerfClass[]> = {
  street: ['D', 'C'],
  touge: ['B', 'A'],
  ace: ['A', 'S', 'X'],
}

function isUtilityArchetype(spec: Vehicle): boolean {
  const cats = getCarDefinition(spec.id)?.categories
  if (cats) {
    const isSport =
      cats.includes('sports') || cats.includes('supercar') || cats.includes('jdm') || cats.includes('euro')
    if (!isSport && (cats.includes('utility') || cats.includes('truck_suv'))) return true
  }
  return spec.height > 1.72 || spec.power < 110 || spec.length > 6.2 || spec.mass > 4200
}

/**
 * Picks a Performance-Class-matched rival from the entire registered fleet
 * (100-200+ cars ready) closest to the player's PI adjusted by tier difficulty,
 * while preserving archetype parity (e.g. kei/trucks match similar peers).
 */
export function pickClassMatchedRival(
  courseId: string,
  playerSpec: Vehicle,
  difficulty: TougeDifficulty,
): Vehicle {
  const playerRating = getPerfClass(playerSpec)
  const targetPi = Math.max(150, Math.min(999, playerRating.pi + DIFFICULTY_PI_OFFSET[difficulty]))
  const others = vehicles.filter((v) => v.id !== playerSpec.id)
  if (!others.length) return playerSpec

  const playerUtil = isUtilityArchetype(playerSpec)
  const peerPool = others.filter((v) => isUtilityArchetype(v) === playerUtil)
  const candidates = peerPool.length >= 3 ? peerPool : others

  // Prefer cars within ±60 PI of targetPi (widening to ±100, then top 5 nearest PI).
  const tight = candidates.filter((v) => Math.abs(getPerfClass(v).pi - targetPi) <= 60)
  const medium = tight.length >= 2 ? tight : candidates.filter((v) => Math.abs(getPerfClass(v).pi - targetPi) <= 100)
  const band =
    medium.length >= 2
      ? medium
      : [...candidates]
          .sort((a, b) => Math.abs(getPerfClass(a).pi - targetPi) - Math.abs(getPerfClass(b).pi - targetPi))
          .slice(0, Math.min(5, candidates.length))

  return band[hashString(`${courseId}:${difficulty}:${playerSpec.id}`) % band.length]
}

export function pickRival(courseId: string, playerCarId: string, difficulty: TougeDifficulty): Vehicle {
  const playerSpec = vehicles.find((v) => v.id === playerCarId)
  // For newly registered Wave 1 / Wave 2 cars outside the legacy 18-car pool,
  // auto-match by Performance Class / PI across the full 100+ car fleet.
  if (
    playerSpec &&
    !TOUGE_TIERS.street.pool.includes(playerCarId) &&
    !TOUGE_TIERS.touge.pool.includes(playerCarId) &&
    !TOUGE_TIERS.ace.pool.includes(playerCarId)
  ) {
    return pickClassMatchedRival(courseId, playerSpec, difficulty)
  }
  const pool = TOUGE_TIERS[difficulty].pool
  const candidates = pool.filter((id) => id !== playerCarId)
  const ids = candidates.length ? candidates : vehicles.filter((v) => v.id !== playerCarId).map((v) => v.id)
  const chosenId = ids[hashString(courseId + ':' + difficulty) % ids.length]
  return vehicles.find((v) => v.id === chosenId) ?? vehicles[0]
}

export function loadTougeWins(): Record<string, TougeWinRecord> {
  try {
    if (typeof localStorage === 'undefined') return {}
    const raw = localStorage.getItem(WINS_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return {}
    return parsed as Record<string, TougeWinRecord>
  } catch {
    return {}
  }
}

export function getTougeWin(courseId: string): TougeWinRecord | undefined {
  const rec = loadTougeWins()[courseId]
  if (!rec || !TOUGE_TIER_ORDER.includes(rec.bestTier)) return undefined
  return rec
}

export function recordTougeWin(
  courseId: string,
  difficulty: TougeDifficulty,
  marginM: number,
  timeMs: number,
): { record: TougeWinRecord; upgraded: boolean; priorBestTier?: TougeDifficulty } {
  const all = loadTougeWins()
  const prev = all[courseId]
  const validPrev = prev && TOUGE_TIER_ORDER.includes(prev.bestTier) ? prev : undefined
  const margin = Math.max(0, marginM)
  const betterTier = !validPrev || tierRank(difficulty) > tierRank(validPrev.bestTier)
  const sameTierBetterMargin =
    !!validPrev && tierRank(difficulty) === tierRank(validPrev.bestTier) && margin > validPrev.bestMarginM
  const record: TougeWinRecord = {
    bestTier: betterTier ? difficulty : validPrev!.bestTier,
    bestMarginM: betterTier
      ? margin
      : sameTierBetterMargin
        ? margin
        : validPrev!.bestMarginM,
    bestTimeMs: betterTier
      ? timeMs
      : validPrev
        ? Math.min(validPrev.bestTimeMs, timeMs)
        : timeMs,
    updatedAt: Date.now(),
  }
  all[courseId] = record
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(WINS_KEY, JSON.stringify(all))
  } catch {
    // Storage is optional.
  }
  return { record, upgraded: betterTier, priorBestTier: validPrev?.bestTier }
}

function shiftGate(map: Terrain, base: Gate, lateral: number): Gate {
  const rx = Math.cos(base.yaw)
  const rz = Math.sin(base.yaw)
  const x = base.x + rx * lateral
  const z = base.z + rz * lateral
  return {
    ...base,
    x,
    z,
    y: map.roadHeight(x, z, base.road),
  }
}

export function tougeGrid(map: Terrain, course: Course): TougeGrid {
  const wide = course.start.road.width >= 9.5
  if (wide) {
    return {
      player: shiftGate(map, course.start, -1.8),
      rival: shiftGate(map, course.start, 1.8),
      staggered: false,
    }
  }
  return {
    player: course.start,
    rival: course.at(Math.min(6, course.length * 0.25)),
    staggered: true,
  }
}

type Seg = {
  x0: number
  z0: number
  x1: number
  z1: number
  tx: number
  tz: number
  len: number
  start: number
  end: number
  grade: number
  curvature: number
  roadWidth: number
  limit: number
}

function pointAt(segs: Seg[], s: number): { x: number; z: number; seg: Seg } {
  const clamped = clamp(s, 0, segs.at(-1)!.end)
  let lo = 0
  let hi = segs.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (segs[mid].end < clamped) lo = mid + 1
    else hi = mid
  }
  const seg = segs[lo]
  const t = clamp(clamped - seg.start, 0, seg.len)
  return { x: seg.x0 + seg.tx * t, z: seg.z0 + seg.tz * t, seg }
}

export function tougeDriver(
  course: Course,
  car: Car,
  difficulty: TougeDifficulty,
  getPlayer: () => { s: number; d: number; speed: number },
) {
  const tier = TOUGE_TIERS[difficulty]
  const raw = [...course.points, ...course.runout]
  const pts = raw.filter((p, i) => !i || Math.hypot(p[0] - raw[i - 1][0], p[1] - raw[i - 1][1]) > 0.05)
  let s = 0
  const segs: Seg[] = []
  for (let i = 1; i < pts.length; i++) {
    const [x0, z0, y0] = pts[i - 1]
    const [x1, z1, y1] = pts[i]
    const len = Math.hypot(x1 - x0, z1 - z0)
    if (len < 0.05) continue
    const roadWidth = course.at(Math.min(s, course.length)).road.width
    segs.push({
      x0,
      z0,
      x1,
      z1,
      tx: (x1 - x0) / len,
      tz: (z1 - z0) / len,
      len,
      start: s,
      end: s + len,
      grade: (y1 - y0) / len,
      curvature: 0,
      roadWidth,
      limit: 25,
    })
    s += len
  }
  const totalLen = s
  const last = segs.length - 1

  // Blend chord curvature (~10 m window) and local vertex bend so gentle
  // OSM tessellation stays fast while tight hairpins trigger early braking.
  for (let i = 0; i < segs.length; i++) {
    const cur = segs[i]
    const midS = (cur.start + cur.end) / 2
    const pBack = pointAt(segs, midS - 10)
    const pFwd = pointAt(segs, midS + 10)
    const v1x = cur.x0 - pBack.x
    const v1z = cur.z0 - pBack.z
    const v2x = pFwd.x - cur.x1
    const v2z = pFwd.z - cur.z1
    const l1 = Math.hypot(v1x, v1z)
    const l2 = Math.hypot(v2x, v2z)
    let kChord = 0
    if (l1 > 1 && l2 > 1) {
      const dot = clamp((v1x * v2x + v1z * v2z) / (l1 * l2), -1, 1)
      const bend = Math.acos(dot)
      kChord = bend / Math.max(4, (l1 + l2) / 2 + cur.len * 0.5)
    }
    let kLocal = 0
    if (i < last) {
      const nxt = segs[i + 1]
      const dot = clamp(cur.tx * nxt.tx + cur.tz * nxt.tz, -1, 1)
      const bend = Math.acos(dot)
      kLocal = bend / Math.max(3, (cur.len + nxt.len) * 0.5)
    }
    // Narrow roads get a slight caution bias so rivals never clip shoulders.
    const widthFactor = cur.roadWidth < 7.5 ? 1.08 : 1.0
    cur.curvature = Math.max(kChord, kLocal * 0.72) * widthFactor
  }

  const gripLat = Math.min(11.6, Math.max(6.8, car.spec.grip * 0.76))
  const modeScale = car.handling === 'sim' ? 0.87 : 0.96
  const straightCap = Math.min(car.spec.topSpeed * 0.94, 36)
  for (let i = 0; i < segs.length; i++) {
    const seg = segs[i]
    const vCurve = Math.sqrt((gripLat * modeScale) / Math.max(seg.curvature, 1e-4))
    const rawLimit = Math.min(straightCap, vCurve)
    seg.limit = clamp(rawLimit * tier.pace, 5.2, straightCap * tier.pace)
  }

  // Slow gently only near the end of the post-finish runout so the rival
  // sprints full pace across course.length.
  segs[last].limit = Math.min(segs[last].limit, 10)

  // Grade-aware backward braking pass: downhill (grade < 0) reduces effective
  // deceleration, forcing earlier braking before switchbacks.
  for (let i = last - 1; i >= 0; i--) {
    const cur = segs[i]
    const nxt = segs[i + 1]
    const effBrake = Math.max(3.5, car.spec.brake * 0.56 * tier.pace + cur.grade * 9.81)
    const reachable = Math.sqrt(nxt.limit * nxt.limit + 2 * effBrake * cur.len)
    if (reachable < cur.limit) cur.limit = reachable
  }

  let index = 0
  let laneOffset = 0

  function seek(targetS: number) {
    const clamped = clamp(targetS, 0, totalLen)
    index = 0
    while (index < last && segs[index].end < clamped) index++
  }

  function next(rivalS: number, rivalD: number): Controls {
    while (index < last) {
      const a = segs[index]
      const b = segs[index + 1]
      if ((car.x - a.x1) * (a.tx + b.tx) + (car.z - a.z1) * (a.tz + b.tz) < 0) break
      index++
    }
    const cur = segs[index]
    const along = cur.start + clamp((car.x - cur.x0) * cur.tx + (car.z - cur.z0) * cur.tz, 0, cur.len)
    const v = car.speed

    // Dynamic lane-offset racing line: shift laterally to the open side when
    // racing within 18 m longitudinally of the player.
    const player = getPlayer()
    let desiredOffset = 0
    if (Math.abs(player.s - rivalS) < 18) {
      const maxShift = Math.min(1.45, cur.roadWidth * 0.28, Math.max(0.5, course.halfWidth - 1.35))
      desiredOffset = player.d <= rivalD ? maxShift : -maxShift
    }
    const maxStep = 1.6 * dt
    laneOffset += clamp(desiredOffset - laneOffset, -maxStep, maxStep)

    // Shorten lookahead slightly approaching sharp bends so the rival hugs the lane.
    let peakK = cur.curvature
    for (let j = index + 1; j <= last && segs[j].start < along + 24; j++) {
      if (segs[j].curvature > peakK) peakK = segs[j].curvature
    }
    const baseLook = clamp(5.0 + Math.abs(v) * 0.42, 5.0, 22.0)
    const lookDist = peakK > 0.03 ? Math.min(baseLook, 10.5) : baseLook
    const targetPt = pointAt(segs, along + lookDist)
    const rx = -targetPt.seg.tz
    const rz = targetPt.seg.tx
    const tx = targetPt.x + rx * laneOffset
    const tz = targetPt.z + rz * laneOffset

    const dx = tx - car.x
    const dz = tz - car.z
    const dist = Math.max(2.0, Math.hypot(dx, dz))
    const err = angle(Math.atan2(dx, -dz) - car.yaw - 0.08 * car.spin)
    const kPursuit = (2 * Math.sin(err)) / dist
    const steerAngle = Math.atan(car.spec.wheelbase * kPursuit)
    const range = Math.max(0.08, car.steeringRange(Math.abs(v)))
    const steer = clamp((steerAngle / range) * 1.15, -1, 1)

    const target = segs[Math.min(last, index)].limit
    const deltaV = target - v
    // Scale acceleration authority slightly by difficulty so tier pacing feels
    // distinct even on short sprints and straights.
    const throttleCap = Math.min(1, tier.pace * (difficulty === 'ace' ? 1.0 : 0.96))
    let gas = false
    let brake = false
    let throttle = 0
    let pressure = 0
    if (deltaV > 0.15) {
      gas = true
      throttle = clamp(0.35 + deltaV * 0.45, 0.2, 1) * throttleCap
    } else if (deltaV < -0.35) {
      brake = true
      pressure = clamp(-deltaV * 0.4, 0.22, 1)
    } else {
      gas = deltaV > -0.1
      throttle = 0.25 * throttleCap
    }
    return { steer, gas, brake, throttle, pressure, hand: false }
  }

  return { next, seek, segments: segs }
}

export class TougeBattle {
  readonly course: Course
  readonly difficulty: TougeDifficulty
  readonly rivalSpec: Vehicle
  readonly rival: Car
  readonly grid: TougeGrid
  readonly gapLimit: number
  readonly playerCarId: Vehicle['id']
  readonly handling: Handling
  private readonly driver: ReturnType<typeof tougeDriver>
  private readonly map: Terrain
  private rivalHitRoad: Road
  private rivalTilt = 0
  private rivalBank = 0
  private rivalProgress = 0
  private rivalD = 0
  private rivalOffSeconds = 0
  private playerProgress = 0
  private playerFurthest = 0
  private playerD = 0
  private playerSpeed = 0
  private prevPlayer: Pose
  private prevRival: Pose
  private ticks = 0
  private passed = 0
  private rivalPassed = 0
  staging = Math.round(3 / dt)
  finished?: TougeResult

  constructor(
    map: Terrain,
    course: Course,
    playerCar: Car,
    difficulty: TougeDifficulty,
    rivalSpecOverride?: Vehicle,
  ) {
    this.map = map
    this.course = course
    this.difficulty = difficulty
    this.playerCarId = playerCar.spec.id
    this.handling = playerCar.handling
    this.rivalSpec = rivalSpecOverride ?? pickRival(course.id, playerCar.spec.id, difficulty)
    this.gapLimit = gapOutLimit(course)
    this.grid = tougeGrid(map, course)

    this.rival = new Car(this.rivalSpec, playerCar.handling)
    this.rival.reset(this.grid.rival)
    this.rivalHitRoad = this.grid.rival.road

    const pProj = course.project(this.grid.player.x, this.grid.player.z)
    const rProj = course.project(this.grid.rival.x, this.grid.rival.z)
    this.playerProgress = this.playerFurthest = Math.max(0, pProj.s)
    this.playerD = this.signedOffset(this.grid.player, pProj.s)
    this.rivalProgress = Math.max(0, rProj.s)
    this.rivalD = this.signedOffset(this.grid.rival, rProj.s)
    this.prevPlayer = { x: this.grid.player.x, z: this.grid.player.z, yaw: this.grid.player.yaw }
    this.prevRival = { x: this.grid.rival.x, z: this.grid.rival.z, yaw: this.grid.rival.yaw }

    this.updateRivalAngles(1)
    this.driver = tougeDriver(course, this.rival, difficulty, () => ({
      s: this.playerProgress,
      d: this.playerD,
      speed: this.playerSpeed,
    }))
  }

  private signedOffset(p: Pose, s: number): number {
    const g = this.course.at(clamp(s, 0, this.course.length))
    return (p.x - g.x) * Math.cos(g.yaw) + (p.z - g.z) * Math.sin(g.yaw)
  }

  private updateRivalAngles(alpha: number) {
    const { wheelbase, track } = this.rival.spec
    const surface = (x: number, z: number) => this.map.roadHeight(x, z, this.rivalHitRoad)
    const slope = (x: number, z: number, dx: number, dz: number) =>
      surface(x + dx, z + dz) - surface(x - dx, z - dz)
    const dx = (Math.sin(this.rival.yaw) * wheelbase) / 2
    const dz = (-Math.cos(this.rival.yaw) * wheelbase) / 2
    const grade = slope(this.rival.x, this.rival.z, dx, dz) / wheelbase
    const side = track / wheelbase
    this.rivalTilt = lerp(this.rivalTilt, Math.atan(grade), alpha)
    this.rivalBank = lerp(
      this.rivalBank,
      Math.atan(slope(this.rival.x, this.rival.z, -dz * side, dx * side) / track),
      alpha,
    )
    return grade
  }

  get elapsed() {
    return this.ticks * dt * 1000
  }

  get gap() {
    return this.playerProgress - this.rivalProgress
  }

  get progress() {
    return clamp(this.playerProgress, 0, this.course.length)
  }

  get rivalS() {
    return this.rivalProgress
  }

  get gateIndex() {
    return this.passed
  }

  rivalPose(): GhostPose {
    return {
      x: this.rival.x,
      y: this.map.roadHeight(this.rival.x, this.rival.z, this.rivalHitRoad),
      z: this.rival.z,
      yaw: this.rival.yaw,
      tilt: this.rivalTilt,
      bank: this.rivalBank,
    }
  }

  before(playerCar: Car): 'hold' | 'drive' | string {
    if (playerCar.spec.id !== this.playerCarId || playerCar.handling !== this.handling)
      return 'The car or handling changed.'
    if (this.staging) {
      this.staging--
      return 'hold'
    }
    return 'drive'
  }

  step(playerCar: Car, _playerRoad: Road): { result?: TougeResult; invalid?: string } {
    if (this.finished) return { result: this.finished }

    // Advance rival physics at 120 Hz.
    let hit = this.map.driveHit(this.rival.x, this.rival.z, this.rivalHitRoad)
    this.rivalHitRoad = hit.seg.road
    const surface = (x: number, z: number) => this.map.roadHeight(x, z, this.rivalHitRoad)
    const { wheelbase } = this.rival.spec
    const rdx = (Math.sin(this.rival.yaw) * wheelbase) / 2
    const rdz = (-Math.cos(this.rival.yaw) * wheelbase) / 2
    const grade =
      (surface(this.rival.x + rdx, this.rival.z + rdz) -
        surface(this.rival.x - rdx, this.rival.z - rdz)) /
      wheelbase

    const input = this.driver.next(this.rivalProgress, this.rivalD)
    this.rival.step(input, clamp(hit.margin / 2, 0, 1), grade, surface)
    hit = this.map.driveHit(this.rival.x, this.rival.z, this.rivalHitRoad)
    this.rivalHitRoad = hit.seg.road
    this.updateRivalAngles(1 - Math.exp(-dt * 8))

    // Soft non-griefing contact cushion within 2.1 m: push only the rival gently sideways.
    const dx = this.rival.x - playerCar.x
    const dz = this.rival.z - playerCar.z
    const dist = Math.hypot(dx, dz)
    if (dist < 2.1) {
      const rx = Math.cos(this.rival.yaw)
      const rz = Math.sin(this.rival.yaw)
      const side = dx * rx + dz * rz >= 0 ? 1 : -1
      const push = Math.min(0.18, (2.1 - dist) * 0.35)
      this.rival.x += rx * side * push
      this.rival.z += rz * side * push
      // Avoid ghost-ramming through the player from directly behind.
      if (this.rivalProgress < this.playerProgress && this.rival.speed > playerCar.speed) {
        this.rival.speed = lerp(this.rival.speed, Math.max(0, playerCar.speed), 0.15)
      }
      hit = this.map.driveHit(this.rival.x, this.rival.z, this.rivalHitRoad)
      this.rivalHitRoad = hit.seg.road
    }

    // Rival safety net: smoothly realign if off-pavement > 4.5 m for > 1.5 s.
    if (hit.margin > 4.5) {
      this.rivalOffSeconds += dt
      if (this.rivalOffSeconds > 1.5) {
        const recoverS = clamp(this.rivalProgress - 6, 0, this.course.length)
        const gate = this.course.at(recoverS)
        this.rival.reset(gate)
        this.rival.speed = Math.min(8, Math.max(0, this.rival.speed * 0.4))
        this.rivalHitRoad = gate.road
        this.driver.seek(recoverS)
        this.rivalOffSeconds = 0
        this.updateRivalAngles(1)
      }
    } else {
      this.rivalOffSeconds = 0
    }

    // Update projections.
    const pProj = this.course.project(playerCar.x, playerCar.z)
    const rProj = this.course.project(this.rival.x, this.rival.z)
    this.playerSpeed = playerCar.speed
    this.playerProgress = Math.max(0, pProj.s)
    this.playerD = this.signedOffset(playerCar, pProj.s)
    this.rivalProgress = Math.max(0, rProj.s)
    this.rivalD = this.signedOffset(this.rival, rProj.s)

    if (this.playerProgress > this.playerFurthest) this.playerFurthest = this.playerProgress

    // Lenient rules: abort only on severe wrong-way (> 30 m).
    if (this.playerProgress < this.playerFurthest - 30) {
      return { invalid: 'Wrong way' }
    }

    // Checkpoint advancement for HUD display (lenient if brushed slightly wide).
    while (this.passed < this.course.gates.length - 1) {
      const g = this.course.gates[this.passed]
      if (this.playerProgress >= g.s) this.passed++
      else break
    }
    while (this.rivalPassed < this.course.gates.length - 1) {
      const g = this.course.gates[this.rivalPassed]
      if (this.rivalProgress >= g.s) this.rivalPassed++
      else break
    }

    const finishGate = this.course.gates.at(-1)!
    const playerCross =
      (this.playerProgress >= finishGate.s - 2 && crossing(finishGate, this.prevPlayer, playerCar) !== undefined) ||
      this.playerProgress >= finishGate.s + 0.5
    const rivalCross =
      (this.rivalProgress >= finishGate.s - 2 && crossing(finishGate, this.prevRival, this.rival) !== undefined) ||
      this.rivalProgress >= finishGate.s + 0.5

    this.prevPlayer = { x: playerCar.x, z: playerCar.z, yaw: playerCar.yaw }
    this.prevRival = { x: this.rival.x, z: this.rival.z, yaw: this.rival.yaw }

    const finalize = (outcome: TougeOutcome, reason: TougeReason, fraction = 0): TougeResult => {
      const elapsedMs = Math.round((this.ticks + fraction) * dt * 1000)
      const gapM = this.playerProgress - this.rivalProgress
      let upgraded: boolean | undefined
      let priorBestTier: TougeDifficulty | undefined
      if (outcome === 'win') {
        const saved = recordTougeWin(this.course.id, this.difficulty, gapM, elapsedMs)
        upgraded = saved.upgraded
        priorBestTier = saved.priorBestTier
      }
      const res: TougeResult = {
        courseId: this.course.id,
        courseName: this.course.name,
        difficulty: this.difficulty,
        outcome,
        reason,
        elapsedMs,
        gapM,
        rivalCarId: this.rivalSpec.id,
        playerCarId: this.playerCarId,
        upgraded,
        priorBestTier,
      }
      this.finished = res
      return res
    }

    if (playerCross || rivalCross) {
      if (playerCross && !rivalCross) return { result: finalize('win', 'finish', 0) }
      if (rivalCross && !playerCross) return { result: finalize('loss', 'finish', 0) }
      return { result: finalize(this.playerProgress >= this.rivalProgress ? 'win' : 'loss', 'finish', 0) }
    }

    // Gap-out knockout active after the first 150 m.
    if (Math.max(this.playerProgress, this.rivalProgress) >= 150) {
      const gap = this.playerProgress - this.rivalProgress
      if (gap >= this.gapLimit) return { result: finalize('win', 'gap-out') }
      if (-gap >= this.gapLimit) return { result: finalize('loss', 'gap-out') }
    }

    this.ticks++
    return {}
  }
}

export function tougeVisuals(scene: T.Scene, rivalSpec: Vehicle) {
  let disposed = false
  let model: { root: T.Group; update: (c: Car, y: number, pitch: number, roll: number) => void; dispose: () => void } | undefined
  void import('../roadster').then(
    async ({ isVehicleLoaded, makeModel, preloadVehicle }) => {
      if (disposed) return
      if (!isVehicleLoaded(rivalSpec)) await preloadVehicle(rivalSpec)
      if (disposed) return
      model = makeModel(rivalSpec)
      scene.add(model.root)
    },
    (err) => console.error('Failed to load Touge rival model', err),
  )
  return {
    draw(rival: Car, pose: GhostPose) {
      model?.update(rival, pose.y, pose.tilt, pose.bank)
    },
    dispose() {
      disposed = true
      model?.dispose()
      model = undefined
    },
  }
}
