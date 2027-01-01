import { Driveways } from './driveways.ts'
import { sierraAisle } from './sierraParking.ts'
import type { TrafficControl } from './controls.ts'
import {
  bridgeHeight,
  bridgeUV,
  calaverasDeck,
  cloverMeters,
  crossing,
  gradeApproaches,
  halfSpan,
  surveySection,
  type Section,
} from './calaveras.ts'
import { Parking, drivewayFlare, type ParkingPlan } from './parking.ts'
export type Point = [number, number, number, number?] // easting, southing, elevation, original id
export type Road = {
  region?: string
  rural?: boolean
  way: number
  name: string
  lanes: number
  dir: boolean
  width: number
  chain: number[]
  rank: number
  unnamed?: boolean
  layer?: number
  bridge?: string
  tunnel?: string
  parking?: 'aisle' | 'access'
  mouth?: number
  component?: number
  deck?: boolean
  freeway?: 'main' | 'ramp'
  ref?: string
  destination?: string
  destRef?: string
  exit?: string
  station?: number
  hov?: boolean
}
export type Streets = {
  corridor?: import('./corridor.ts').Corridor
  bounds: { x: number; z: number; nx: number; nz: number; size: number; step: number }
  points: Point[]
  profiles: Road[]
  controls?: TrafficControl[]
  routes: { start: number[]; loop: number[]; hill: number[] }
  boundary: [number, number][]
  boundsCuts: number[]
  exits: Record<number, { ref?: string; unsigned_ref?: string; noref?: string; highway: string }>

  heightOffset: number
  pad: Point
  padRadius: number
  padHeading: number
}
export type Segment = {
  clover?: [Section, Section]
  bank?: [number, number] // signed cross-slope tan(angle) at [start, end]; + helps right turn
  a: Point
  b: Point
  road: Road
  dx: number
  dz: number
  l: number
  heading: number
  at: number
}
export type Junction = { p: Point; arms: Segment[]; names: string[]; radius: number }
export type Hit = { seg: Segment; d: number; x: number; z: number; t: number; margin: number }
export const landmarkIds = new Set([
  252246859, 174701538, 117914878, 158925764, 158925759, 157811593, 129081203, 129081204, 129081223,
  129081224, 129081225, 394227414,
])

