import * as T from 'three'
import type { Car } from './drive'
import { clamp, lerp } from './drive.ts'
import { bucket, projection, STRIDE, type Road, type Segment, type Terrain } from './map.ts'
import {
  BAY_AREA_FLEET,
  BAY_AREA_HOTSPOTS,
  pickFleetVehicle,
  type FleetBrand,
} from './bayAreaFleet.ts'
import { models, vehicle, finishes, getTrafficMeshOverride } from './parkingProps.ts'
import { lookdevUniforms } from './lookdev.ts'

export type TrafficDensity = 'off' | 'light' | 'normal' | 'heavy'

export type TrafficOptions = {
  density?: TrafficDensity
  suppressCanyon?: boolean
}

export type TrafficStats = {
  density: TrafficDensity
  freewayActive: number
  arterialActive: number
  canyonActive: number
  laneChanges: number
  yields: number
  avoiding: number
}

export type FleetVehicleSample = {
  corridor: 'freeway' | 'arterial' | 'canyon'
  modelId: string
  brand: FleetBrand
  roadName: string
  roadRef: string
  x: number
  z: number
  nearRivianHub: boolean
}

const DENSITY_BIT: Record<TrafficDensity, number> = {
  off: 0,
  light: 1,
  normal: 2,
  heavy: 4,
}

const FREEWAY_CRUISES = [29.2, 26.6, 23.8] as const
const LANE_WIDTH = 3.6
const LANE_CHANGE_RATE = 2.2
const YIELD_MAX_FREEWAY = 0.75
const SAFETY_REAR = 18
const SAFETY_FRONT = 30
const CROSS_LANE_WIDTH = 2.55

const laneCenterOffset = (laneIndex: number) => (laneIndex - 1) * LANE_WIDTH

function pickTierIndices(total: number, count: number): Set<number> {
  const s = new Set<number>()
  if (count <= 0) return s
  if (count >= total) {
    for (let i = 0; i < total; i++) s.add(i)
    return s
  }
  for (let j = 0; j < count; j++) s.add(Math.floor((j * total) / count))
  return s
}

function wrapDelta(from: number, to: number, length: number) {
  let d = to - from
  if (d > length * 0.5) d -= length
  else if (d < -length * 0.5) d += length
  return d
}

function wrapAngle(a: number) {
  while (a > Math.PI) a -= Math.PI * 2
  while (a < -Math.PI) a += Math.PI * 2
  return a
}

// Streamed terrain pages may not be resident yet at startup or right after a
// fast jump. Safely probe roadHeight without throwing on unloaded tiles.
function tryRoadHeight(map: Terrain, x: number, z: number, road: Road): number {
  try {
    return map.roadHeight(x, z, road)
  } catch {
    return NaN
  }
}

type Driver = {
  model: number
  color: T.Color
  homeLane: number
  laneIndex: number
  targetLane: number
  latOffset: number
  latVel: number
  yieldOffset: number
  laneCooldown: number
  signal: -1 | 0 | 1
  avoiding: boolean
  yielding: boolean
  start: number
  at: number
  cruise: number
  speed: number
  braking: boolean
  phase: number
  glareWeight: number
  tiers: number
}

type Row = {
  x: number
  z: number
  rx: number
  rz: number
  offset: number
  heading: number
  road: Road
}

type Route = {
  rows: Row[]
  length: number
  drivers: Driver[]
  activeScratch: Driver[]
}

type ArterialRow = {
  x: number
  z: number
  rx: number
  rz: number
  heading: number
  road: Road
  width: number
  undividedOffset: number
  dividedHalfSpan: number
  dividedMix: number // 1 on divided one-way carriageway, 0 on undivided two-way street
  targetSpeed: number
  y: number
}

type ArterialDriver = {
  model: number
  color: T.Color
  laneSide: -1 | 1
  start: number
  at: number
  speed: number
  cruise: number
  yieldOffset: number
  braking: boolean
  yielding: boolean
  signal: -1 | 0 | 1
  phase: number
  glareWeight: number
  tiers: number
}

type ArterialRoute = {
  name: string
  rows: ArterialRow[]
  step: number
  length: number
  drivers: ArterialDriver[]
  buckets: Map<number, number[]>
  activeScratch: ArterialDriver[]
}

type CanyonRow = {
  x: number
  z: number
  rx: number
  rz: number
  heading: number
  road: Road
  width: number
  laneOffset: number
  targetSpeed: number
  y: number
  dirClearance: number
}

type CanyonDriver = {
  model: number
  color: T.Color
  start: number
  at: number
  speed: number
  baseSpeed: number
  yieldOffset: number
  braking: boolean
  avoiding: boolean
  yielding: boolean
  signal: -1 | 0 | 1
  phase: number
  glareWeight: number
  tiers: number
}

type CanyonRoute = {
  dir: 1 | -1
  rows: CanyonRow[]
  step: number
  length: number
  drivers: CanyonDriver[]
  buckets: Map<number, number[]>
  activeScratch: CanyonDriver[]
}

// Follow actual shared graph vertices through the changes in OSM way, bridge
// and lane count. A ramp or the opposite carriageway never continues a path.
function routes(map: Terrain) {
  const main = map.segments.filter((s) => s.road.freeway === 'main')
  const next = new Map(main.map((s) => [s.a, s]))
  const byRoad = new Map<Road, Route>()
  const paths: Route[] = []
  let seed = 237680880
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  for (const start of main) {
    if (start.road.station !== 0 || start.at !== 0) continue
    const chain: Segment[] = []
    let length = 0
    for (let s: Segment | undefined = start; s && next.delete(s.a); s = next.get(s.b)) {
      chain.push(s)
      length += s.l
    }
    // Filter out the sub-degree corners at map vertices. Use three through
    // lanes, sliding half a lane over ~60 m when the road gains a lane.
    const count = Math.ceil(length / 4)
    let k = 0,
      from = 0
    const samples = Array.from({ length: count + 1 }, (_, i) => {
      const d = (i / count) * length
      while (k + 1 < chain.length && from + chain[k].l < d) from += chain[k++].l
      const s = chain[k],
        t = (d - from) / s.l
      const shift = s.clover ? lerp(s.clover[0].shift, s.clover[1].shift, t) : 0
      return { x: s.a[0] + t * s.dx, z: s.a[1] + t * s.dz, road: s.road, shift }
    })
    const samplePt = (i: number) => samples[clamp(i, 0, count)]
    const rows: Row[] = samples.map(({ road }, i) => {
      let x = 0,
        z = 0,
        offset = 0
      for (let j = -8; j <= 8; ++j) {
        const point = samplePt(i + j)
        offset += ((point.shift + (point.road.lanes % 2 === 0 ? 1.8 : 0)) * (9 - Math.abs(j))) / 81
        const w = Math.max(0, 3 - Math.abs(j)) / 9
        x += w * point.x
        z += w * point.z
      }
      const a = samplePt(i - 3),
        b = samplePt(i + 3)
      const d = Math.hypot(b.x - a.x, b.z - a.z) || 1
      return {
        x,
        z,
        rx: (a.z - b.z) / d,
        rz: (b.x - a.x) / d,
        offset,
        heading: Math.atan2(b.x - a.x, a.z - b.z),
        road,
      }
    })
    const drivers: Driver[] = []
    FREEWAY_CRUISES.forEach((baseCruise, index) => {
      const nNormal = Math.max(2, Math.round(length / (index === 1 ? 149 : 179)))
      const nHeavy = Math.max(3, Math.round(nNormal * 1.75))
      const nLight = Math.max(1, Math.round(nNormal * 0.4))
      const lightSet = pickTierIndices(nHeavy, nLight)
      const normalSet = pickTierIndices(nHeavy, nNormal)
      const phase = random()
      const laneOff = laneCenterOffset(index)
      for (let i = 0; i < nHeavy; i++) {
        const st = (((i + phase + random() * 0.38) / nHeavy) * length) % length
        const rowIdx = clamp(Math.floor((st / Math.max(1, length)) * (rows.length - 1)), 0, rows.length - 1)
        const spawnRow = rows[rowIdx]
        const picked = pickFleetVehicle(random(), random(), {
          x: spawnRow.x,
          z: spawnRow.z,
          roadType: 'freeway',
          roadName: spawnRow.road.name,
          roadRef: spawnRow.road.ref,
          laneIndex: index,
        })
        const cruise = clamp(baseCruise * picked.spec.cruiseBias, 21.5, 31.5)
        const color = new T.Color(picked.color)
        let tiers = DENSITY_BIT.heavy
        if (normalSet.has(i)) tiers |= DENSITY_BIT.normal
        if (lightSet.has(i)) tiers |= DENSITY_BIT.light
        drivers.push({
          model: picked.index,
          color,
          homeLane: index,
          laneIndex: index,
          targetLane: index,
          latOffset: laneOff,
          latVel: 0,
          yieldOffset: 0,
          laneCooldown: 0,
          signal: 0,
          avoiding: false,
          yielding: false,
          start: st,
          at: st,
          cruise,
          speed: cruise,
          braking: false,
          phase: random(),
          glareWeight: 0.78 + random() * 0.24,
          tiers,
        })
      }
    })
    const route: Route = { rows, length, drivers, activeScratch: [] }
    for (const s of chain) byRoad.set(s.road, route)
    paths.push(route)
  }
  return { paths, byRoad }
}

// Primary Milpitas arterial corridors for authentic city street traffic
// (especially Yosemite Dr & S Milpitas Blvd around 755 Yosemite Dr Rivian Service Center,
// plus Montague Expy, Calaveras Blvd, Great Mall Pkwy, and N Milpitas Blvd).
type ArterialCorridorSpec = {
  label: string
  names: readonly string[]
  speed: number // nominal cruise speed in m/s
  spacing: number // nominal normal-density vehicle spacing in metres
  maxChains: number
  minLength: number
}

