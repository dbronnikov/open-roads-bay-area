import { civicGround } from '../civicSite.ts'
import { corridor } from '../berryessaPlan.ts'
import { libraryFront } from '../librarySite.ts'
import { bridgeUV } from '../calaveras.ts'
import { STRIDE, bucket, type Point, type Road, type Segment, type Terrain } from '../map.ts'
import type { Batches } from '../batch.ts'
import type { Flat, Plot } from '../ground.ts'
import type { survey } from '../survey.ts'
import { hashPick, hashUnit } from './contract.ts'
import {
  placeBench,
  placeBikeRack,
  placeCurb,
  placeHydrant,
  placeNewsRack,
  placeTrashBin,
  placeUtilityBox,
  placeWheelStop,
  registerMicroPropKit,
} from './microProps.ts'

type StreetSurvey = ReturnType<typeof survey>

const BENCH_COLORS = ['#9c6c4a', '#82634c', '#586673'] as const
const BIKE_RACK_COLORS = ['#4c5561', '#747e8a', '#3e6268'] as const
const NEWS_RACK_COLORS = ['#98bddb', '#d4969c', '#94c0a8'] as const

interface SegCurbInfo {
  turnA: number
  turnB: number
  deadA: boolean
  deadB: boolean
}

interface BendArc {
  pt: Point
  halfW: number
  h0: number
  dH: number
  outSign: -1 | 1
}

interface BulbArc {
  pt: Point
  halfW: number
  outHeading: number
}

interface CurbTopo {
  segInfo: Map<Segment, SegCurbInfo>
  bendsByCell: Map<number, BendArc[]>
  bulbsByCell: Map<number, BulbArc[]>
}

const topoCache = new WeakMap<Terrain, CurbTopo>()

function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a))
}

function isCurbedRoad(road: Road): boolean {
  return !(
    road.freeway ||
    road.deck ||
    road.rural ||
    road.parking ||
    road.bridge ||
    road.tunnel ||
    road.name === 'Calaveras Road'
  )
}

function getCurbTopo(map: Terrain): CurbTopo {
  const cached = topoCache.get(map)
  if (cached) return cached

  const allIncident = new Map<Point, Segment[]>()
  for (const seg of map.segments) {
    if (seg.road.deck) continue
    for (const pt of [seg.a, seg.b]) {
      let list = allIncident.get(pt)
      if (!list) {
        list = []
        allIncident.set(pt, list)
      }
      list.push(seg)
    }
  }

  const boundsCuts = new Set(map.data.boundsCuts)
  const padId = map.data.pad?.[3]
  const isMapEdgeOrPad = (pt: Point) => Boolean(pt[3] && (boundsCuts.has(pt[3]) || pt[3] === padId))

  const segInfo = new Map<Segment, SegCurbInfo>()
  for (const seg of map.segments) {
    if (!isCurbedRoad(seg.road)) continue
    let turnA = 0
    let turnB = 0
    let deadA = false
    let deadB = false

    const listA = allIncident.get(seg.a)
    if (listA) {
      if (listA.length === 1) {
        deadA = !isMapEdgeOrPad(seg.a)
      } else if (listA.length === 2) {
        const other = listA[0] === seg ? listA[1] : listA[0]
        if (isCurbedRoad(other.road)) {
          const hPrev = other.b === seg.a ? other.heading : other.heading + Math.PI
          turnA = wrapAngle(seg.heading - hPrev)
        }
      }
    }

    const listB = allIncident.get(seg.b)
    if (listB) {
      if (listB.length === 1) {
        deadB = !isMapEdgeOrPad(seg.b)
      } else if (listB.length === 2) {
        const other = listB[0] === seg ? listB[1] : listB[0]
        if (isCurbedRoad(other.road)) {
          const hNext = other.a === seg.b ? other.heading : other.heading + Math.PI
          turnB = wrapAngle(hNext - seg.heading)
        }
      }
    }

    if (turnA !== 0 || turnB !== 0 || deadA || deadB) {
      segInfo.set(seg, { turnA, turnB, deadA, deadB })
    }
  }

  const bendsByCell = new Map<number, BendArc[]>()
  const bulbsByCell = new Map<number, BulbArc[]>()

  for (const [pt, list] of allIncident) {
    if (list.length === 1) {
      const arm = list[0]
      if (!isCurbedRoad(arm.road) || isMapEdgeOrPad(pt)) continue
      const outHeading = arm.b === pt ? arm.heading : arm.heading + Math.PI
      const cellKey = bucket(pt[0], pt[1])
      let arr = bulbsByCell.get(cellKey)
      if (!arr) {
        arr = []
        bulbsByCell.set(cellKey, arr)
      }
      arr.push({ pt, halfW: arm.road.width * 0.5, outHeading })
    } else if (list.length === 2) {
      const [s0, s1] = list
      if (!isCurbedRoad(s0.road) || !isCurbedRoad(s1.road)) continue
      if (Math.abs(s0.road.width - s1.road.width) > 1.2) continue
      const h0 = s0.b === pt ? s0.heading : s0.heading + Math.PI
      const h1 = s1.a === pt ? s1.heading : s1.heading + Math.PI
      const dH = wrapAngle(h1 - h0)
      const absDH = Math.abs(dH)
      if (absDH < 0.14 || absDH > 2.8) continue
      const cellKey = bucket(pt[0], pt[1])
      let arr = bendsByCell.get(cellKey)
      if (!arr) {
        arr = []
        bendsByCell.set(cellKey, arr)
      }
      arr.push({
        pt,
        halfW: 0.25 * (s0.road.width + s1.road.width),
        h0,
        dH,
        outSign: dH > 0 ? -1 : 1,
      })
    }
  }

  const topo: CurbTopo = { segInfo, bendsByCell, bulbsByCell }
  topoCache.set(map, topo)
  return topo
}

