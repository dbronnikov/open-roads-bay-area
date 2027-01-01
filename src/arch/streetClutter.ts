import { civicGround } from '../civicSite.ts'
import { corridor } from '../berryessaPlan.ts'
import { libraryFront } from '../librarySite.ts'
import { bridgeUV } from '../calaveras.ts'
import { STRIDE, bucket, type Segment, type Terrain } from '../map.ts'
import type { Batches } from '../batch.ts'
import type { Flat, Plot } from '../ground.ts'
import type { survey } from '../survey.ts'
import { hashUnit } from './contract.ts'
import { placeCurb, placeHydrant, placeUtilityBox, placeWheelStop, registerMicroPropKit } from './microProps.ts'

type StreetSurvey = ReturnType<typeof survey>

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
  const segments = map.segmentTiles.get(key)
  if (!segments || !segments.length) return

  const distByRoad = new Map<string, number>()

  for (const seg of segments) {
    const road = seg.road
    if (
      road.freeway ||
      road.deck ||
      road.rural ||
      road.parking ||
      road.bridge ||
      road.tunnel ||
      road.name === 'Calaveras Road'
    ) {
      continue
    }

    const halfW = road.width * 0.5
    const segLen = seg.l
    if (segLen < 2.2) continue

    // 1. Beveled 3D concrete street curbs along urban street verges, pitched cleanly to terrain grade!
    //    Centered on ground.ts's painted curb strip (halfW + 0.06..0.375 -> center halfW + 0.21).
    //    Strictly skip intersections, driveways, parking mouths, rail crossings, and sharp vertical kinks.
    const pieceCount = Math.max(1, Math.round(segLen / 3.9))
    const pieceLen = segLen / pieceCount
    for (const sign of [-1, 1] as const) {
      const curbYaw = -seg.heading - sign * (Math.PI * 0.5)
      const offset = sign * (halfW + 0.21)

      for (let i = 0; i < pieceCount; i++) {
        const t0 = i / pieceCount
        const tMid = (i + 0.5) / pieceCount
        const t1 = (i + 1) / pieceCount
        const [cx, cz] = sidePoint(seg, tMid, offset)
        if (excludedZone(cx, cz)) continue
        if (map.parking?.contains(cx, cz) || map.driveways.contains(cx, cz) || map.rail?.occupied(cx, cz, 2.2)) {
          continue
        }
        if (nearJunction(map, cx, cz, 3.3)) continue
        if (inPavingPlot(decor.paving, cx, cz, 0.72)) continue

        const [x0, z0] = sidePoint(seg, t0, offset)
        const [x1, z1] = sidePoint(seg, t1, offset)
        // Confirm midpoint & both ends stay cleanly outside any crossing road's pavement
        if (
          map.closest(cx, cz, 0).margin < 0.08 ||
          map.closest(x0, z0, 0).margin < 0.06 ||
          map.closest(x1, z1, 0).margin < 0.06
        ) {
          continue
        }
        if (inPavingPlot(decor.paving, x0, z0, 0.38) || inPavingPlot(decor.paving, x1, z1, 0.38)) {
          continue
        }

        const y0 = map.height(x0, z0)
        const y1 = map.height(x1, z1)
        const yMid = map.height(cx, cz)
        const dy = y1 - y0
        // Allow smooth grade-pitched curbs up to ~14% slope; skip only extreme cliffs or sharp kinks
        if (Math.abs(dy) > 0.62 || Math.abs(yMid - 0.5 * (y0 + y1)) > 0.06) continue

        // Local +X points along -T when sign === +1 (toward P0) and along +T when sign === -1 (toward P1)
        const dyLocalX = sign === 1 ? y0 - y1 : y1 - y0
        const curbRoll = Math.atan2(dyLocalX, pieceLen)
        const len3D = Math.hypot(pieceLen, dyLocalX) + 0.02
        placeCurb(batch, cx, 0.5 * (y0 + y1), cz, curbYaw, Math.max(0.6, len3D), 0.135, 0.24, '#aba59d', curbRoll)
      }
    }

    // 2. Deterministic urban street-edge fire hydrants (curb-edge furniture zone) &
    //    PG&E utility transformer boxes (strictly BEHIND the 0.46..2.00m pedestrian sidewalk!).
    const prevDist = distByRoad.get(road.name) ?? 0
    distByRoad.set(road.name, prevDist + segLen)
    const spacing = road.rank <= 2 ? 96 : 112
    const k0 = Math.floor(prevDist / spacing)
    const k1 = Math.floor((prevDist + segLen) / spacing)
    if (k1 === k0) continue

    const t = ((k0 + 1) * spacing - prevDist) / segLen
    const pickSeed = Math.round(seg.a[0] * 17 + seg.a[1] * 31 + k0 * 97)
    // On one-way divided arterials (road.dir), place props strictly on the outer right verge (+1), never center medians!
    const sign: -1 | 1 = road.dir ? 1 : hashUnit(pickSeed, 1) < 0.5 ? -1 : 1
    const isHydrant = hashUnit(pickSeed, 2) < 0.68
    const vergeOffset = sign * (halfW + (isHydrant ? 0.54 : 2.58))
    const [px, pz] = sidePoint(seg, t, vergeOffset)

    if (excludedZone(px, pz)) continue
    if (map.parking?.contains(px, pz) || map.driveways.contains(px, pz) || map.rail?.occupied(px, pz, 2.2)) {
      continue
    }
    if (nearJunction(map, px, pz, 5.2)) continue
    if (inPavingPlot(decor.paving, px, pz, 1.05)) continue
    if (nearHardware(streetAssets, px, pz, 4.2)) continue
    if (collision(px, pz, 1.55) || obstructed?.(px, pz, 1.65)) continue

    const hit = map.closest(px, pz, 0)
    const minMargin = isHydrant ? 0.46 : 2.15
    if (hit.margin < minMargin) continue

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