const ARTERIAL_CORRIDORS: readonly ArterialCorridorSpec[] = [
  {
    label: 'Yosemite Drive',
    names: ['Yosemite Drive'],
    speed: 13.0,
    spacing: 115, // Elevated visibility past 755 Yosemite Dr Rivian Service + Demo Center
    maxChains: 2,
    minLength: 900,
  },
  {
    label: 'South Milpitas Boulevard',
    names: ['South Milpitas Boulevard'],
    speed: 15.0,
    spacing: 165,
    maxChains: 2,
    minLength: 900,
  },
  {
    label: 'Montague Expressway',
    names: ['Montague Expressway'],
    speed: 19.5,
    spacing: 175,
    maxChains: 2,
    minLength: 1000,
  },
  {
    label: 'Calaveras Boulevard',
    names: ['East Calaveras Boulevard', 'West Calaveras Boulevard'],
    speed: 16.0,
    spacing: 180,
    maxChains: 3,
    minLength: 900,
  },
  {
    label: 'Great Mall Parkway',
    names: ['Great Mall Parkway'],
    speed: 15.5,
    spacing: 160,
    maxChains: 2,
    minLength: 800,
  },
  {
    label: 'North Milpitas Boulevard',
    names: ['North Milpitas Boulevard'],
    speed: 15.5,
    spacing: 195,
    maxChains: 2,
    minLength: 1000,
  },
]

function buildArterialRoutes(map: Terrain): ArterialRoute[] {
  const pts = map.data.points
  const out: ArterialRoute[] = []
  let seed = 741852963
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296

  for (const spec of ARTERIAL_CORRIDORS) {
    const nameSet = new Set(spec.names)
    const roads = map.data.profiles.filter((r) => !r.parking && !r.freeway && nameSet.has(r.name))
    if (roads.length === 0) continue

    type DirEdge = { key: string; road: Road; chain: number[]; len: number }
    const edges: DirEdge[] = []
    const calcLen = (chain: number[]) => {
      let l = 0
      for (let i = 0; i < chain.length - 1; i++) {
        const a = pts[chain[i]],
          b = pts[chain[i + 1]]
        l += Math.hypot(b[0] - a[0], b[1] - a[1])
      }
      return l
    }
    const edgeDir = (chain: number[], atEnd: boolean): [number, number] => {
      const a = pts[atEnd ? chain[chain.length - 2] : chain[0]]
      const b = pts[atEnd ? chain[chain.length - 1] : chain[1]]
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]
    }
    for (const r of roads) {
      if (r.chain.length < 2) continue
      const fwdLen = calcLen(r.chain)
      if (fwdLen < 0.5) continue
      edges.push({ key: `${r.way}:${r.chain[0]}:${r.chain[r.chain.length - 1]}`, road: r, chain: r.chain, len: fwdLen })
      if (!r.dir) {
        const rev = [...r.chain].reverse()
        edges.push({ key: `${r.way}:${rev[0]}:${rev[rev.length - 1]}`, road: r, chain: rev, len: fwdLen })
      }
    }

    const outMap = new Map<number, DirEdge[]>()
    const inDeg = new Map<number, number>()
    for (const e of edges) {
      const a = e.chain[0],
        b = e.chain[e.chain.length - 1]
      let arr = outMap.get(a)
      if (!arr) outMap.set(a, (arr = []))
      arr.push(e)
      inDeg.set(b, (inDeg.get(b) ?? 0) + 1)
    }

    // Start tracing from lowest in-degree endpoints so we recover full corridors.
    edges.sort((u, v) => (inDeg.get(u.chain[0]) ?? 0) - (inDeg.get(v.chain[0]) ?? 0))
    const used = new Set<string>()
    const traced: { list: DirEdge[]; totalLen: number }[] = []

    for (const start of edges) {
      if (used.has(start.key)) continue
      const list = [start]
      used.add(start.key)
      let totalLen = start.len
      let cur = start
      while (true) {
        const endNode = cur.chain[cur.chain.length - 1]
        const [dx, dz] = edgeDir(cur.chain, true)
        const cands = (outMap.get(endNode) ?? []).filter(
          (e) => !used.has(e.key) && e.chain[e.chain.length - 1] !== cur.chain[0],
        )
        let best: DirEdge | null = null
        let bestDot = 0.55
        for (const c of cands) {
          const [nx, nz] = edgeDir(c.chain, false)
          const dot = dx * nx + dz * nz
          if (dot > bestDot) {
            bestDot = dot
            best = c
          }
        }
        if (!best) break
        used.add(best.key)
        list.push(best)
        totalLen += best.len
        cur = best
      }
      if (totalLen >= spec.minLength) traced.push({ list, totalLen })
    }

    traced.sort((a, b) => b.totalLen - a.totalLen)
    for (const { list, totalLen } of traced.slice(0, spec.maxChains)) {
      const verts: { x: number; z: number; road: Road }[] = []
      for (let eIdx = 0; eIdx < list.length; eIdx++) {
        const e = list[eIdx]
        const startJ = eIdx === 0 ? 0 : 1
        for (let j = startJ; j < e.chain.length; j++) {
          const p = pts[e.chain[j]]
          verts.push({ x: p[0], z: p[1], road: e.road })
        }
      }
      if (verts.length < 6) continue

      const cum: number[] = [0]
      for (let i = 1; i < verts.length; i++) {
        cum.push(cum[i - 1] + Math.hypot(verts[i].x - verts[i - 1].x, verts[i].z - verts[i - 1].z))
      }
      const length = cum[verts.length - 1]
      if (length < spec.minLength) continue

      const step = 5
      const count = Math.max(20, Math.round(length / step))
      const exactStep = length / count
      const raw: { x: number; z: number; road: Road }[] = []
      let k = 0
      for (let i = 0; i <= count; i++) {
        const s = i * exactStep
        while (k + 1 < verts.length - 1 && cum[k + 1] < s) k++
        const segLen = Math.max(1e-4, cum[k + 1] - cum[k])
        const t = clamp((s - cum[k]) / segLen, 0, 1)
        raw.push({
          x: lerp(verts[k].x, verts[k + 1].x, t),
          z: lerp(verts[k].z, verts[k + 1].z, t),
          road: t < 0.5 ? verts[k].road : verts[k + 1].road,
        })
      }
      const atRaw = (idx: number) => raw[clamp(idx, 0, count)]
      const smooth = raw.map((r, i) => {
        const p0 = atRaw(i - 1),
          p2 = atRaw(i + 1)
        const x = i === 0 || i === count ? r.x : p0.x * 0.2 + r.x * 0.6 + p2.x * 0.2
        const z = i === 0 || i === count ? r.z : p0.z * 0.2 + r.z * 0.6 + p2.z * 0.2
        return { x, z, road: r.road, y: NaN }
      })
      const atSm = (idx: number) => smooth[clamp(idx, 0, count)]
      const headings = smooth.map((_, i) => {
        const a = atSm(i - 1),
          b = atSm(i + 1)
        return Math.atan2(b.x - a.x, a.z - b.z)
      })

      // Smooth lane offsets over ±4 rows so divided <-> undivided transitions glide seamlessly.
      const rows: ArterialRow[] = smooth.map((p, i) => {
        const a = atSm(i - 1),
          b = atSm(i + 1)
        const d = Math.hypot(b.x - a.x, b.z - a.z) || 1
        const hPrev = headings[clamp(i - 2, 0, count)]
        const hNext = headings[clamp(i + 2, 0, count)]
        const curvature = Math.abs(wrapAngle(hNext - hPrev)) / (4 * exactStep)
        const vCurve = Math.sqrt(3.8 / Math.max(curvature, 0.002))
        const targetSpeed = clamp(Math.min(spec.speed, vCurve), 7.5, spec.speed)

        let divSum = 0,
          undivSum = 0,
          spanSum = 0,
          wSum = 0
        for (let j = -4; j <= 4; j++) {
          const rj = atSm(i + j).road
          const wt = 5 - Math.abs(j)
          wSum += wt
          const isDiv = rj.dir ? 1 : 0
          divSum += isDiv * wt
          undivSum += clamp(rj.width * 0.24, 1.8, 2.75) * wt
          spanSum += (rj.width >= 9.5 ? 1.7 : 1.45) * wt
        }
        return {
          x: p.x,
          z: p.z,
          rx: (a.z - b.z) / d,
          rz: (b.x - a.x) / d,
          heading: headings[i],
          road: p.road,
          width: p.road.width,
          undividedOffset: undivSum / wSum,
          dividedHalfSpan: spanSum / wSum,
          dividedMix: divSum / wSum,
          targetSpeed,
          y: p.y,
        }
      })

      const buckets = new Map<number, number[]>()
      for (let i = 0; i < rows.length; i++) {
        const key = bucket(rows[i].x, rows[i].z)
        let arr = buckets.get(key)
        if (!arr) buckets.set(key, (arr = []))
        arr.push(i)
      }

      const nNormal = Math.max(4, Math.round(length / spec.spacing))
      const nHeavy = Math.max(6, Math.round(nNormal * 1.65))
      const nLight = Math.max(2, Math.round(nNormal * 0.45))
      const lightSet = pickTierIndices(nHeavy, nLight)
      const normalSet = pickTierIndices(nHeavy, nNormal)
      const phase = random()
      const drivers: ArterialDriver[] = []
      for (let i = 0; i < nHeavy; i++) {
        const st = (((i + phase + random() * 0.32) / nHeavy) * length) % length
        const rowIdx = clamp(Math.floor((st / length) * (rows.length - 1)), 0, rows.length - 1)
        const spawnRow = rows[rowIdx]
        const picked = pickFleetVehicle(random(), random(), {
          x: spawnRow.x,
          z: spawnRow.z,
          roadType: 'arterial',
          roadName: spawnRow.road.name,
          roadRef: spawnRow.road.ref,
        })
        // VTA transit buses & heavy commercial box trucks stay cleanly in the right-hand curb lane!
        const laneSide: -1 | 1 =
          picked.spec.id === 'vta_bus' || picked.spec.id === 'box_truck' ? 1 : i % 2 === 0 ? 1 : -1
        const cruise = clamp(spec.speed * picked.spec.cruiseBias * (0.94 + random() * 0.12), 8.5, spec.speed * 1.12)
        const color = new T.Color(picked.color)
        let tiers = DENSITY_BIT.heavy
        if (normalSet.has(i)) tiers |= DENSITY_BIT.normal
        if (lightSet.has(i)) tiers |= DENSITY_BIT.light
        drivers.push({
          model: picked.index,
          color,
          laneSide,
          start: st,
          at: st,
          speed: cruise,
          cruise,
          yieldOffset: 0,
          braking: false,
          yielding: false,
          signal: 0,
          phase: random(),
          glareWeight: 0.72 + random() * 0.26,
          tiers,
        })
      }

      out.push({
        name: spec.label,
        rows,
        step: exactStep,
        length,
        drivers,
        buckets,
        activeScratch: [],
      })
    }
  }
  return out
}