function inPavingPlot(paving: Plot[], x: number, z: number, pad: number): boolean {
  for (const p of paving) {
    if (p.grass) continue
    const reach = Math.max(p.w, p.d) * 0.5 + pad + 1
    if (Math.abs(p.x - x) > reach || Math.abs(p.z - z) > reach) continue
    const c = Math.cos(p.yaw),
      s = Math.sin(p.yaw)
    const lx = (x - p.x) * c + (z - p.z) * s
    const lz = (z - p.z) * c - (x - p.x) * s
    if (Math.abs(lx) < p.w * 0.5 + pad && Math.abs(lz) < p.d * 0.5 + pad) return true
  }
  return false
}

function nearJunction(map: Terrain, x: number, z: number, extra: number): boolean {
  const b = bucket(x, z)
  for (let dj = -1; dj <= 1; dj++) {
    for (let di = -1; di <= 1; di++) {
      const list = map.junctionTiles.get(b + di + dj * STRIDE)
      if (!list) continue
      for (const j of list) {
        const r = j.radius + extra
        const dx = j.p[0] - x,
          dz = j.p[1] - z
        if (dx * dx + dz * dz < r * r) return true
      }
    }
  }
  return false
}

function nearHardware(streetAssets: StreetSurvey, x: number, z: number, radius: number): boolean {
  const r2 = radius * radius
  const b = bucket(x, z)
  for (let dj = -1; dj <= 1; dj++) {
    for (let di = -1; di <= 1; di++) {
      const cell = streetAssets.get(b + di + dj * STRIDE)
      if (!cell) continue
      if (cell.faces.some((f) => (f.x - x) ** 2 + (f.z - z) ** 2 < r2)) return true
      if (cell.heads.some((c) => (c.x - x) ** 2 + (c.z - z) ** 2 < r2)) return true
      if (cell.lights.some((l) => (l[1] - x) ** 2 + (l[2] - z) ** 2 < r2)) return true
    }
  }
  return false
}

function excludedZone(x: number, z: number): boolean {
  if (civicGround(x, z) || libraryFront(x, z) || corridor(x, z)) return true
  // Calaveras overpass & ramp abutment envelope
  if (x > -435 && x < -305 && z > 25 && z < 160) {
    const { u, s } = bridgeUV(x, z)
    if (Math.abs(u) < 42 && Math.abs(s) < 35) return true
  }
  // Home Depot portico / pickup yard
  if (x > -1485 && x < -1425 && z > 2130 && z < 2295) return true
  return false
}

function sidePoint(seg: Segment, t: number, offset: number): [number, number] {
  return [
    seg.a[0] + seg.dx * t + offset * Math.cos(seg.heading),
    seg.a[1] + seg.dz * t + offset * Math.sin(seg.heading),
  ]
}

