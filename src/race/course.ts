import type { Pose } from '../drive.ts'
import type { Point, Road, Streets, Terrain } from '../map.ts'

export const MAX_RUN_MS = 240_000
export const MAX_FILE_BYTES = 160_000

export function ghostFileLimit(maxRunMs: number): number {
  if (maxRunMs <= MAX_RUN_MS) return MAX_FILE_BYTES
  return Math.max(MAX_FILE_BYTES, Math.ceil(((Math.ceil(maxRunMs / 50) + 1) * 22) / 3) * 4 + 2048)
}

export type CourseDefinition = {
  id: string
  version: number
  name: string
  route: keyof Streets['routes']
  anchor: number // baked graph node ID
  offset: number // metres after that node
  checkpoints: readonly number[]
  length: number // centreline metres from grid to finish
  halfWidth: number
  maxRunMs?: number
  maxFileBytes?: number
}

export const calaveras: CourseDefinition = {
  id: 'calaveras-climb',
  version: 1,
  name: 'Calaveras Climb',
  route: 'hill',
  anchor: 65548748,
  offset: 24,
  checkpoints: [395, 760, 1120],
  length: 1450,
  halfWidth: 5.7, // 4.7 m of pavement plus one metre of shoulder
}

export type Gate = Pose & { s: number; y: number; halfWidth: number; road: Road }
export type Course = ReturnType<typeof makeCourse>

// Resolve the exact directed graph edges including the intermediate pavement
// vertices. A nearer road, parking aisle or different deck cannot substitute.
function bakedPath(map: Terrain, def: CourseDefinition) {
  const { routes, points, profiles } = map.data
  const path = routes[def.route]
  const start = path.findIndex((i) => points[i][3] === def.anchor)
  if (start === -1) throw Error('Course start is missing')
  const next = new Map(path.slice(start, -1).map((id, i) => [id, path[start + i + 1]]))
  const edges = new Map<number, Road>()
  for (const road of profiles) {
    const a = road.chain[0],
      b = road.chain.at(-1)!
    if (next.get(a) === b) edges.set(a, road)
    if (!road.dir && next.get(b) === a) edges.set(b, road)
  }
  return { path, start, edges }
}

type Path = ReturnType<typeof bakedPath>
export type Timing = Omit<CourseDefinition, 'route' | 'anchor'>

function trace(map: Terrain, def: Timing, { path, start, edges }: Path) {
  const { points } = map.data
  let s = -def.offset
  const legs = []
  for (let i = start; i < path.length - 1 && s < def.length + 45; i++) {
    const from = path[i],
      road = edges.get(from)
    if (!road) throw Error('Missing link on course')
    const chain = road.chain[0] === from ? road.chain : [...road.chain].reverse()
    for (let j = 1; j < chain.length; j++) {
      const [x, z] = points[chain[j - 1]],
        [bx, bz] = points[chain[j]]
      const l = Math.hypot(bx - x, bz - z)
      if (!l) continue
      legs.push({ x, z, road, s, end: s + l, tx: (bx - x) / l, tz: (bz - z) / l })
      s += l
    }
  }
  if (s < def.length + 45) throw Error('Missing course runout')
  return legs
}

export function makeCourse(map: Terrain, def = calaveras) {
  return courseOnPath(map, def, bakedPath(map, def))
}