function buildCanyonRoutes(map: Terrain): CanyonRoute[] {
  const loop = map.data.corridor?.loop
  if (!loop || loop.length < 3) return []
  const byEdge = new Map<string, Road>()
  for (const road of map.data.profiles) {
    if (road.parking || road.freeway) continue
    const a = road.chain[0]
    const b = road.chain[road.chain.length - 1]
    byEdge.set(a + ':' + b, road)
    if (!road.dir) byEdge.set(b + ':' + a, road)
  }
  // Collect ordered polyline vertices along the closed corridor loop.
  type RawVert = { x: number; z: number; road: Road }
  const verts: RawVert[] = []
  const pts = map.data.points
  for (let i = 1; i < loop.length; i++) {
    const a = loop[i - 1],
      b = loop[i]
    const road = byEdge.get(a + ':' + b)
    if (!road) return []
    const forward = road.chain[0] === a
    const chain = forward ? road.chain : [...road.chain].reverse()
    const startIdx = verts.length === 0 ? 0 : 1
    for (let j = startIdx; j < chain.length; j++) {
      const p = pts[chain[j]]
      verts.push({ x: p[0], z: p[1], road })
    }
  }
  if (verts.length < 10) return []
  // Drop closing duplicate if identical to start.
  const first = verts[0],
    last = verts[verts.length - 1]
  if (Math.hypot(last.x - first.x, last.z - first.z) < 0.1) verts.pop()

  const cum: number[] = [0]
  for (let i = 1; i <= verts.length; i++) {
    const a = verts[i - 1],
      b = verts[i % verts.length]
    cum.push(cum[i - 1] + Math.hypot(b.x - a.x, b.z - a.z))
  }
  const totalLen = cum[verts.length]
  if (totalLen < 200) return []

  const step = 6
  const count = Math.max(20, Math.round(totalLen / step))
  const exactStep = totalLen / count
  const makeDir = (dir: 1 | -1, seedInit: number): CanyonRoute => {
    let seed = seedInit
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
    const raw: { x: number; z: number; road: Road }[] = []
    let k = dir === 1 ? 0 : verts.length - 1
    for (let i = 0; i < count; i++) {
      const targetS = dir === 1 ? i * exactStep : totalLen - i * exactStep
      while (dir === 1 && k + 1 < verts.length && cum[k + 1] < targetS) k++
      while (dir === -1 && k > 0 && cum[k] > targetS) k--
      const segA = verts[k],
        segB = verts[(k + 1) % verts.length]
      const segLen = Math.max(1e-4, cum[k + 1] - cum[k])
      const t = clamp((targetS - cum[k]) / segLen, 0, 1)
      raw.push({
        x: lerp(segA.x, segB.x, t),
        z: lerp(segA.z, segB.z, t),
        road: t < 0.5 ? segA.road : segB.road,
      })
    }
    const atRaw = (idx: number) => raw[((idx % count) + count) % count]
    // Gentle smoothing so cars don't snap at OSM vertices while hugging hairpins.
    const smooth = raw.map((r, i) => {
      const p0 = atRaw(i - 1),
        p2 = atRaw(i + 1)
      const x = p0.x * 0.2 + r.x * 0.6 + p2.x * 0.2
      const z = p0.z * 0.2 + r.z * 0.6 + p2.z * 0.2
      return { x, z, road: r.road, y: tryRoadHeight(map, x, z, r.road) }
    })
    const atSm = (idx: number) => smooth[((idx % count) + count) % count]
    const headings = smooth.map((_, i) => {
      const a = atSm(i - 1),
        b = atSm(i + 1)
      return Math.atan2(b.x - a.x, a.z - b.z)
    })
    const rows: CanyonRow[] = smooth.map((p, i) => {
      const a = atSm(i - 1),
        b = atSm(i + 1)
      const d = Math.hypot(b.x - a.x, b.z - a.z) || 1
      const hPrev = headings[((i - 2) % count + count) % count]
      const hNext = headings[(i + 2) % count]
      const ds = 4 * exactStep
      const curvature = Math.abs(wrapAngle(hNext - hPrev)) / ds
      const pPrev = atSm(i - 2),
        pNext = atSm(i + 2)
      const grade =
        Number.isFinite(pNext.y) && Number.isFinite(pPrev.y) ? Math.abs(pNext.y - pPrev.y) / ds : 0
      const vCurve = Math.sqrt(3.2 / Math.max(curvature, 0.002))
      const gradeFactor = clamp(1 - Math.max(0, grade - 0.06) * 2.5, 0.72, 1)
      const targetSpeed = clamp(vCurve * gradeFactor, 8, 17)
      const width = p.road.width
      const laneOffset = p.road.dir ? 0 : Math.min(width * 0.24, 2.2)
      return {
        x: p.x,
        z: p.z,
        rx: (a.z - b.z) / d,
        rz: (b.x - a.x) / d,
        heading: headings[i],
        road: p.road,
        width,
        laneOffset,
        targetSpeed,
        y: p.y,
        dirClearance: Infinity,
      }
    })
    if (dir === -1) {
      const dist = rows.map((r) => (r.road.dir ? 0 : Infinity))
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < count; i++) {
          const prev = dist[(i - 1 + count) % count]
          if (prev + exactStep < dist[i]) dist[i] = prev + exactStep
        }
        for (let i = count - 1; i >= 0; i--) {
          const next = dist[(i + 1) % count]
          if (next + exactStep < dist[i]) dist[i] = next + exactStep
        }
      }
      for (let i = 0; i < count; i++) rows[i].dirClearance = dist[i]
    }
    const buckets = new Map<number, number[]>()
    for (let i = 0; i < rows.length; i++) {
      const key = bucket(rows[i].x, rows[i].z)
      let arr = buckets.get(key)
      if (!arr) buckets.set(key, (arr = []))
      arr.push(i)
    }
    const nHeavy = Math.max(12, Math.round(totalLen / 350))
    const nNormal = Math.max(8, Math.round(nHeavy * 0.65))
    const nLight = Math.max(4, Math.round(nHeavy * 0.35))
    const lightSet = pickTierIndices(nHeavy, nLight)
    const normalSet = pickTierIndices(nHeavy, nNormal)
    const phase = random()
    const drivers: CanyonDriver[] = []
    for (let i = 0; i < nHeavy; i++) {
      const st = (((i + phase + random() * 0.3) / nHeavy) * totalLen) % totalLen
      const spawnRow = rows[Math.floor((st / totalLen) * rows.length) % rows.length]
      const picked = pickFleetVehicle(random(), random(), {
        x: spawnRow.x,
        z: spawnRow.z,
        roadType: 'canyon',
        roadName: spawnRow.road.name,
      })
      const color = new T.Color(picked.color)
      const baseSpeed = clamp((0.88 + random() * 0.20) * picked.spec.cruiseBias, 0.85, 1.15)
      let tiers = DENSITY_BIT.heavy
      if (normalSet.has(i)) tiers |= DENSITY_BIT.normal
      if (lightSet.has(i)) tiers |= DENSITY_BIT.light
      drivers.push({
        model: picked.index,
        color,
        start: st,
        at: st,
        speed: 12,
        baseSpeed,
        yieldOffset: 0,
        braking: false,
        avoiding: false,
        yielding: false,
        signal: 0,
        phase: random(),
        glareWeight: 0.98 + random() * 0.22,
        tiers,
      })
    }
    return { dir, rows, step: exactStep, length: totalLen, drivers, buckets, activeScratch: [] }
  }
  return [makeDir(1, 918273645), makeDir(-1, 135792468)]
}

// Evaluate lateral position and heading on the same smooth path. Sampling
// on either side of a car keeps its nose tangent through a width transition.
function sample(route: Route, at: number, offset: number, out: T.Vector2) {
  const { rows, length } = route
  const p = clamp(at / length, 0, 1) * (rows.length - 1)
  const i = Math.min(rows.length - 2, Math.floor(p)),
    a = rows[i],
    b = rows[i + 1]
  const u = offset + a.offset,
    v = offset + b.offset
  out.set(lerp(a.x + a.rx * u, b.x + b.rx * v, p - i), lerp(a.z + a.rz * u, b.z + b.rz * v, p - i))
  return p - i < 0.5 ? a : b
}

function arterialLaneOffset(row: ArterialRow, laneSide: -1 | 1, yieldOffset: number) {
  const divOff = laneSide * row.dividedHalfSpan
  return lerp(row.undividedOffset, divOff, row.dividedMix) + yieldOffset
}

function sampleArterial(route: ArterialRoute, at: number, laneSide: -1 | 1, yieldOffset: number, out: T.Vector2) {
  const { rows, length } = route
  const p = clamp(at / length, 0, 1) * (rows.length - 1)
  const i = Math.min(rows.length - 2, Math.floor(p)),
    a = rows[i],
    b = rows[i + 1]
  const f = p - i
  const oa = arterialLaneOffset(a, laneSide, yieldOffset)
  const ob = arterialLaneOffset(b, laneSide, yieldOffset)
  out.set(lerp(a.x + a.rx * oa, b.x + b.rx * ob, f), lerp(a.z + a.rz * oa, b.z + b.rz * ob, f))
  return f < 0.5 ? a : b
}

function sampleArterialRow(route: ArterialRoute, at: number) {
  const { rows, length } = route
  const idx = clamp(Math.floor((at / length) * (rows.length - 1)), 0, rows.length - 1)
  return rows[idx]
}

function sampleCanyon(route: CanyonRoute, at: number, offset: number, out: T.Vector2) {
  const { rows, length } = route
  const count = rows.length
  const wrapped = ((at % length) + length) % length
  const p = (wrapped / length) * count
  const i = Math.floor(p) % count
  const j = (i + 1) % count
  const f = p - Math.floor(p)
  const a = rows[i],
    b = rows[j]
  const ax = a.x + a.rx * offset,
    az = a.z + a.rz * offset
  const bx = b.x + b.rx * offset,
    bz = b.z + b.rz * offset
  out.set(lerp(ax, bx, f), lerp(az, bz, f))
  return f < 0.5 ? a : b
}

function sampleCanyonRow(route: CanyonRoute, at: number) {
  const { rows, length } = route
  const wrapped = ((at % length) + length) % length
  return rows[Math.floor((wrapped / length) * rows.length) % rows.length]
}