function tryPlaceCurbChord(
  batch: Batches,
  map: Terrain,
  decor: Flat,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  inX: number,
  inZ: number,
  overlap: number,
): void {
  const horizLen = Math.hypot(x1 - x0, z1 - z0)
  if (horizLen < 0.34) return
  const cx = 0.5 * (x0 + x1)
  const cz = 0.5 * (z0 + z1)

  if (excludedZone(cx, cz)) return
  if (map.parking?.contains(cx, cz) || map.driveways.contains(cx, cz) || map.rail?.occupied(cx, cz, 2.2)) {
    return
  }
  if (nearJunction(map, cx, cz, 3.3)) return
  if (inPavingPlot(decor.paving, cx, cz, 0.72)) return

  // Confirm midpoint & both ends stay cleanly outside any crossing road's pavement
  if (
    map.closest(cx, cz, 0).margin < 0.08 ||
    map.closest(x0, z0, 0).margin < 0.06 ||
    map.closest(x1, z1, 0).margin < 0.06
  ) {
    return
  }
  if (inPavingPlot(decor.paving, x0, z0, 0.38) || inPavingPlot(decor.paving, x1, z1, 0.38)) {
    return
  }

  const y0 = map.height(x0, z0)
  const y1 = map.height(x1, z1)
  const yMid = map.height(cx, cz)
  const dy = y1 - y0
  // Allow smooth grade-pitched curbs up to ~16% slope (handles 9.3% Seacliff Dr & foothill curves)
  const maxDy = Math.min(0.68, Math.max(0.32, horizLen * 0.165))
  if (Math.abs(dy) > maxDy || Math.abs(yMid - 0.5 * (y0 + y1)) > 0.06) return

  // Local +Z faces inward toward road centerline (inX, inZ); local +X runs along curb
  const curbYaw = Math.atan2(inX, inZ)
  const lxX = Math.cos(curbYaw)
  const lxZ = -Math.sin(curbYaw)
  const alongLocalX = (x1 - x0) * lxX + (z1 - z0) * lxZ
  const dyLocalX = alongLocalX >= 0 ? y1 - y0 : y0 - y1
  const curbRoll = Math.atan2(dyLocalX, horizLen)
  const len3D = Math.hypot(horizLen, dyLocalX) + overlap
  placeCurb(batch, cx, 0.5 * (y0 + y1), cz, curbYaw, Math.max(0.38, len3D), 0.135, 0.24, '#aba59d', curbRoll)
}

function emitArcCurbs(
  batch: Batches,
  map: Terrain,
  decor: Flat,
  cx: number,
  cz: number,
  rCurb: number,
  thetaStart: number,
  sweep: number,
  minChords: number,
): void {
  const absSweep = Math.abs(sweep)
  const arcLen = rCurb * absSweep
  const nChords = Math.max(minChords, Math.ceil(Math.max(arcLen / 1.85, absSweep / 0.36)))
  const halfAlpha = absSweep / (2 * nChords)
  // Place chord vertices slightly outside rCurb so sagitta keeps midpoint cleanly inside painted curb ring
  const rVert = rCurb / Math.cos(halfAlpha * 0.65)

  for (let k = 0; k < nChords; k++) {
    const a0 = thetaStart + (sweep * k) / nChords
    const a1 = thetaStart + (sweep * (k + 1)) / nChords
    const aMid = 0.5 * (a0 + a1)
    const x0 = cx + rVert * Math.cos(a0)
    const z0 = cz + rVert * Math.sin(a0)
    const x1 = cx + rVert * Math.cos(a1)
    const z1 = cz + rVert * Math.sin(a1)
    tryPlaceCurbChord(batch, map, decor, x0, z0, x1, z1, -Math.cos(aMid), -Math.sin(aMid), 0.055)
  }
}

export interface StreetClutterArgs {
  key: number
  batch: Batches
  map: Terrain
  decor: Flat
  streetAssets: StreetSurvey
  collision: (x: number, z: number, r?: number) => boolean
  obstructed?: (x: number, z: number, r: number) => boolean
}