export type Lot = {
  // Offsets into the local Uint16 roof buffer. A fitted model and
  // a procedural fallback are deliberately distinct in the atlas.
  suites?: import('./commerce.ts').Merchant[]
  plan?: [number, number][]
  roof?: number
  fallback?: number
  custom?: boolean
  omitted?: boolean
  survey?: number
  rgb?: number
  base?: number
  home?: boolean
  osmId: number
  type: string
  name?: string
  levels?: number
  height?: number
  ring: [number, number][]
  sport?: string
}
export type Lots = {
  directory?: import('./commerce.ts').Directory
  buildings: Lot[]
  grounds: Lot[]
  trees?: [number, number, number][]
}
export const sq = (x: number) => x * x
export function distance(a: Point, b: Point) {
  return Math.hypot(a[0] - b[0], a[1] - b[1])
}
export function projection(s: Segment, x: number, z: number) {
  return Math.min(1, Math.max(0, ((x - s.a[0]) * s.dx + (z - s.a[1]) * s.dz) / (s.l * s.l)))
}
export function segDist(s: Segment, x: number, z: number) {
  const t = projection(s, x, z)
  return Math.hypot(x - s.a[0] - s.dx * t, z - s.a[1] - s.dz * t)
}
export const STRIDE = 100000
export function bucket(x: number, z: number, s = 192) {
  return Math.floor(x / s) + Math.floor(z / s) * STRIDE
}
export function put<T>(bins: Map<number, T[]>, key: number, value: T) {
  let a = bins.get(key)
  if (!a) {
    a = []
    bins.set(key, a)
  }
  a.push(value)
}
export function local<T>(bins: Map<number, T[]>, x: number, z: number, r: number) {
  const result: T[] = []
  for (let j = Math.floor((z - r) / 192); j <= Math.floor((z + r) / 192); j++)
    for (let i = Math.floor((x - r) / 192); i <= Math.floor((x + r) / 192); i++) {
      const a = bins.get(i + STRIDE * j)
      if (a) for (const item of a) result.push(item)
    }
  return result
}
export class Terrain {
  readonly driveways = new Driveways()
  rail?: import('./railPlan.ts').RailPlan
  tiles = new Map<number, Road[]>()
  segmentTiles = new Map<number, Segment[]>()
  controlTiles = new Map<number, TrafficControl[]>()
  junctionTiles = new Map<number, Junction[]>()
  decks = new Map<number, Segment[]>()
  hasCalaveras = false
  deckEnds = new Map<Point, Segment[]>()
  data: Streets
  grid: Uint16Array
  width: number
  segments: Segment[] = []
  junctions: Junction[] = []
  ends: { arm: Segment; p: Point }[] = []
  buckets = new Map<number, Segment[]>()
  private returns = new Map<Road, { end: Segment; start: Segment }>()
  private lotFallbacks = new Map<number, Segment[]>()
  parking?: Parking
  constructor(data: Streets, grid: Uint16Array, plan?: ParkingPlan) {
    this.data = data
    this.grid = grid
    const { bounds } = data
    this.width = (bounds.nx * bounds.size) / bounds.step + 1
    if (plan) {
      this.parking = new Parking(plan)
      this.data = this.parking.connect(data, plan, (x, z) => this.height(x, z))
    }
    const { profiles, points } = this.data
    const incident = new Map<number, Segment[]>()
    for (const road of profiles) {
      const touched = new Set<number>()
      for (const index of road.chain) {
        const p = points[index],
          k = bucket(p[0], p[1])
        if (!touched.has(k)) {
          put(this.tiles, k, road)
          touched.add(k)
        }
      }
      let at = 0
      for (let i = 1; i < road.chain.length; i++) {
        const ai = road.chain[i - 1],
          bi = road.chain[i],
          a = points[ai],
          b = points[bi]
        const dx = b[0] - a[0],
          dz = b[1] - a[1],
          l = Math.hypot(dx, dz)
        const s: Segment = { a, b, dx, dz, l, road, at, heading: Math.atan2(dx, -dz) }
        const begin = road.freeway && surveySection(road, i - 1)
        if (begin) s.clover = [begin, surveySection(road, i)!]
        this.segments.push(s)
        if (road.deck) put(this.decks, road.way, s)
        if (road.parking) {
          // Parking segments are straight but may extend across several tiles.
          for (let t = 0.5; t * 64 < l; t++) {
            const k = bucket(a[0] + (dx * t * 64) / l, a[1] + (dz * t * 64) / l)
            if (!touched.has(k)) put(this.tiles, k, road)
            touched.add(k)
          }
        } else put(this.segmentTiles, bucket(a[0], a[1]), s)
        for (
          let j = Math.floor((Math.min(a[1], b[1]) - 35) / 48);
          j <= Math.floor((Math.max(a[1], b[1]) + 35) / 48);
          j++
        ) {
          for (
            let k = Math.floor((Math.min(a[0], b[0]) - 35) / 48);
            k <= Math.floor((Math.max(a[0], b[0]) + 35) / 48);
            k++
          ) {
            const key = k + STRIDE * j
            if (!this.buckets.has(key)) this.buckets.set(key, [])
            this.buckets.get(key)!.push(s)
          }
        }
        for (const id of [ai, bi])
          if (!road.parking && points[id][3]) {
            if (!incident.has(id)) incident.set(id, [])
            incident.get(id)!.push(s)
          }
        at += l
      }
    }
    for (const segments of this.decks.values()) {
      const first = segments[0],
        last = segments.at(-1)!
      this.deckEnds.set(first.a, incident.get(first.road.chain[0])!)
      this.deckEnds.set(last.b, incident.get(last.road.chain.at(-1)!)!)
    }
    for (const [id, arms] of incident) {
      const names = Array.from(new Set(arms.map((s) => s.road.name)))
      if (arms.length > 2)
        this.junctions.push({
          p: points[id],
          arms,
          names,
          radius: Math.max(...arms.map((s) => s.road.width / 2)),
        })
      if (arms.length === 1) this.ends.push({ arm: arms[0], p: points[id] })
    }
    // The outbound and returning motorway cuts need not be abreast.
    // Pair them for map-edge recovery only. GPS never gets a fictitious turn.
    const starts = this.ends.filter((e) => e.p === e.arm.a && e.arm.road.freeway === 'main')
    for (const { arm, p } of this.ends) {
      if (arm.road.freeway !== 'main' || arm.b !== p || !data.boundsCuts.includes(p[3]!)) continue
      const back = starts.find((e) => e.arm.road.ref === arm.road.ref && distance(p, e.p) < 350)
      if (back) this.returns.set(arm.road, { end: arm, start: back.arm })
    }
    this.hasCalaveras = !!this.decks.get(51383538)?.[0].clover
    if (this.hasCalaveras) gradeApproaches(this)
    for (const c of [...(data.controls ?? []), ...cloverMeters(this)])
      put(this.controlTiles, bucket(c.x, c.z), c)
    for (const j of this.junctions) put(this.junctionTiles, bucket(j.p[0], j.p[1]), j)
    this.computeSuperelevation()
  }
  // Derive smooth Caltrans-style curvature banking for freeway ramps, mainline
  // curves, and rural canyon roads whose baked elevation grid is cross-flat.
  private computeSuperelevation() {
    const byWay = new Map<number, Segment[]>()
    for (const s of this.segments) {
      if (!s.road.freeway && !s.road.rural) continue
      let list = byWay.get(s.road.way)
      if (!list) {
        list = []
        byWay.set(s.road.way, list)
      }
      list.push(s)
    }
    const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
    const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
    for (const segs of byWay.values()) {
      const n = segs.length
      if (n < 2) continue
      const road = segs[0].road
      const gain = road.freeway === 'ramp' ? 3.6 : road.freeway === 'main' ? 4.0 : 1.6
      const maxE = road.freeway === 'ramp' ? 0.095 : road.freeway === 'main' ? 0.06 : 0.04
      const raw = new Float64Array(n + 1)
      for (let i = 1; i < n; i++) {
        const prev = segs[i - 1]
        const next = segs[i]
        if (prev.b !== next.a) continue
        const dH = wrap(next.heading - prev.heading)
        const ds = Math.max(1, 0.5 * (prev.l + next.l))
        raw[i] = clamp((dH / ds) * gain, -maxE, maxE)
      }
      // 3-point weighted smooth; fade ends toward zero so transitions are seamless.
      const smooth = new Float64Array(n + 1)
      for (let i = 1; i < n; i++) {
        smooth[i] = 0.25 * raw[i - 1] + 0.5 * raw[i] + 0.25 * raw[i + 1]
      }
      for (let i = 0; i < n; i++) {
        const e0 = smooth[i]
        const e1 = smooth[i + 1]
        if (Math.abs(e0) > 0.002 || Math.abs(e1) > 0.002) {
          segs[i].bank = [e0, e1]
        }
      }
    }
  }
  roadBank(seg: Segment, t: number, yaw: number): number {
    if (!seg.bank) return 0
    const u = Math.max(0, Math.min(1, t))
    const slope = seg.bank[0] + (seg.bank[1] - seg.bank[0]) * u
    return Math.atan(slope) * Math.cos(yaw - seg.heading)
  }
  roadsNear(x: number, z: number, r: number) {
    return Array.from(new Set(local(this.tiles, x, z, r + 6)))
  }
  // The indexed mesh splits every square along the SW–NE diagonal.
  height(x: number, z: number) {
    const { x: x0, z: z0, step, nz, size } = this.data.bounds,
      w = this.width,
      grid = this.grid
    if (this.data.corridor && x > x0 + step * (w - 1)) return this.data.corridor.height(x, z)
    const u = Math.max(0, Math.min(w - 1.00001, (x - x0) / step)),
      v = Math.max(0, Math.min((nz * size) / step - 0.00001, (z - z0) / step))
    const i = Math.floor(u),
      j = Math.floor(v),
      a = u - i,
      b = v - j,
      p = i + w * j
    return (
      -this.data.heightOffset +
      0.02 *
        (a + b <= 1
          ? grid[p] * (1 - a - b) + grid[p + 1] * a + grid[p + w] * b
          : grid[p + w + 1] * (a + b - 1) + grid[p + 1] * (1 - b) + grid[p + w] * (1 - a))
    )
  }
  near(x: number, z: number) {
    return this.buckets.get(Math.floor(x / 48) + STRIDE * Math.floor(z / 48)) || []
  }
  closest(x: number, z: number, level?: number): Hit {
    let best = Infinity,
      seg = this.segments[0],
      t = 0,
      px = 0,
      pz = 0,
      margin = Infinity
    // Street profiles are indexed before the parking layer. An entrance
    // can reach across the lane center, but it must not steal street GPS.
    let onStreet = false
    let onVista: boolean | undefined
    for (const s of level ? this.decks.get(level)! : this.near(x, z)) {
      if (level === 0 && s.road.deck) continue
      // Here the mapped service line describes direction, not a fixed-width
      // strip of pavement. Its round end caps and generic driveway flares
      // must never extend onto a trail, the median or the valley slope.
      const vista = s.road.way === sierraAisle
      if (vista && (onStreet || !(onVista ??= this.parking?.contains(x, z) ?? false))) continue
      const k = projection(s, x, z),
        u = s.a[0] + s.dx * k,
        v = s.a[1] + s.dz * k,
        d = Math.hypot(x - u, z - v)
      if (!s.road.parking && d <= s.road.width * 0.5) onStreet = true
      // A narrow parallel ramp may have the closest centreline while
      // the tires are still well inside a wide main carriageway.
      const onWideRoad = level === 0 && (s.road.freeway || seg.road.freeway)
      const inside = d <= s.road.width * 0.5
      const wasInside = best <= seg.road.width * 0.5
      const nearer = onWideRoad && inside !== wasInside ? inside : d < best
      if ((nearer || (vista && !seg.road.parking)) && !(s.road.parking && onStreet)) {
        best = d
        seg = s
        t = k
        px = u
        pz = v
      }
      let edge = d - s.road.width / 2
      if (s.clover && !s.road.deck) {
        const [a, b] = s.clover
        const key = (z - v) * s.dx - (x - u) * s.dz > 0 ? 'right' : 'left'
        edge = d - (a[key] + (b[key] - a[key]) * k)
      }
      const mouth = s.road.mouth
      if (mouth && !vista && k > 0 && k < 1) {
        const from = mouth & 1 ? k : 1,
          to = mouth & 2 ? 1 - k : 1
        edge -= drivewayFlare(Math.min(from, to) * s.l)
      }
      margin = Math.min(margin, edge)
    }
    const { pad, padRadius } = this.data
    if (padRadius) margin = Math.min(margin, Math.hypot(pad[0] - x, pad[1] - z) - padRadius)
    return { seg, x: px, z: pz, t, d: best, margin }
  }
  // At a flyover the lower carriageway can be closer to a bridge end
  // than its own shoulder. Transfers require a shared approach and a
  // crossing of the abutment plane, in either driving direction.
  private pastEnd(x: number, z: number, hit: Hit) {
    const spans = this.decks.get(hit.seg.road.way)!
    const first = spans[0],
      last = spans.at(-1)!
    if (hit.seg === first && (x - first.a[0]) * first.dx + (z - first.a[1]) * first.dz < -1e-7) return first.a
    if (hit.seg === last && (x - last.b[0]) * last.dx + (z - last.b[1]) * last.dz > 1e-7) return last.b
  }
  private across(end: Point, x: number, z: number, road: Road) {
    let next: Hit | undefined
    for (const s of this.deckEnds.get(end) ?? []) {
      if (!s.road.deck || s.road.way === road.way) continue
      const along = (((x - end[0]) * s.dx + (z - end[1]) * s.dz) * (s.a === end ? 1 : -1)) / s.l
      if (along < (road.deck ? -1.5 : 0) || along > 3) continue
      const h = this.closest(x, z, s.road.way)
      if (h.margin < 0.5 && (!next || h.d < next.d)) next = h
    }
    return next
  }
  driveHit(x: number, z: number, road?: Road): Hit {
    if (!road) return this.pavement(this.closest(x, z), x, z)
    const clover = this.hasCalaveras && crossing(this, x, z, road)
    if (clover) return clover
    if (road.deck) {
      const hit = this.closest(x, z, road.way)
      const end = this.pastEnd(x, z, hit)
      if (!end) {
        // The Montague exit splits while still on the viaduct. Both
        // branches share pavement until their shoulders separate.
        const first = this.decks.get(road.way)![0].a
        const arms = this.deckEnds.get(first)
        if (arms && arms.length > 2) {
          for (const s of arms) {
            if (s.a !== first || !s.road.deck || s.road.way === road.way) continue
            const other = this.closest(x, z, s.road.way)
            if (other.d < hit.d && other.margin < 0 && !this.pastEnd(x, z, other)) return other
          }
        }
        return hit
      }
      const adjacent = this.across(end, x, z, road)
      if (adjacent) return adjacent
    } else if (this.deckEnds.size && !road.parking) {
      for (const i of [road.chain[0], road.chain.at(-1)!]) {
        const p = this.data.points[i]
        if (!this.deckEnds.has(p)) continue
        const adjacent = this.across(p, x, z, road)
        if (adjacent) return adjacent
      }
    }
    return this.pavement(this.closest(x, z, 0), x, z)
  }
  private pavement(hit: Hit, x: number, z: number) {
    // The entire paved apron drives normally, including unoccupied bays.
    // Navigation and R still project onto a real lane, not the stall.
    if (hit.margin > -1 && (this.parking?.contains(x, z) || this.driveways.contains(x, z))) {
      hit.margin = -1
      if (!Number.isFinite(hit.d)) {
        // A large open apron can extend beyond the road lookup radius.
        // Cache adjacent candidates so idling here is as cheap as driving.
        const key = bucket(x, z, 48)
        let options = this.lotFallbacks.get(key)
        if (!options) {
          const near = new Set<Segment>()
          for (let i = -2; i <= 2; i++)
            for (let j = -2; j <= 2; j++)
              for (const s of this.buckets.get(key + i + STRIDE * j) ?? []) if (!s.road.deck) near.add(s)
          options = near.size ? [...near] : this.segments
          this.lotFallbacks.set(key, options)
        }
        for (const s of options) {
          if (s.road.deck) continue
          const t = projection(s, x, z),
            u = s.a[0] + s.dx * t,
            v = s.a[1] + s.dz * t
          const d = (x - u) ** 2 + (z - v) ** 2
          if (d < hit.d * hit.d) hit = { seg: s, x: u, z: v, t, d: Math.sqrt(d), margin: -1 }
        }
      }
    }
    return hit
  }
  roadHeight(x: number, z: number, road: Road) {
    if (!road.deck) return this.height(x, z)
    if (this.hasCalaveras && calaverasDeck(road.way)) {
      const { u, s } = bridgeUV(x, z)
      return Math.abs(s) <= halfSpan ? bridgeHeight(u, s) : this.height(x, z)
    }
    let hit = this.closest(x, z, road.way)
    const end = this.pastEnd(x, z, hit)
    if (end) {
      const adjacent = this.across(end, x, z, road)
      if (!adjacent) return this.height(x, z)
      hit = adjacent
    }
    const { seg, t } = hit
    return seg.a[2] + (seg.b[2] - seg.a[2]) * t
  }
  freewayReturn(x: number, z: number, road: Road, inset = 0) {
    const pair = this.returns.get(road)
    if (!pair) return
    const { end, start } = pair
    if ((x - end.b[0]) * end.dx + (z - end.b[1]) * end.dz < -inset * end.l) return
    const gap = Math.min(start.road.width / 2 - 2, start.road.lanes % 2 ? 0 : 1.8)
    const yaw = start.heading
    return {
      road: start.road,
      yaw,
      x: start.a[0] + 10 * Math.sin(yaw) + gap * Math.cos(yaw),
      z: start.a[1] - 10 * Math.cos(yaw) + gap * Math.sin(yaw),
    }
  }
  spawn() {
    const [a, b] = this.data.routes.start.map((i) => this.data.points[i])
    const yaw = Math.atan2(b[0] - a[0], a[1] - b[1])
    return { x: a[0] + Math.cos(yaw) * 2.2, z: a[1] + Math.sin(yaw) * 2.2, yaw }
  }
  safe(x: number, z: number, yaw: number, previous?: Road) {
    const station = !previous?.deck && this.parking?.stationAt(x, z)
    if (station) return { x: station.x, z: station.z, yaw: station.yaw }
    const h = this.driveHit(x, z, previous)
    if (h.margin > 18 || !Number.isFinite(h.d)) return this.spawn()
    // At the end of a cul-de-sac or a cropped road, point the car back into
    // the world. The arcade controls also allow leaving a cut one-way road.
    for (const end of this.ends) {
      const { p, arm } = end
      if (arm.road !== h.seg.road || p[3] === this.data.pad[3] || Math.hypot(h.x - p[0], h.z - p[1]) > 5)
        continue
      const heading = arm.heading + (arm.b === p ? Math.PI : 0)
      const inset = Math.min(3.5, arm.l * 0.7)
      return { x: p[0] + inset * Math.sin(heading), z: p[1] - inset * Math.cos(heading), yaw: heading }
    }
    let dir = h.seg.heading
    if (!h.seg.road.dir && Math.cos(yaw - dir) < 0) dir += Math.PI
    if (this.data.padRadius && Math.hypot(this.data.pad[0] - x, this.data.pad[1] - z) < 22) dir = this.data.padHeading + Math.PI
    const shift = h.seg.road.freeway
      ? h.seg.road.lanes % 2
        ? 0
        : 1.8
      : h.seg.road.dir || h.seg.road.parking
        ? 0
        : h.seg.road.rural ? (h.seg.road.lanes === 1 ? 0 : h.seg.road.width / 4) : 2.1
    return { x: h.x + shift * Math.cos(dir), z: h.z + shift * Math.sin(dir), yaw: dir }
  }
  route(name: keyof Streets['routes']): Point[] {
    return this.data.routes[name].map((i) => this.data.points[i])
  }
}