function isLaneClear(
  active: Driver[],
  self: Driver,
  candLat: number,
  length: number,
  playerAt: number,
  playerLat: number,
) {
  for (let i = 0; i < active.length; i++) {
    const o = active[i]
    if (o === self) continue
    if (
      Math.abs(o.latOffset - candLat) >= CROSS_LANE_WIDTH &&
      Math.abs(laneCenterOffset(o.targetLane) - candLat) >= CROSS_LANE_WIDTH
    )
      continue
    const rel = wrapDelta(self.at, o.at, length)
    if (rel >= -SAFETY_REAR && rel <= SAFETY_FRONT) return false
  }
  if (playerAt >= 0 && Math.abs(playerLat - candLat) < CROSS_LANE_WIDTH) {
    const relP = wrapDelta(self.at, playerAt, length)
    if (relP >= -SAFETY_REAR && relP <= SAFETY_FRONT) return false
  }
  return true
}

function stepFreeway(
  route: Route,
  active: Driver[],
  time: number,
  elapsed: number,
  playerAt: number,
  playerLat: number,
  playerSpeed: number,
  playerAligned: boolean,
  playerWrongWay: boolean,
  counters: { laneChanges: number; yields: number; avoiding: number },
) {
  const length = route.length
  if (elapsed === 0) return
  // Replays can seek several minutes between draws. Rebuild distant traffic
  // from absolute simulation time instead of stepping an unobserved queue.
  if (elapsed < 0 || elapsed > 1) {
    for (const d of route.drivers) {
      d.at = (d.start + time * d.cruise) % length
      d.laneIndex = d.targetLane = d.homeLane
      d.latOffset = laneCenterOffset(d.homeLane)
      d.latVel = 0
      d.yieldOffset = 0
      d.laneCooldown = 0
      d.signal = 0
      d.avoiding = false
      d.yielding = false
      d.speed = d.cruise
      d.braking = false
    }
    return
  }

  // Sort active drivers by station for fast neighbor scans across lanes.
  active.sort((a, b) => a.at - b.at)
  const n = active.length
  for (let i = 0; i < n; i++) {
    const d = active[i]
    d.laneCooldown = Math.max(0, d.laneCooldown - elapsed)
    const wasYielding = d.yielding
    const wasAvoiding = d.avoiding
    d.yielding = false
    d.avoiding = false

    const targetLat = laneCenterOffset(d.targetLane)
    // Find nearest vehicle ahead in the same lateral corridor (using latOffset so lane changes never overlap).
    let gap = Infinity
    let lead = d.cruise
    let minFollowSep = 13
    for (let step = 1; step < n; step++) {
      const ahead = active[(i + step) % n]
      let rawGap = ahead.at - d.at
      if (rawGap <= 0) rawGap += length
      if (rawGap > 72) break
      if (Math.abs(ahead.latOffset - d.latOffset) < 2.35 || Math.abs(ahead.latOffset - targetLat) < 2.2) {
        if (rawGap < gap) {
          gap = rawGap
          lead = ahead.speed
          minFollowSep = Math.max(13, models[d.model].end + models[ahead.model].end + 8.4)
        }
        break
      }
    }

    // Player relative geometry along carriageway.
    const hasPlayer = playerAt >= 0
    const pAheadGap = hasPlayer ? playerAt - d.at : Infinity
    const pBehindGap = hasPlayer ? d.at - playerAt : Infinity
    const pSameLane = hasPlayer && Math.abs(playerLat - d.latOffset) < 2.6
    let playerBlocking = false
    let desiredYield = 0

    if (pSameLane && pAheadGap > 0 && pAheadGap < gap) {
      gap = pAheadGap
      lead = Math.max(0, playerSpeed)
      playerBlocking = true
    }

    const canChange = d.laneCooldown <= 0 && d.laneIndex === d.targetLane

    // 1. Emergency avoidance around stopped/wrong-way player ahead (< 42 m).
    if (pSameLane && pAheadGap > 0 && pAheadGap < 42 && (playerSpeed < 4 || playerWrongWay)) {
      d.avoiding = true
      let changed = false
      if (canChange) {
        const candidates =
          d.laneIndex > 0 ? (d.laneIndex < 2 ? [d.laneIndex - 1, d.laneIndex + 1] : [d.laneIndex - 1]) : [d.laneIndex + 1]
        for (const cand of candidates) {
          if (cand < 0 || cand > 2) continue
          if (isLaneClear(active, d, laneCenterOffset(cand), length, playerAt, playerLat)) {
            d.targetLane = cand
            d.signal = cand < d.laneIndex ? -1 : 1
            counters.laneChanges++
            changed = true
            break
          }
        }
      }
      if (!changed) {
        // Boxed in: nudge laterally away from the player and brake firmly.
        const away = playerLat >= d.latOffset ? -1 : 1
        desiredYield = away * YIELD_MAX_FREEWAY
        d.braking = true
      }
    }

    // 2. Fast-approach player yield from behind (0 < gap < 55 m, playerSpeed > d.speed + 4.5, aligned).
    if (pSameLane && pBehindGap > 0 && pBehindGap < 55 && playerAligned && playerSpeed > d.speed + 4.5) {
      d.yielding = true
      if (canChange && d.laneIndex < 2) {
        const right = d.laneIndex + 1
        if (isLaneClear(active, d, laneCenterOffset(right), length, playerAt, playerLat)) {
          d.targetLane = right
          d.signal = 1
          counters.laneChanges++
        } else {
          desiredYield = d.laneIndex === 0 ? -YIELD_MAX_FREEWAY : YIELD_MAX_FREEWAY
        }
      } else {
        desiredYield = d.laneIndex === 0 ? -YIELD_MAX_FREEWAY : YIELD_MAX_FREEWAY
      }
    }

    // 3. Overtaking / lane-change avoidance for slower vehicle or slow player ahead (< 48 m).
    if (canChange && d.targetLane === d.laneIndex && gap < 48 && lead < d.cruise - 3.5) {
      const candidates =
        d.laneIndex > 0 ? (d.laneIndex < 2 ? [d.laneIndex - 1, d.laneIndex + 1] : [d.laneIndex - 1]) : [d.laneIndex + 1]
      for (const cand of candidates) {
        if (cand < 0 || cand > 2) continue
        if (isLaneClear(active, d, laneCenterOffset(cand), length, playerAt, playerLat)) {
          d.targetLane = cand
          d.signal = cand < d.laneIndex ? -1 : 1
          if (playerBlocking) d.avoiding = true
          counters.laneChanges++
          break
        }
      }
    }

    if (d.yielding && !wasYielding) counters.yields++
    if (d.avoiding && !wasAvoiding) counters.avoiding++

    // Smooth lateral transition toward targetLane (~2.2 m/s).
    const nextTargetLat = laneCenterOffset(d.targetLane)
    const latDiff = nextTargetLat - d.latOffset
    if (Math.abs(latDiff) > 0.015) {
      const maxStep = LANE_CHANGE_RATE * elapsed
      const stepLat = clamp(latDiff, -maxStep, maxStep)
      d.latOffset += stepLat
      d.latVel = stepLat / elapsed
      d.signal = latDiff < 0 ? -1 : 1
    } else {
      d.latOffset = nextTargetLat
      d.latVel = 0
      if (d.laneIndex !== d.targetLane) {
        d.laneIndex = d.targetLane
        d.laneCooldown = 2.8
      }
      d.signal = 0
    }

    // Smooth yieldOffset nudge.
    const yDiff = desiredYield - d.yieldOffset
    const yRate = desiredYield !== 0 ? 1.8 : 0.9
    const yStep = clamp(yDiff, -yRate * elapsed, yRate * elapsed)
    d.yieldOffset += yStep

    // Car-following longitudinal control (length-aware so 11m VTA buses & box trucks never clip bumpers):
    // Solve v²/(2a) + reaction*v = gap - minFollowSep + lead²/(2a) for a = 4 m/s², reaction = 0.85 s.
    const effectiveGap = Number.isFinite(gap) ? gap : 999
    const targetSpeed = Math.sqrt(3.4 ** 2 + Math.max(0, lead * lead + 8 * (effectiveGap - minFollowSep))) - 3.4
    const emergencyBrake = d.avoiding && d.targetLane === d.laneIndex && pSameLane && pAheadGap > 0 && pAheadGap < 42
    d.braking = emergencyBrake || targetSpeed < 0.5 || targetSpeed < d.speed - 0.02
    const accel = emergencyBrake ? -6.5 : 2.6
    if (emergencyBrake) d.speed = Math.max(0, Math.min(targetSpeed, d.speed + accel * elapsed))
    else d.speed = Math.min(d.cruise, d.speed + elapsed * accel, targetSpeed)
  }
  for (const d of active) {
    d.at = (d.at + elapsed * d.speed) % length
  }
}

function findPlayerOnArterial(route: ArterialRoute, car: Car, map: Terrain, playerY: number) {
  let bestIdx = -1
  let bestD2 = 16 ** 2
  const cx = Math.floor(car.x / 192)
  const cz = Math.floor(car.z / 192)
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const list = route.buckets.get(cx + dx + (cz + dz) * STRIDE)
      if (!list) continue
      for (const idx of list) {
        const r = route.rows[idx]
        const d2 = (car.x - r.x) ** 2 + (car.z - r.z) ** 2
        if (d2 >= bestD2) continue
        if (!Number.isFinite(r.y)) r.y = tryRoadHeight(map, r.x, r.z, r.road)
        if (Number.isFinite(r.y) && Number.isFinite(playerY) && Math.abs(playerY - r.y) > 4.5) continue
        bestD2 = d2
        bestIdx = idx
      }
    }
  }
  if (bestIdx < 0) return null
  const r = route.rows[bestIdx]
  return {
    at: bestIdx * route.step,
    lat: (car.x - r.x) * r.rx + (car.z - r.z) * r.rz,
    dirCos: Math.cos(car.course - r.heading),
    speed: Math.abs(car.speed),
  }
}