/**
 * Shared citywide street-edge micro-prop & 3D curb pass executed per 192m cell
 * after buildings, storefronts, driveways, and surveyed lamps are placed.
 * Purely visual / non-colliding near pavement so driving trajectories remain untouched.
 */
export function decorateStreetCell({
  key,
  batch,
  map,
  decor,
  streetAssets,
  collision,
  obstructed,
}: StreetClutterArgs): void {
  registerMicroPropKit(batch)
  const topo = getCurbTopo(map)
  const segments = map.segmentTiles.get(key) ?? []
  const bends = topo.bendsByCell.get(key)
  const bulbs = topo.bulbsByCell.get(key)
  if (!segments.length && !bends?.length && !bulbs?.length) return

  const distByRoad = new Map<string, number>()
  const furnDistByRoad = new Map<string, number>()
  const placedProps: [number, number][] = []

  const tooCloseToProp = (x: number, z: number, minDist: number) => {
    const r2 = minDist * minDist
    for (let i = 0; i < placedProps.length; i++) {
      const dx = placedProps[i][0] - x
      const dz = placedProps[i][1] - z
      if (dx * dx + dz * dz < r2) return true
    }
    return false
  }

  for (const seg of segments) {
    const road = seg.road
    if (!isCurbedRoad(road)) continue

    const halfW = road.width * 0.5
    const segLen = seg.l
    if (segLen < 0.45) continue

    // 1. Beveled 3D concrete street curbs along urban street verges, pitched cleanly to terrain grade.
    //    Uses adaptive chord lengths (~1.7–2.25m) on short, curved, or cul-de-sac segments and inner-corner
    //    miter trimming so bends follow road arcs cleanly without protruding chords or gaps.
    const info = topo.segInfo.get(seg)
    const maxTurn = info ? Math.max(Math.abs(info.turnA), Math.abs(info.turnB)) : 0
    const isCurvedOrShort = segLen < 3.6 || maxTurn > 0.06 || Boolean(info?.deadA || info?.deadB)
    const targetChord =
      maxTurn > 0.22 || segLen < 3.2
        ? 1.75
        : isCurvedOrShort
          ? 2.25
          : 3.85
    const overlap = isCurvedOrShort ? 0.045 : 0.02
    const rCurb = halfW + 0.21

    for (const sign of [-1, 1] as const) {
      let trimStart = 0
      let trimEnd = 0
      if (info && sign * info.turnA > 0.14) {
        const miter = rCurb * Math.tan(Math.min(Math.abs(info.turnA) * 0.5, 1.15))
        trimStart = Math.max(0, miter - 0.12) / segLen
      }
      if (info && sign * info.turnB > 0.14) {
        const miter = rCurb * Math.tan(Math.min(Math.abs(info.turnB) * 0.5, 1.15))
        trimEnd = Math.max(0, miter - 0.12) / segLen
      }

      const tMin = Math.min(1, trimStart)
      const tMax = Math.max(0, 1 - trimEnd)
      const effLen = (tMax - tMin) * segLen
      if (effLen < 0.35) continue

      const pieceCount = Math.max(1, Math.round(effLen / targetChord))
      const offset = sign * rCurb
      const inX = -sign * Math.cos(seg.heading)
      const inZ = -sign * Math.sin(seg.heading)

      for (let i = 0; i < pieceCount; i++) {
        const t0 = tMin + ((tMax - tMin) * i) / pieceCount
        const t1 = tMin + ((tMax - tMin) * (i + 1)) / pieceCount
        const [x0, z0] = sidePoint(seg, t0, offset)
        const [x1, z1] = sidePoint(seg, t1, offset)
        tryPlaceCurbChord(batch, map, decor, x0, z0, x1, z1, inX, inZ, overlap)
      }
    }

    if (segLen < 2.2) continue

    // 2. Deterministic urban street-edge fire hydrants (curb-edge furniture zone) &
    //    PG&E utility transformer boxes (strictly BEHIND the 0.46..2.00m pedestrian sidewalk!).
    const prevDist = distByRoad.get(road.name) ?? 0
    distByRoad.set(road.name, prevDist + segLen)
    const spacing = road.rank <= 2 ? 96 : 112
    const k0 = Math.floor(prevDist / spacing)
    const k1 = Math.floor((prevDist + segLen) / spacing)
    if (k1 !== k0) {
      const t = ((k0 + 1) * spacing - prevDist) / segLen
      const pickSeed = Math.round(seg.a[0] * 17 + seg.a[1] * 31 + k0 * 97)
      // On one-way divided arterials (road.dir), place props strictly on the outer right verge (+1), never center medians!
      const sign: -1 | 1 = road.dir ? 1 : hashUnit(pickSeed, 1) < 0.5 ? -1 : 1
      const isHydrant = hashUnit(pickSeed, 2) < 0.68
      const vergeOffset = sign * (halfW + (isHydrant ? 0.54 : 2.58))
      const [px, pz] = sidePoint(seg, t, vergeOffset)

      const hit = map.closest(px, pz, 0)
      const minMargin = isHydrant ? 0.46 : 2.15
      if (
        !excludedZone(px, pz) &&
        !(map.parking?.contains(px, pz) || map.driveways.contains(px, pz) || map.rail?.occupied(px, pz, 2.2)) &&
        !nearJunction(map, px, pz, 5.2) &&
        !inPavingPlot(decor.paving, px, pz, 1.05) &&
        !nearHardware(streetAssets, px, pz, 4.2) &&
        !(collision(px, pz, 1.55) || obstructed?.(px, pz, 1.65)) &&
        !tooCloseToProp(px, pz, 5.0) &&
        hit.margin >= minMargin
      ) {
        const propYaw = -seg.heading - sign * (Math.PI * 0.5)
        const py = map.height(px, pz)
        if (isHydrant) {
          // Classic Santa Clara County yellow fire hydrant (occasional red commercial hydrant)
          const col = road.rank <= 2 && hashUnit(pickSeed, 3) < 0.25 ? '#b93f34' : '#d8aa2c'
          placeHydrant(batch, px, py, pz, propYaw, col)
        } else {
          // Pad-mounted PG&E dark-sage electrical transformer / telecom cabinet (off sidewalk!)
          placeUtilityBox(batch, px, py, pz, propYaw, 1.06, 1.14, 0.88, '#4c6a53')
        }
        placedProps.push([px, pz])
      }
    }

    // 3. Commercial arterial & collector street-furniture pass (benches, steel bike racks, dual newspaper racks)
    //    Strictly behind the 0.46..2.00m pedestrian sidewalk envelope, clear of junctions, driveways & hardware.
    if (road.rank < 1 || segLen < 2.6) continue
    const prevFurn = furnDistByRoad.get(road.name) ?? 0
    furnDistByRoad.set(road.name, prevFurn + segLen)
    const furnSpacing = road.rank >= 2 ? 78 : 118
    const fk0 = Math.floor(prevFurn / furnSpacing)
    const fk1 = Math.floor((prevFurn + segLen) / furnSpacing)
    if (fk1 === fk0) continue

    const ft = ((fk0 + 1) * furnSpacing - prevFurn) / segLen
    const furnSeed = Math.round(seg.a[0] * 29 + seg.a[1] * 43 + fk0 * 131)
    const fSign: -1 | 1 = road.dir ? 1 : hashUnit(furnSeed, 1) < 0.5 ? -1 : 1
    const uKind = hashUnit(furnSeed, 2)
    const kind: 'bench' | 'bike' | 'news' = uKind < 0.44 ? 'bench' : uKind < 0.76 ? 'bike' : 'news'
    const backOffset = kind === 'bench' ? 2.64 : kind === 'bike' ? 2.58 : 2.52
    const minMargin = kind === 'bench' ? 2.25 : kind === 'bike' ? 2.22 : 2.18
    const [fx, fz] = sidePoint(seg, ft, fSign * (halfW + backOffset))

    if (excludedZone(fx, fz)) continue
    if (map.parking?.contains(fx, fz) || map.driveways.contains(fx, fz) || map.rail?.occupied(fx, fz, 2.6)) {
      continue
    }
    if (nearJunction(map, fx, fz, 6.8)) continue
    if (inPavingPlot(decor.paving, fx, fz, 1.45)) continue
    if (nearHardware(streetAssets, fx, fz, 4.8)) continue
    if (collision(fx, fz, 1.8) || obstructed?.(fx, fz, 1.9)) continue
    if (tooCloseToProp(fx, fz, 6.5)) continue

    // Verify center and both lateral ends remain strictly behind the sidewalk and on level verge grade
    const tanX = seg.dx / segLen
    const tanZ = seg.dz / segLen
    const span = kind === 'news' ? 0.55 : 0.88
    const lx0 = fx - tanX * span
    const lz0 = fz - tanZ * span
    const lx1 = fx + tanX * span
    const lz1 = fz + tanZ * span
    if (
      map.closest(fx, fz, 0).margin < minMargin ||
      map.closest(lx0, lz0, 0).margin < minMargin - 0.08 ||
      map.closest(lx1, lz1, 0).margin < minMargin - 0.08
    ) {
      continue
    }
    const yL = map.height(lx0, lz0)
    const yR = map.height(lx1, lz1)
    if (Math.abs(yL - yR) > 0.16) continue

    const fy = map.height(fx, fz)
    const furnYaw = -seg.heading - fSign * (Math.PI * 0.5)
    if (kind === 'bench') {
      const benchCol = hashPick(BENCH_COLORS, furnSeed, 3)
      placeBench(batch, fx, fy, fz, furnYaw, benchCol)
      placedProps.push([fx, fz])

      // Pair arterial transit benches with a matching behind-sidewalk litter receptacle when clear
      if (road.rank >= 2 && hashUnit(furnSeed, 5) < 0.55) {
        const bx = fx + tanX * 1.38
        const bz = fz + tanZ * 1.38
        if (
          !excludedZone(bx, bz) &&
          !(map.parking?.contains(bx, bz) || map.driveways.contains(bx, bz) || map.rail?.occupied(bx, bz, 2.4)) &&
          !nearJunction(map, bx, bz, 6.2) &&
          !inPavingPlot(decor.paving, bx, bz, 1.1) &&
          !nearHardware(streetAssets, bx, bz, 4.2) &&
          !(collision(bx, bz, 1.3) || obstructed?.(bx, bz, 1.4)) &&
          map.closest(bx, bz, 0).margin >= 2.18 &&
          Math.abs(map.height(bx, bz) - fy) < 0.16
        ) {
          placeTrashBin(batch, bx, map.height(bx, bz), bz, furnYaw, '#49525e')
          placedProps.push([bx, bz])
        }
      }
    } else if (kind === 'bike') {
      const rackCol = hashPick(BIKE_RACK_COLORS, furnSeed, 3)
      placeBikeRack(batch, fx, fy, fz, furnYaw, rackCol)
      placedProps.push([fx, fz])
    } else {
      const newsCol = hashPick(NEWS_RACK_COLORS, furnSeed, 3)
      placeNewsRack(batch, fx, fy, fz, furnYaw, newsCol)
      placedProps.push([fx, fz])
    }
  }

  // 1b. Smooth curved outer bend arc curbs where two curbed segments meet at >= 8 deg bend
  if (bends) {
    for (const bend of bends) {
      const baseTheta = bend.outSign === 1 ? bend.h0 : bend.h0 + Math.PI
      emitArcCurbs(batch, map, decor, bend.pt[0], bend.pt[1], bend.halfW + 0.21, baseTheta, bend.dH, 1)
    }
  }

  // 1c. Smooth semicircular cul-de-sac / dead-end bulb curbs (e.g. Yampa Ct, Rosegarden Ct)
  if (bulbs) {
    for (const bulb of bulbs) {
      emitArcCurbs(batch, map, decor, bulb.pt[0], bulb.pt[1], bulb.halfW + 0.21, bulb.outHeading, -Math.PI, 6)
    }
  }
}

/**
 * Places precast concrete wheel stops at the head-in bumper edge of outdoor
 * commercial parking stalls (non-colliding low profile).
 */
export function placeParkingWheelStop(
  batch: Batches,
  map: Terrain,
  stallX: number,
  stallZ: number,
  rowYaw: number,
): void {
  registerMicroPropKit(batch)
  const c = Math.cos(rowYaw),
    s = Math.sin(rowYaw)
  // Local stall head-in line is at lz = -2.53 -> wheel stop inset at lz = -1.82
  const wx = stallX + s * 1.82
  const wz = stallZ - c * 1.82
  if (map.rail?.occupied(wx, wz, 1.5)) return
  placeWheelStop(batch, wx, map.height(wx, wz), wz, -rowYaw, '#b0aba2')
}