export function courseOnPath(map: Terrain, def: Timing, path: Path) {
  const { id, version, name, length, halfWidth } = def
  const maxRunMs = def.maxRunMs ?? MAX_RUN_MS
  const maxFileBytes = def.maxFileBytes ?? ghostFileLimit(maxRunMs)
  const legs = trace(map, def, path)
  const timed = legs.filter((l) => l.end >= 0 && l.s <= length)
  const roads = new Set(timed.map((l) => l.road))
  const courseNodes = new Set<number>()
  for (const road of roads) for (const node of road.chain) courseNodes.add(node)
  function at(s: number): Gate {
    let lo = 0,
      hi = legs.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (legs[mid].end < s) lo = mid + 1
      else hi = mid
    }
    const l = legs[lo]
    const x = l.x + (s - l.s) * l.tx
    const z = l.z + (s - l.s) * l.tz
    return { s, x, z, y: map.roadHeight(x, z, l.road), yaw: Math.atan2(l.tx, -l.tz), halfWidth, road: l.road }
  }
  const start = at(0)
  const gates = [...def.checkpoints, length].map(at)
  const rise = gates.at(-1)!.y - start.y
  const point = (g: Gate): Point => [g.x, g.z, g.y]
  const between = (a: number, b: number) => [
    ...legs.filter((l) => l.s > a && l.s < b).map((l) => point(at(l.s))),
    point(at(b)),
  ]
  const points = [point(start), ...between(0, length)]
  const runout = between(length, length + 45)
  let low = Infinity,
    peak = -Infinity
  for (const [, , y] of points) {
    if (y < low) low = y
    if (y > peak) peak = y
  }

  const cellSize = 64
  const pad = Math.max(halfWidth + 8, 16)
  const cellKey = (cx: number, cz: number) => cx + 1_000_000 * cz
  const grid = new Map<number, typeof timed>()
  for (const l of timed) {
    const bx = l.x + (l.end - l.s) * l.tx,
      bz = l.z + (l.end - l.s) * l.tz
    const x0 = Math.floor((Math.min(l.x, bx) - pad) / cellSize)
    const x1 = Math.floor((Math.max(l.x, bx) + pad) / cellSize)
    const z0 = Math.floor((Math.min(l.z, bz) - pad) / cellSize)
    const z1 = Math.floor((Math.max(l.z, bz) + pad) / cellSize)
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const k = cellKey(cx, cz)
        let bucket = grid.get(k)
        if (!bucket) grid.set(k, (bucket = []))
        bucket.push(l)
      }
    }
  }
  function scan(list: typeof timed, x: number, z: number) {
    let best = Infinity,
      s = 0
    for (const l of list) {
      const dx = x - l.x,
        dz = z - l.z
      const t = Math.max(0, Math.min(l.end - l.s, dx * l.tx + dz * l.tz))
      const d2 = (dx - l.tx * t) ** 2 + (dz - l.tz * t) ** 2
      if (d2 < best) {
        best = d2
        s = l.s + t
      }
    }
    return { best, s }
  }
  function project(x: number, z: number) {
    const bucket = grid.get(cellKey(Math.floor(x / cellSize), Math.floor(z / cellSize)))
    let res = bucket ? scan(bucket, x, z) : { best: Infinity, s: 0 }
    if (res.best > pad * pad) res = scan(timed, x, z)
    return { s: res.s, d: Math.sqrt(res.best) }
  }
  function acceptsRoad(road: Road, s: number, d: number): boolean {
    if (roads.has(road)) return true
    if (road.parking) return false
    const expected = at(Math.max(0, Math.min(length, s))).road
    if (!!road.deck !== !!expected.deck || (road.layer ?? 0) !== (expected.layer ?? 0)) return false
    return (
      d <= Math.min(halfWidth, expected.width / 2) &&
      (courseNodes.has(road.chain[0]) || courseNodes.has(road.chain.at(-1)!))
    )
  }
  // File readers may reserve a small quantisation allowance. Never use a
  // pose's claimed elevation to select which road to compare it with.
  function contains(x: number, z: number, y?: number, epsilon = 0) {
    const { s, d } = project(x, z)
    if (!(s >= -0.5 - epsilon && s <= length + 1 + epsilon && d <= halfWidth + epsilon)) return false
    const road = at(s).road
    if (y !== undefined && !(Math.abs(y - map.roadHeight(x, z, road)) <= 0.5 + epsilon)) return false
    // One access lane touches the right shoulder. Allow only rounding at
    // the edge of the pavement when decoding a locally recorded pose.
    return d <= road.width / 2 + epsilon || roads.has(map.driveHit(x, z, road).seg.road)
  }
  return {
    id,
    version,
    name,
    length,
    rise,
    peak,
    low,
    maxRunMs,
    maxFileBytes,
    start,
    gates,
    halfWidth,
    points,
    runout,
    roads,
    at,
    project,
    acceptsRoad,
    contains,
  }
}

export function gateDistance(gate: Gate, p: Pick<Pose, 'x' | 'z'>) {
  return (p.x - gate.x) * Math.sin(gate.yaw) - (p.z - gate.z) * Math.cos(gate.yaw)
}

// Sweep the chassis centre, not the rendered bumper. The fraction is used
// for both the timing split and the final ghost pose.
export function crossing(gate: Gate, before: Pose, after: Pose) {
  const a = gateDistance(gate, before),
    b = gateDistance(gate, after)
  if (a >= 0 || b < 0 || !(b > a)) return
  const f = -a / (b - a)
  const dx = before.x + (after.x - before.x) * f - gate.x
  const dz = before.z + (after.z - before.z) * f - gate.z
  if (dx * dx + dz * dz <= gate.halfWidth ** 2) return f
}

export class CourseRun {
  private course: Course
  private previous: Pose
  private furthest = 0
  passed = 0
  progress = 0
  constructor(course: Course) {
    this.course = course
    this.previous = course.start
  }

  // Called once per 120 Hz physics tick. Separate from the frame clock.
  step(car: Pose, road: Road): { invalid?: string; fraction?: number } {
    const c = this.course
    const { x, z, yaw } = car
    const p = this.previous
    const gate = c.gates[this.passed]
    if (!gate || ![x, z, yaw].every(Number.isFinite)) return { invalid: 'Invalid position' }
    const { s, d } = c.project(x, z)
    if (!c.acceptsRoad(road, s, d)) return { invalid: 'Wrong road' }
    // Even the fastest car travels <0.74 m/tick. Include contact correction.
    if (Math.hypot(x - p.x, z - p.z) > 1.1) return { invalid: 'Position jump' }
    if (d > c.halfWidth) return { invalid: 'Left the course' }
    if (s < -0.5 || s < this.furthest - 3) return { invalid: 'Wrong way' }
    const prior = c.gates[this.passed - 1]
    if (prior && Math.abs(s - prior.s) <= 3 && crossing(prior, car, p) !== undefined)
      return { invalid: 'Wrong way through gate' }
    if (s > gate.s + 2) return { invalid: 'Missed checkpoint' }
    this.previous = { x, z, yaw }
    this.furthest = Math.max(this.furthest, s)
    this.progress = Math.max(0, Math.min(s, c.length))
    if (Math.abs(s - gate.s) > 3) return {}
    const fraction = crossing(gate, p, car)
    if (fraction === undefined) return {}
    if (Math.cos(yaw - gate.yaw) <= 0) return { invalid: 'Wrong way through gate' }
    this.passed++
    return { fraction }
  }
}