function stepArterial(
  route: ArterialRoute,
  active: ArterialDriver[],
  time: number,
  elapsed: number,
  playerInfo: ReturnType<typeof findPlayerOnArterial>,
) {
  const length = route.length
  if (elapsed === 0) return
  if (elapsed < 0 || elapsed > 1) {
    for (const d of route.drivers) {
      d.at = (d.start + time * d.cruise) % length
      d.speed = d.cruise
      d.yieldOffset = 0
      d.braking = false
      d.yielding = false
      d.signal = 0
    }
    return
  }
  active.sort((a, b) => a.at - b.at)
  const n = active.length
  for (let i = 0; i < n; i++) {
    const d = active[i]
    const row = sampleArterialRow(route, d.at)
    const myLat = arterialLaneOffset(row, d.laneSide, 0)
    let target = Math.min(d.cruise, row.targetSpeed * 1.05)
    let desiredYield = 0
    let brake = false

    // Follow nearest vehicle ahead in the same arterial lane (length-aware for 11m VTA buses!).
    for (let step = 1; step < n; step++) {
      const ahead = active[(i + step) % n]
      let gap = ahead.at - d.at
      if (gap <= 0) gap += length
      if (gap > 58) break
      const aheadRow = sampleArterialRow(route, ahead.at)
      const aheadLat = arterialLaneOffset(aheadRow, ahead.laneSide, 0)
      if (Math.abs(aheadLat - myLat) < 2.2) {
        const minSep = Math.max(13, models[d.model].end + models[ahead.model].end + 8.0)
        const followTarget = Math.sqrt(3.1 ** 2 + Math.max(0, ahead.speed * ahead.speed + 7 * (gap - minSep))) - 3.1
        if (followTarget < target) {
          target = followTarget
          brake = target < d.speed - 0.1
        }
        break
      }
    }

    // Gentle player-car avoidance on city arterials.
    if (playerInfo && Math.abs(playerInfo.lat - myLat) < 2.4) {
      const rel = playerInfo.at - d.at
      if (rel > 0 && rel < 40) {
        const leadSpeed = playerInfo.dirCos > 0.25 ? playerInfo.speed : 0
        const minPlayerSep = Math.max(12, models[d.model].end + 9.5)
        const followTarget =
          Math.sqrt(3.1 ** 2 + Math.max(0, leadSpeed * leadSpeed + 7 * (rel - minPlayerSep))) - 3.1
        if (followTarget < target) {
          target = followTarget
          brake = true
        }
        if (leadSpeed < 3.5) {
          desiredYield = playerInfo.lat >= myLat ? -0.45 : 0.45
        }
      }
    }

    const yDiff = desiredYield - d.yieldOffset
    d.yieldOffset += clamp(yDiff, -1.2 * elapsed, 1.2 * elapsed)
    d.yielding = desiredYield !== 0 || Math.abs(d.yieldOffset) > 0.05
    if (desiredYield > 0.05 || d.yieldOffset > 0.05) d.signal = 1
    else if (desiredYield < -0.05 || d.yieldOffset < -0.05) d.signal = -1
    else d.signal = 0
    d.braking = brake || target < d.speed - 0.15
    if (target > d.speed) d.speed = Math.min(target, d.speed + elapsed * 2.4)
    else d.speed = Math.max(0, Math.max(target, d.speed - elapsed * 5.2))
  }
  for (const d of active) {
    d.at = (d.at + elapsed * d.speed) % length
  }
}

function findPlayerOnCanyon(route: CanyonRoute, car: Car, map: Terrain, playerY: number) {
  let bestIdx = -1
  let bestD2 = 16 ** 2
  const cx = Math.floor(car.x / 192)
  const cz = Math.floor(car.z / 192)
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const list = route.buckets.get(cx + dx + (cz + dz) * STRIDE)
      if (!list) continue
      for (const idx of list) {
        const r = route.rows[idx]
        const d2 = (car.x - r.x) ** 2 + (car.z - r.z) ** 2
        if (d2 >= bestD2) continue
        if (!Number.isFinite(r.y)) r.y = tryRoadHeight(map, r.x, r.z, r.road)
        if (Number.isFinite(r.y) && Number.isFinite(playerY) && Math.abs(playerY - r.y) > 5.5) continue
        bestD2 = d2
        bestIdx = idx
      }
    }
  }
  if (bestIdx < 0) return null
  const r = route.rows[bestIdx]
  const playerAt = bestIdx * route.step
  const playerLat = (car.x - r.x) * r.rx + (car.z - r.z) * r.rz
  const playerDirCos = Math.cos(car.course - r.heading)
  return {
    at: playerAt,
    lat: playerLat,
    dirCos: playerDirCos,
    speed: Math.abs(car.speed),
    row: r,
    _map: map,
  }
}

function stepCanyon(
  route: CanyonRoute,
  active: CanyonDriver[],
  time: number,
  elapsed: number,
  playerInfo: ReturnType<typeof findPlayerOnCanyon>,
  counters: { yields: number; avoiding: number },
) {
  const length = route.length
  if (elapsed === 0) return
  if (elapsed < 0 || elapsed > 1) {
    const avg = 12.5
    for (const d of route.drivers) {
      d.at = (d.start + time * avg * d.baseSpeed) % length
      d.speed = avg * d.baseSpeed
      d.yieldOffset = 0
      d.braking = false
      d.avoiding = false
      d.yielding = false
      d.signal = 0
    }
    return
  }
  active.sort((a, b) => a.at - b.at)
  const n = active.length
  for (let i = 0; i < n; i++) {
    const d = active[i]
    const row = sampleCanyonRow(route, d.at)
    const wasYielding = d.yielding
    const wasAvoiding = d.avoiding
    d.yielding = false
    d.avoiding = false
    let desiredYield = 0
    let target = clamp(row.targetSpeed * d.baseSpeed, 8, 17.5)
    let brake = false

    // Follow same-direction canyon car ahead.
    if (n > 1) {
      const ahead = active[(i + 1) % n]
      let gap = ahead.at - d.at
      if (gap <= 0) gap += length
      if (gap < 42) {
        const followTarget = Math.sqrt(3.0 ** 2 + Math.max(0, ahead.speed * ahead.speed + 6 * (gap - 16))) - 3.0
        if (followTarget < target) {
          target = followTarget
          brake = target < d.speed - 0.1
        }
      }
    }

    if (playerInfo && !row.road.dir) {
      const maxYield = Math.max(0, Math.min(0.95, row.width / 2 - 1.25))
      const rel = wrapDelta(d.at, playerInfo.at, length) // >0 player ahead, <0 player behind
      if (playerInfo.dirCos > 0.35) {
        // Same-direction fast overtake yield: player behind within 38 m and faster by > 2.5 m/s.
        if (rel < 0 && rel > -38 && playerInfo.speed > d.speed + 2.5 && playerInfo.lat > -2.6) {
          desiredYield = maxYield
          target = Math.min(target, Math.max(5.5, d.speed - 2.2))
          brake = true
          d.yielding = true
        }
      } else if (playerInfo.dirCos < -0.35) {
        // Oncoming avoidance: player ahead within 65 m in opposite lane and within 2.4 m of centreline or drifting wide.
        if (rel > 0 && rel < 65 && playerInfo.lat > -2.4) {
          desiredYield = maxYield
          target = Math.min(target, 6.5)
          brake = true
          d.avoiding = true
        }
      }
    }

    if (d.yielding && !wasYielding) counters.yields++
    if (d.avoiding && !wasAvoiding) counters.avoiding++

    const yDiff = desiredYield - d.yieldOffset
    const yRate = desiredYield > d.yieldOffset ? 1.6 : 0.9
    d.yieldOffset += clamp(yDiff, -yRate * elapsed, yRate * elapsed)
    d.signal = d.yielding || d.avoiding || d.yieldOffset > 0.05 ? 1 : 0

    d.braking = brake || target < d.speed - 0.15
    if (target > d.speed) d.speed = Math.min(target, d.speed + elapsed * 2.2)
    else d.speed = Math.max(0, Math.max(target, d.speed - elapsed * 4.5))
  }
  for (const d of active) {
    d.at = (d.at + elapsed * d.speed) % length
  }
}

const HIGH_REAR_SILHOUETTES = new Set([
  'vta_bus',
  'box_truck',
  'rivian_edv',
  'sprinter_van',
  'rivian_suv',
  'rav4_suv',
  'compact_suv',
  'luxury_suv',
  'police_suv',
  'minivan',
  'subaru_wagon',
  'waymo_suv',
])

function computeChmsl(model: (typeof models)[number]) {
  if (HIGH_REAR_SILHOUETTES.has(model.silhouette)) {
    return {
      y: clamp(model.roof - 0.16, model.sill + 0.14, model.roof - 0.08),
      z: model.end + 0.04,
    }
  }
  return {
    y: clamp(model.sill + 0.14, 0.85, model.roof - 0.16),
    z: model.end + 0.045,
  }
}

// One instanced ground shadow, four headlights/taillights, four amber corner
// blinkers, one CHMSL center stop bar, and one ground-projected headlight pool
// per vehicle — all in a single transparent draw call.
function lightCards() {
  const geo = new T.BufferGeometry()
  const vertices: number[] = [],
    faces: number[] = []
  // 0 = shadow, ±1 = headlights, ±2 = taillights/brake, ±3 = front amber blinkers,
  // ±4 = rear amber blinkers, 5 = CHMSL stop bar, 6 = ground headlight pool
  for (const id of [0, -1, 1, -2, 2, -3, 3, -4, 4, 5, 6]) {
    const i = vertices.length / 3
    vertices.push(-1, -1, id, 1, -1, id, 1, 1, id, -1, 1, id)
    faces.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geo.setIndex(faces)
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    uniforms: {
      uDaylight: lookdevUniforms.uDaylight,
      uNight: lookdevUniforms.uNight,
      uTime: lookdevUniforms.uTime,
      uWetness: lookdevUniforms.uWetness,
    },
    vertexShader: `
      uniform float uDaylight;
      uniform float uNight;
      uniform float uTime;
      uniform float uWetness;
      attribute vec4 lights;
      attribute vec4 lampFx;
      attribute vec4 lampGeom;
      varying vec2 uvLight;
      varying vec4 color;
      varying float vCardKind;
      varying float vGlare;
      void main() {
        uvLight = position.xy;
        vCardKind = 0.;
        vGlare = 0.;
        float alpha = lights.x;
        float id = position.z;
        float dusk = clamp(1.0 - uDaylight - uNight, 0.0, 1.0);
        float nightBoost = mix(1.0, 1.26, uNight);
        float halfWidth = max(0.75, lampGeom.y);
        vec4 view;
        if (id == 0.) {
          vec3 local = vec3(position.x * 1.49, .05, position.y * lights.z * 1.37);
          view = modelViewMatrix * instanceMatrix * vec4(local, 1.);
          color = vec4(.005, .004, .016, .75 * alpha);
          vCardKind = 0.;
        } else if (id == 6.) {
          float fwdT = (position.y + 1.0) * 0.5;
          float poolLen = 9.5 + lampFx.w * 2.8 + uNight * 2.2;
          float halfW = mix(max(0.95, halfWidth * 1.15), max(2.65, halfWidth * 2.85), fwdT);
          vec3 local = vec3(position.x * halfW, 0.048, -(lights.z + 0.08 + fwdT * poolLen));
          view = modelViewMatrix * instanceMatrix * vec4(local, 1.);
          float range = 1. - smoothstep(95., 320., -view.z);
          float poolAlpha = mix(0.055, 0.34, clamp(1.0 - uDaylight, 0.0, 1.0))
            * mix(1.0, 1.26, uNight)
            * (1.0 + 0.35 * uWetness)
            * (1.0 + 0.28 * lampFx.w);
          color = vec4(1.0, 0.89, 0.68, min(0.56, alpha * range * poolAlpha));
          vCardKind = 5.;
          if (color.a < 0.004) {
            gl_Position = vec4(2., 2., 2., 1.);
            return;
          }
        } else if (id == 5.) {
          float brakeFlag = lampFx.y;
          if (brakeFlag <= 0.25 || alpha < 0.01) {
            gl_Position = vec4(2., 2., 2., 1.);
            return;
          }
          vec3 lamp = vec3(0., lampGeom.z, lampGeom.w);
          vec4 world = modelMatrix * instanceMatrix * vec4(lamp, 1.);
          vec3 normal = normalize(mat3(modelMatrix * instanceMatrix) * vec3(0., 0., 1.));
          float beam = smoothstep(.05, .86, dot(normal, normalize(cameraPosition - world.xyz)));
          view = viewMatrix * world;
          float range = 1. - smoothstep(110., 400., -view.z);
          view.x += position.x * (0.68 + max(0., -view.z) * 0.0042);
          view.y += position.y * (0.30 + max(0., -view.z) * 0.0022);
          float tod = mix(0.82, 1.08, clamp(1.0 - uDaylight, 0.0, 1.0)) * mix(1.0, 1.12, uNight);
          color = vec4(1., .018, .012, min(0.92, alpha * beam * range * brakeFlag * tod * 0.86));
          vCardKind = 4.;
          if (color.a < 0.004) {
            gl_Position = vec4(2., 2., 2., 1.);
            return;
          }
        } else if (abs(id) == 3. || abs(id) == 4.) {
          float sig = lampFx.x;
          bool sideMatch = (sig < -0.5 && id < 0.) || (sig > 0.5 && id > 0.);
          if (!sideMatch || alpha < 0.01) {
            gl_Position = vec4(2., 2., 2., 1.);
            return;
          }
          float cyc = fract(uTime * 1.45 + lampGeom.x);
          float blink = smoothstep(0.0, 0.055, cyc) * (1.0 - smoothstep(0.46, 0.57, cyc));
          if (blink < 0.01) {
            gl_Position = vec4(2., 2., 2., 1.);
            return;
          }
          float dir = abs(id) == 3. ? -1. : 1.;
          vec3 lamp = vec3(sign(id) * max(0.68, halfWidth * 0.90), lights.y + 0.02, dir * (lights.z + 0.075));
          vec4 world = modelMatrix * instanceMatrix * vec4(lamp, 1.);
          vec3 normal = normalize(mat3(modelMatrix * instanceMatrix) * vec3(0., 0., dir));
          float beam = smoothstep(-0.18, 0.72, dot(normal, normalize(cameraPosition - world.xyz)));
          view = viewMatrix * world;
          float range = 1. - smoothstep(105., 380., -view.z);
          float size = (dir < 0. ? 0.60 : 0.56) + max(0., -view.z) * 0.0034;
          view.xy += position.xy * size;
          float tod = mix(0.76, 1.0, clamp(1.0 - uDaylight, 0.0, 1.0)) * mix(1.0, 1.12, uNight);
          // Linear RGB equivalent of crisp amber #ff9f1a (restrained bloom)
          color = vec4(1.0, 0.35, 0.012, min(0.92, alpha * beam * range * blink * tod * 0.88));
          vCardKind = 3.;
        } else {
          float dir = abs(id) == 1. ? -1. : 1.;
          float lampX = sign(id) * clamp(halfWidth * 0.68, 0.60, 0.94);
          vec3 lamp = vec3(lampX, lights.y, dir * (lights.z + .065));
          vec4 world = modelMatrix * instanceMatrix * vec4(lamp, 1.);
          vec3 normal = normalize(mat3(modelMatrix * instanceMatrix) * vec3(0., 0., dir));
          float facing = dot(normal, normalize(cameraPosition - world.xyz));
          float beam = smoothstep(.08, .96, facing);
          view = viewMatrix * world;
          float range = 1. - smoothstep(105., 440., -view.z);
          if (dir < 0.) {
            float oncoming = smoothstep(0.65, 0.99, facing);
            float glareFactor = oncoming * lampFx.z * (0.14 + 0.58 * dusk + 0.82 * uNight + 0.38 * lampFx.w);
            vGlare = clamp(glareFactor, 0.0, 1.45);
            float size = 1.32 + glareFactor * 0.68 + max(0., -view.z) * 0.0052;
            view.xy += position.xy * size;
            float baseA = mix(0.42, 0.72, clamp(1.0 - uDaylight, 0.0, 1.0)) * nightBoost;
            float a = min(0.95, alpha * beam * range * (baseA + glareFactor * 0.24));
            vec3 headRgb = mix(vec3(1.0, 0.86, 0.64), vec3(1.0, 0.93, 0.80), clamp(glareFactor * 0.55, 0.0, 0.7));
            color = vec4(headRgb, a);
            vCardKind = 1.;
          } else {
            float brakeFlag = lampFx.y;
            float size = (0.90 + brakeFlag * 0.36) + max(0., -view.z) * (0.005 + brakeFlag * 0.0018);
            view.xy += position.xy * size;
            float todTail = mix(0.68, 1.0, clamp(1.0 - uDaylight, 0.0, 1.0)) * mix(1.0, 1.15, uNight);
            float baseA = 0.44 * lights.w * todTail * (1.0 + brakeFlag * 0.20);
            color = vec4(1.0, mix(0.012, 0.022, brakeFlag), 0.008, min(0.94, alpha * beam * range * baseA));
            vCardKind = 2.;
            vGlare = brakeFlag;
          }
        }
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      varying vec2 uvLight;
      varying vec4 color;
      varying float vCardKind;
      varying float vGlare;
      void main() {
        vec2 p = uvLight * uvLight;
        float r = length(uvLight);
        float edge = 1.0 - smoothstep(0.76, 1.0, r);
        float weight = 0.0;
        vec3 rgb = color.rgb;
        if (vCardKind < 0.5) {
          weight = 1.0 - smoothstep(0.1, 1.0, dot(p, p));
        } else if (vCardKind < 1.5) {
          float core = exp(-7.2 * r);
          float halo = exp(-3.6 * r) * 0.58 * edge;
          float sx = 1.0 - smoothstep(0.70, 1.0, abs(uvLight.x));
          float streak = exp(-abs(uvLight.y) * 9.5) * exp(-abs(uvLight.x) * 2.4) * vGlare * 0.42 * sx;
          weight = min(1.0, core * edge + halo + streak);
          rgb = mix(rgb, vec3(1.0, 0.96, 0.88), clamp(core * 0.55 + vGlare * 0.25, 0.0, 0.72));
        } else if (vCardKind < 2.5) {
          float core = exp(-7.4 * r);
          float halo = exp(-4.0 * r) * (0.45 + 0.32 * vGlare);
          weight = min(1.0, (core + halo) * edge);
          rgb = mix(rgb, vec3(1.0, 0.11, 0.04), core * vGlare * 0.38);
        } else if (vCardKind < 3.5) {
          float core = exp(-8.5 * r);
          float halo = exp(-4.6 * r) * 0.52;
          weight = min(1.0, (core + halo) * edge);
          rgb = mix(rgb, vec3(1.0, 0.58, 0.08), core * 0.28);
        } else if (vCardKind < 4.5) {
          float barD = length(vec2(uvLight.x * 0.92, uvLight.y * 2.15));
          float barCore = exp(-4.8 * barD);
          float barHalo = exp(-3.2 * r) * 0.42;
          weight = min(1.0, (barCore + barHalo) * edge);
          rgb = mix(rgb, vec3(1.0, 0.10, 0.03), barCore * 0.30);
        } else {
          float fwd = (uvLight.y + 1.0) * 0.5;
          float edgeFade = 1.0 - smoothstep(0.32, 0.98, abs(uvLight.x));
          float nearFade = smoothstep(0.0, 0.08, fwd);
          float farFade = pow(max(1.0 - fwd, 0.0), 1.45);
          float twinBase = max(abs(uvLight.x) - mix(0.38, 0.22, fwd), 0.0);
          float twin = 0.62 + 0.38 * exp(-pow(twinBase, 2.0) * 9.5);
          weight = edgeFade * nearFade * farFade * twin;
        }
        if (color.a * weight < 0.002) discard;
        gl_FragColor = vec4(rgb, color.a * weight);
        #include <colorspace_fragment>
      }`,
  })
  return { geo, material }
}

const CANYON_CAPACITY_RESERVE = 240

export function traffic(scene: T.Scene, map: Terrain) {
  const { paths, byRoad } = routes(map)
  const arterialRoutes = buildArterialRoutes(map)
  let canyonRoutes = buildCanyonRoutes(map)
  let builtLoop = map.data.corridor?.loop
  const freewayCapacity = paths.reduce((sum, path) => sum + path.drivers.length, 0)
  const arterialCapacity = arterialRoutes.reduce((sum, route) => sum + route.drivers.length, 0)
  const canyonCapacity =
    canyonRoutes.length > 0
      ? canyonRoutes.reduce((sum, route) => sum + route.drivers.length, 0)
      : CANYON_CAPACITY_RESERVE
  const capacity = Math.max(1, freewayCapacity + arterialCapacity + canyonCapacity)

  function batch(name: string, geo: T.BufferGeometry, material: T.Material, key: string, size: number) {
    const attr = new T.InstancedBufferAttribute(new Float32Array(capacity * size), size)
    geo.setAttribute(key, attr.setUsage(T.DynamicDrawUsage))
    const mesh = new T.InstancedMesh(geo, material, capacity)
    mesh.name = 'Freeway traffic • ' + name
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.frustumCulled = false
    mesh.count = 0
    scene.add(mesh)
    return { mesh, attr, extraAttrs: [] as T.InstancedBufferAttribute[] }
  }
  const surface = finishes.clone()
  surface.uniforms.uSunDir = lookdevUniforms.uSunDir
  surface.uniforms.uDaylight = lookdevUniforms.uDaylight
  surface.uniforms.uNight = lookdevUniforms.uNight
  surface.uniforms.uOvercast = lookdevUniforms.uOvercast
  surface.uniforms.uWetness = lookdevUniforms.uWetness
  surface.defines = { MOVING: 1 }
  const bodies = models.map((model) => {
    const override = getTrafficMeshOverride(model.id)
    const geo = override ? override.geo.clone() : vehicle(model)
    const mat = override?.mat ?? surface
    const entry = batch(model.name, geo, mat, 'motion', 3)
    entry.mesh.castShadow = true
    return entry
  })
  const cards = lightCards(),
    lights = batch('lamps', cards.geo, cards.material, 'lights', 4)
  const lampFx = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(T.DynamicDrawUsage)
  const lampGeom = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(T.DynamicDrawUsage)
  cards.geo.setAttribute('lampFx', lampFx)
  cards.geo.setAttribute('lampGeom', lampGeom)
  lights.extraAttrs.push(lampFx, lampGeom)
  lights.mesh.renderOrder = 1
  const modelChmsl = models.map(computeChmsl)
  const batches = [...bodies, lights]
  const pose = new T.Object3D(),
    center = new T.Vector2(),
    a = new T.Vector2(),
    b = new T.Vector2()
  let last = 0
  let currentDensity: TrafficDensity = 'normal'
  let freewayActive = 0
  let arterialActive = 0
  let canyonActive = 0
  const counters = { laneChanges: 0, yields: 0, avoiding: 0 }

  function update(seconds: number, car: Car, road: Road, options?: TrafficOptions) {
    const density: TrafficDensity = options?.density ?? 'normal'
    const suppressCanyon = !!options?.suppressCanyon
    const bit = DENSITY_BIT[density]
    currentDensity = density

    const elapsed = seconds - last
    last = seconds
    if (elapsed < 0 || elapsed > 1) {
      counters.laneChanges = 0
      counters.yields = 0
      counters.avoiding = 0
    }
    for (const { mesh } of batches) mesh.count = 0
    freewayActive = 0
    arterialActive = 0
    canyonActive = 0

    let energy = 0,
      balance = 0,
      approach = 0

    const y = tryRoadHeight(map, car.x, car.z, road)
    if (bit !== 0) {
      // Only interact with the player on their own freeway carriageway and level.
      const route = byRoad.get(road)
      let playerAt = -1,
        playerLat = 0,
        playerSpeed = 0,
        playerAligned = false,
        playerWrongWay = false
      if (route) {
        let best = Infinity
        for (const s of map.near(car.x, car.z)) {
          if (s.road !== road) continue
          const t = projection(s, car.x, car.z)
          const d = (car.x - s.a[0] - s.dx * t) ** 2 + (car.z - s.a[1] - s.dz * t) ** 2
          if (d >= best) continue
          best = d
          playerAt = road.station! + s.at + t * s.l
          playerSpeed = car.speed * Math.cos(car.course - s.heading)
          playerAligned = Math.cos(car.yaw - s.heading) > 0.5
          playerWrongWay = playerSpeed < -2 || !playerAligned
        }
        if (playerAt >= 0) {
          const rRow = sample(route, playerAt, 0, center)
          playerLat = (car.x - center.x) * rRow.rx + (car.z - center.y) * rRow.rz
        }
      }

      for (const path of paths) {
        const active = path.activeScratch
        active.length = 0
        for (let i = 0; i < path.drivers.length; i++) {
          const d = path.drivers[i]
          if ((d.tiers & bit) !== 0) active.push(d)
        }
        freewayActive += active.length
        if (active.length === 0) continue

        stepFreeway(
          path,
          active,
          seconds,
          elapsed,
          path === route ? playerAt : -1,
          playerLat,
          playerSpeed,
          playerAligned,
          playerWrongWay,
          counters,
        )

        for (let idx = 0; idx < active.length; idx++) {
          const d = active[idx]
          const lat = d.latOffset + d.yieldOffset
          sample(path, d.at, lat, center)
          const x = center.x,
            z = center.y,
            dx = car.x - x,
            dz = car.z - z
          const range = dx * dx + dz * dz
          if (range > 520 ** 2) continue
          let alpha = clamp(
            Math.min(d.at / 28, (path.length - d.at) / 28, (520 - Math.sqrt(range)) / 100),
            0,
            1,
          )
          const model = models[d.model],
            r = model.axle
          const back = sample(path, d.at - r, lat, a)
          const front = sample(path, d.at + r, lat, b)
          const yaw = Math.atan2(b.x - a.x, a.y - b.y) + Math.atan2(d.latVel, Math.max(d.speed, 4))
          const c = Math.cos(yaw),
            s = Math.sin(yaw)
          const h = (p: T.Vector2, rRoad: Road, u: number) => tryRoadHeight(map, p.x + c * u, p.y + s * u, rRoad)
          const fl = h(b, front.road, -0.8),
            fr = h(b, front.road, 0.8),
            bl = h(a, back.road, -0.8),
            br = h(a, back.road, 0.8)
          const height = (fl + fr + bl + br) / 4
          if (!Number.isFinite(height)) continue
          // Soft close-overlap fade-out without affecting player physics.
          if (range < 15 ** 2 && Math.abs(height - y) < 2.6) {
            const angle = yaw - car.yaw,
              u = Math.abs(Math.cos(angle)),
              v = Math.abs(Math.sin(angle))
            const lateral =
              Math.abs(dx * c + dz * s) - model.halfWidth - (car.spec.width * u + car.spec.length * v) / 2
            const forward =
              Math.abs(dx * s - dz * c) - model.end - (car.spec.length * u + car.spec.width * v) / 2
            alpha *= clamp(Math.max((lateral - 0.2) / 1.15, (forward - 0.6) / 5), 0, 1)
          }
          if (alpha < 0.01) continue
          if (range < 90 * 90) {
            const distance = Math.sqrt(1 + range + 4 * (height - y) ** 2)
            const level =
              (((alpha * d.speed) / 27) * Math.max(0, 1 - distance / 100)) / (1 + 0.018 * distance * distance)
            const side = -dx * Math.cos(car.yaw) - dz * Math.sin(car.yaw)
            const rate =
              ((s * d.speed - Math.sin(car.course) * car.speed) * dx +
                (-c * d.speed + Math.cos(car.course) * car.speed) * dz) /
              distance
            energy += level
            balance += (level * side) / distance
            approach += level * clamp(rate / 45, -1, 1)
          }
          pose.position.set(x, height - 0.007, z)
          pose.rotation.set(
            Math.atan2(fl + fr - bl - br, 4 * r),
            -yaw,
            Math.atan2(fr + br - fl - bl, 3.2),
            'YXZ',
          )
          pose.updateMatrix()
          const body = bodies[d.model]
          if (body.mesh.count >= capacity || lights.mesh.count >= capacity) continue
          const index = body.mesh.count++,
            i = lights.mesh.count++
          const brake = d.braking ? 1.75 : d.yielding ? 1.2 : 1
          const brakeFlag = d.braking ? 1.0 : d.yielding ? 0.3 : 0.0
          const signalDir = d.signal !== 0 ? d.signal : d.yielding ? 1 : 0
          const chmsl = modelChmsl[d.model]
          body.mesh.setMatrixAt(index, pose.matrix)
          body.mesh.setColorAt(index, d.color)
          body.attr.setXYZ(index, alpha, d.at / model.tire, brake)
          lights.mesh.setMatrixAt(i, pose.matrix)
          lights.attr.setXYZW(i, alpha, Math.min(model.sill - 0.22, 0.92), model.end, brake)
          lampFx.setXYZW(i, signalDir, brakeFlag, d.glareWeight, 0.35)
          lampGeom.setXYZW(i, d.phase, model.halfWidth, chmsl.y, chmsl.z)
        }
      }

      // Arterial Bay Area traffic (Yosemite Dr Rivian Service Center corridor,
      // S Milpitas Blvd, Montague Expy, Calaveras Blvd, Great Mall Pkwy, N Milpitas Blvd).
      for (const aRoute of arterialRoutes) {
        const active = aRoute.activeScratch
        active.length = 0
        for (let i = 0; i < aRoute.drivers.length; i++) {
          const d = aRoute.drivers[i]
          if ((d.tiers & bit) !== 0) active.push(d)
        }
        arterialActive += active.length
        if (active.length === 0) continue

        const pInfo = findPlayerOnArterial(aRoute, car, map, y)
        stepArterial(aRoute, active, seconds, elapsed, pInfo)

        for (let idx = 0; idx < active.length; idx++) {
          const d = active[idx]
          sampleArterial(aRoute, d.at, d.laneSide, d.yieldOffset, center)
          const x = center.x,
            z = center.y,
            dx = car.x - x,
            dz = car.z - z
          const range = dx * dx + dz * dz
          if (range > 460 ** 2) continue
          let alpha = clamp(
            Math.min(d.at / 28, (aRoute.length - d.at) / 28, (460 - Math.sqrt(range)) / 90),
            0,
            1,
          )
          const model = models[d.model],
            r = model.axle
          const back = sampleArterial(aRoute, d.at - r, d.laneSide, d.yieldOffset, a)
          const front = sampleArterial(aRoute, d.at + r, d.laneSide, d.yieldOffset, b)
          const yaw = Math.atan2(b.x - a.x, a.y - b.y)
          const c = Math.cos(yaw),
            s = Math.sin(yaw)
          const h = (p: T.Vector2, rRoad: Road, u: number) => tryRoadHeight(map, p.x + c * u, p.y + s * u, rRoad)
          const fl = h(b, front.road, -0.8),
            fr = h(b, front.road, 0.8),
            bl = h(a, back.road, -0.8),
            br = h(a, back.road, 0.8)
          const height = (fl + fr + bl + br) / 4
          if (!Number.isFinite(height)) continue
          if (range < 15 ** 2 && Math.abs(height - y) < 2.6) {
            const angle = yaw - car.yaw,
              u = Math.abs(Math.cos(angle)),
              v = Math.abs(Math.sin(angle))
            const lateral =
              Math.abs(dx * c + dz * s) - model.halfWidth - (car.spec.width * u + car.spec.length * v) / 2
            const forward =
              Math.abs(dx * s - dz * c) - model.end - (car.spec.length * u + car.spec.width * v) / 2
            alpha *= clamp(Math.max((lateral - 0.2) / 1.15, (forward - 0.6) / 5), 0, 1)
          }
          if (alpha < 0.01) continue
          if (range < 90 * 90) {
            const distance = Math.sqrt(1 + range + 4 * (height - y) ** 2)
            const level =
              (((alpha * d.speed) / 27) * Math.max(0, 1 - distance / 100)) / (1 + 0.018 * distance * distance)
            const side = -dx * Math.cos(car.yaw) - dz * Math.sin(car.yaw)
            const rate =
              ((s * d.speed - Math.sin(car.course) * car.speed) * dx +
                (-c * d.speed + Math.cos(car.course) * car.speed) * dz) /
              distance
            energy += level
            balance += (level * side) / distance
            approach += level * clamp(rate / 45, -1, 1)
          }
          pose.position.set(x, height - 0.007, z)
          pose.rotation.set(
            Math.atan2(fl + fr - bl - br, 4 * r),
            -yaw,
            Math.atan2(fr + br - fl - bl, 3.2),
            'YXZ',
          )
          pose.updateMatrix()
          const body = bodies[d.model]
          if (body.mesh.count >= capacity || lights.mesh.count >= capacity) continue
          const index = body.mesh.count++,
            i = lights.mesh.count++
          const brake = d.braking ? 1.75 : d.yielding ? 1.18 : 1
          const brakeFlag = d.braking ? 1.0 : d.yielding ? 0.2 : 0.0
          const signalDir = d.signal !== 0 ? d.signal : d.yielding ? 1 : 0
          const chmsl = modelChmsl[d.model]
          body.mesh.setMatrixAt(index, pose.matrix)
          body.mesh.setColorAt(index, d.color)
          body.attr.setXYZ(index, alpha, d.at / model.tire, brake)
          lights.mesh.setMatrixAt(i, pose.matrix)
          lights.attr.setXYZW(i, alpha, Math.min(model.sill - 0.22, 0.92), model.end, brake)
          lampFx.setXYZW(i, signalDir, brakeFlag, d.glareWeight, 0.25)
          lampGeom.setXYZW(i, d.phase, model.halfWidth, chmsl.y, chmsl.z)
        }
      }

      if (
        !suppressCanyon &&
        canyonRoutes.length === 0 &&
        map.data.corridor?.loop &&
        map.data.corridor.loop !== builtLoop
      ) {
        builtLoop = map.data.corridor.loop
        canyonRoutes = buildCanyonRoutes(map)
      }
      if (!suppressCanyon && canyonRoutes.length > 0) {
        for (const cRoute of canyonRoutes) {
          const active = cRoute.activeScratch
          active.length = 0
          for (let i = 0; i < cRoute.drivers.length; i++) {
            const d = cRoute.drivers[i]
            if ((d.tiers & bit) !== 0) active.push(d)
          }
          canyonActive += active.length
          if (active.length === 0) continue

          const pInfo = findPlayerOnCanyon(cRoute, car, map, y)
          stepCanyon(cRoute, active, seconds, elapsed, pInfo, counters)

          for (let idx = 0; idx < active.length; idx++) {
            const d = active[idx]
            const row = sampleCanyonRow(cRoute, d.at)
            // Keep reverse drivers off one-way divided segments (e.g. Piedmont Blvd).
            if (cRoute.dir === -1 && (row.road.dir || row.dirClearance <= 2)) continue
            const lat = row.laneOffset + d.yieldOffset
            sampleCanyon(cRoute, d.at, lat, center)
            const x = center.x,
              z = center.y,
              dx = car.x - x,
              dz = car.z - z
            const range = dx * dx + dz * dz
            if (range > 480 ** 2) continue
            let alpha = clamp((480 - Math.sqrt(range)) / 90, 0, 1)
            if (cRoute.dir === -1) alpha *= clamp((row.dirClearance - 2) / 24, 0, 1)
            if (alpha < 0.01) continue
            const model = models[d.model],
              r = model.axle
            const back = sampleCanyon(cRoute, d.at - r, lat, a)
            const front = sampleCanyon(cRoute, d.at + r, lat, b)
            if (cRoute.dir === -1 && (back.road.dir || front.road.dir)) continue
            const yaw = Math.atan2(b.x - a.x, a.y - b.y)
            const c = Math.cos(yaw),
              s = Math.sin(yaw)
            const h = (p: T.Vector2, rRoad: Road, u: number) => tryRoadHeight(map, p.x + c * u, p.y + s * u, rRoad)
            const fl = h(b, front.road, -0.8),
              fr = h(b, front.road, 0.8),
              bl = h(a, back.road, -0.8),
              br = h(a, back.road, 0.8)
            const height = (fl + fr + bl + br) / 4
            if (!Number.isFinite(height)) continue
            if (range < 15 ** 2 && Math.abs(height - y) < 2.6) {
              const angle = yaw - car.yaw,
                u = Math.abs(Math.cos(angle)),
                v = Math.abs(Math.sin(angle))
              const lateral =
                Math.abs(dx * c + dz * s) - model.halfWidth - (car.spec.width * u + car.spec.length * v) / 2
              const forward =
                Math.abs(dx * s - dz * c) - model.end - (car.spec.length * u + car.spec.width * v) / 2
              alpha *= clamp(Math.max((lateral - 0.2) / 1.15, (forward - 0.6) / 5), 0, 1)
            }
            if (alpha < 0.01) continue
            if (range < 90 * 90) {
              const distance = Math.sqrt(1 + range + 4 * (height - y) ** 2)
              const level =
                (((alpha * d.speed) / 27) * Math.max(0, 1 - distance / 100)) / (1 + 0.018 * distance * distance)
              const side = -dx * Math.cos(car.yaw) - dz * Math.sin(car.yaw)
              const rate =
                ((s * d.speed - Math.sin(car.course) * car.speed) * dx +
                  (-c * d.speed + Math.cos(car.course) * car.speed) * dz) /
                distance
              energy += level
              balance += (level * side) / distance
              approach += level * clamp(rate / 45, -1, 1)
            }
            pose.position.set(x, height - 0.007, z)
            pose.rotation.set(
              Math.atan2(fl + fr - bl - br, 4 * r),
              -yaw,
              Math.atan2(fr + br - fl - bl, 3.2),
              'YXZ',
            )
            pose.updateMatrix()
            const body = bodies[d.model]
            if (body.mesh.count >= capacity || lights.mesh.count >= capacity) continue
            const index = body.mesh.count++,
              i = lights.mesh.count++
            const brake = d.braking ? 1.75 : d.yielding || d.avoiding ? 1.32 : 1
            const brakeFlag = d.braking ? 1.0 : d.yielding || d.avoiding ? 0.55 : 0.0
            const signalDir = d.signal !== 0 ? d.signal : d.yielding || d.avoiding ? 1 : 0
            const chmsl = modelChmsl[d.model]
            body.mesh.setMatrixAt(index, pose.matrix)
            body.mesh.setColorAt(index, d.color)
            body.attr.setXYZ(index, alpha, d.at / model.tire, brake)
            lights.mesh.setMatrixAt(i, pose.matrix)
            lights.attr.setXYZW(i, alpha, Math.min(model.sill - 0.22, 0.92), model.end, brake)
            lampFx.setXYZW(i, signalDir, brakeFlag, d.glareWeight, 1.0)
            lampGeom.setXYZW(i, d.phase, model.halfWidth, chmsl.y, chmsl.z)
          }
        }
      }
    }

    for (const { mesh, attr, extraAttrs } of batches) {
      mesh.visible = mesh.count > 0
      if (!mesh.visible) continue
      for (const buffer of [mesh.instanceMatrix, mesh.instanceColor, attr, ...extraAttrs]) {
        if (!buffer) continue
        buffer.clearUpdateRanges()
        buffer.addUpdateRange(0, mesh.count * buffer.itemSize)
        buffer.needsUpdate = true
      }
    }
    const weight = Math.max(0.01, energy)
    return { level: Math.min(1, energy), pan: balance / weight, approach: approach / weight }
  }

  // Diagnostic snapshot of spawned fleet composition across freeway, arterial, and canyon corridors.
  function fleetSnapshot(density: TrafficDensity = currentDensity): FleetVehicleSample[] {
    const bit = DENSITY_BIT[density]
    if (bit === 0) return []
    const out: FleetVehicleSample[] = []
    const hub = BAY_AREA_HOTSPOTS.rivianServiceCenter
    const tmp = new T.Vector2()
    for (const path of paths) {
      for (const d of path.drivers) {
        if ((d.tiers & bit) === 0) continue
        const row = sample(path, d.at, d.latOffset, tmp)
        const spec = BAY_AREA_FLEET[d.model]
        out.push({
          corridor: 'freeway',
          modelId: spec.id,
          brand: spec.brand,
          roadName: row.road.name,
          roadRef: row.road.ref ?? '',
          x: tmp.x,
          z: tmp.y,
          nearRivianHub: Math.hypot(tmp.x - hub.x, tmp.y - hub.z) <= hub.outerRadius,
        })
      }
    }
    for (const aRoute of arterialRoutes) {
      for (const d of aRoute.drivers) {
        if ((d.tiers & bit) === 0) continue
        const row = sampleArterial(aRoute, d.at, d.laneSide, 0, tmp)
        const spec = BAY_AREA_FLEET[d.model]
        out.push({
          corridor: 'arterial',
          modelId: spec.id,
          brand: spec.brand,
          roadName: row.road.name,
          roadRef: row.road.ref ?? '',
          x: tmp.x,
          z: tmp.y,
          nearRivianHub: Math.hypot(tmp.x - hub.x, tmp.y - hub.z) <= hub.outerRadius,
        })
      }
    }
    for (const cRoute of canyonRoutes) {
      for (const d of cRoute.drivers) {
        if ((d.tiers & bit) === 0) continue
        const row = sampleCanyonRow(cRoute, d.at)
        const spec = BAY_AREA_FLEET[d.model]
        out.push({
          corridor: 'canyon',
          modelId: spec.id,
          brand: spec.brand,
          roadName: row.road.name,
          roadRef: row.road.ref ?? '',
          x: row.x,
          z: row.z,
          nearRivianHub: Math.hypot(row.x - hub.x, row.z - hub.z) <= hub.outerRadius,
        })
      }
    }
    return out
  }

  return {
    update,
    stats: (): TrafficStats => ({
      density: currentDensity,
      freewayActive,
      arterialActive,
      canyonActive,
      laneChanges: counters.laneChanges,
      yields: counters.yields,
      avoiding: counters.avoiding,
    }),
    fleetSnapshot,
  }
}
