import { civicGround } from './civicSite'
import { DrivewayExclusions } from './drivewayExclusions'
import { yardPlanting } from './yardSurface'
import { hollowEdge } from './calaverasHollow'
import { sierraFields } from './sierraFields'
import { sierraLandmarks } from './sierraLandmarks'
import { habitat } from './sierraData'
import { levin } from './levin'
import { starliteGrove } from './starliteSite'
import { crownDetail, desktopCrowns } from './streetscape/crowns'
import { corridor } from './berryessaPlan'
import { bridgeUV, bridgePoint } from './calaveras'
import { calaverasCanopy } from './calaverasCanopy'
import { calaverasPiers } from './calaverasDeck'
import { drawControl } from './controlModels'
import { libraryFront, libraryId } from './librarySite'
import { garageColumns, garageYaw } from './mallGarage'
import { fuelBuildings } from './stations'
import { populate } from './parkingScene'
import type { Row } from './parking'
import { bayBase, bayPoint, bayYaw, prepareBay } from './playerBay'
import * as T from 'three'
import { STRIDE, bucket, put, segDist, type Lot, type Lots, type Terrain, type Segment } from './map'
import type { Flat } from './ground'
import { Batches, type Plant } from './batch'
import { halo } from './signs'
import { survey } from './survey'
import { campusBuildings } from './campusSites'
import { BarrierGrid, type BarrierContact } from './barrier'
import { registerMicroPropKit } from './arch/microProps'
import { decorateStreetCell } from './arch/streetClutter'
import {
  DISTRICT_REGISTRY,
  PREFETCH_MARGIN,
  STARTUP_PRELOAD_MARGIN,
  cellIntersectsBounds,
  districtsNear,
  ensureDistrict,
  getLoadedDistricts,
  preloadDistricts,
  type DistrictId,
  type DistrictModules,
} from './districtLoader'
import type { freewayPlan as FreewayPlanFn } from './freeway'

export { preloadDistricts }

const pi = Math.PI

// Distant foliage keeps the instance's placement, dimensions and tint.
// Lightweight layered canopy LODs replace the old 5–7-sided cylinders with
// smooth canopy-transferred normals and tiered silhouette pads.
function crown(kind: Plant) {
  const pos: number[] = []
  const norm: number[] = []
  const col: number[] = []
  const uvs: number[] = []
  const idx: number[] = []
  const vA = new T.Vector3()
  const vB = new T.Vector3()
  const vC = new T.Vector3()
  const nA = new T.Vector3()
  const nB = new T.Vector3()
  const nC = new T.Vector3()
  const leafCu = kind === 'cypress' ? 0.75 : 0.25
  const leafCv = kind === 'shrub' ? 0.75 : 0.25
  const leafR = kind === 'cypress' ? 0.045 : 0.075

  function addVert(p: T.Vector3, n: T.Vector3, color: T.Color, u = leafCu, v = leafCv): number {
    const id = pos.length / 3
    pos.push(p.x, p.y, p.z)
    norm.push(n.x, n.y, n.z)
    col.push(color.r, color.g, color.b)
    uvs.push(u, v)
    return id
  }

  function pushTri(
    a: T.Vector3,
    b: T.Vector3,
    d: T.Vector3,
    na: T.Vector3,
    nb: T.Vector3,
    nd: T.Vector3,
    ca: T.Color,
    cb: T.Color,
    cd: T.Color,
  ) {
    idx.push(
      addVert(a, na, ca, leafCu, leafCv),
      addVert(b, nb, cb, leafCu - 0.04, leafCv + 0.04),
      addVert(d, nd, cd, leafCu + 0.04, leafCv + 0.04),
    )
  }

  function addTrunk(rBot: number, rTop: number, y0: number, y1: number, sides: number, loHex: number, hiHex: number) {
    const lo = new T.Color(loHex)
    const hi = new T.Color(hiHex)
    const rowBot: number[] = []
    const rowTop: number[] = []
    for (let i = 0; i < sides; i++) {
      const a0 = (i * 2 * pi) / sides
      const c0 = Math.cos(a0), s0 = Math.sin(a0)
      nA.set(c0, 0.05, s0).normalize()
      const uVal = 0.54 + (i / sides) * 0.42
      rowBot.push(addVert(vA.set(c0 * rBot, y0, s0 * rBot), nA, lo, uVal, 0.54))
      rowTop.push(addVert(vB.set(c0 * rTop, y1, s0 * rTop), nA, hi, uVal, 0.94))
    }
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides
      idx.push(rowBot[i], rowTop[i], rowBot[j], rowBot[j], rowTop[i], rowTop[j])
    }
  }

  function addTierPad(
    cx: number,
    cy: number,
    cz: number,
    rx: number,
    ry: number,
    rz: number,
    crownY: number,
    sides: number,
    lowHex: number,
    midHex: number,
    hiHex: number,
    phase = 0,
  ) {
    const lowCol = new T.Color(lowHex)
    const midCol = new T.Color(midHex)
    const hiCol = new T.Color(hiHex)
    const topId = addVert(vA.set(cx, cy + ry, cz), nA.set(0, 1, 0), hiCol, leafCu, leafCv + leafR)
    const botId = addVert(vB.set(cx, cy - ry * 0.72, cz), nB.set(0, -1, 0), lowCol, leafCu, leafCv - leafR)
    const rimIds: number[] = []
    for (let i = 0; i < sides; i++) {
      const a = phase + (i * 2 * pi) / sides
      const scallop = 1 + 0.1 * Math.sin(a * 3 + phase)
      vC.set(cx + Math.cos(a) * rx * scallop, cy, cz + Math.sin(a) * rz * scallop)
      nC.set(vC.x, (vC.y - crownY) * 1.15 + 0.12, vC.z).normalize()
      rimIds.push(addVert(vC, nC, midCol, leafCu + Math.cos(a) * leafR, leafCv + Math.sin(a) * leafR))
    }
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides
      idx.push(rimIds[i], rimIds[j], topId)
      idx.push(botId, rimIds[j], rimIds[i])
    }
  }

  if (kind === 'palm') {
    addTrunk(0.022, 0.015, 0, 0.84, 8, 0x5c3e4f, 0x91615a)
    // Layered radiating frond crown (2 staggered tiers of arched blades)
    for (let tier = 0; tier < 2; tier++) {
      const count = tier === 0 ? 7 : 6
      const yBase = tier === 0 ? 0.84 : 0.87
      const reach = tier === 0 ? 0.23 : 0.17
      const tipY = tier === 0 ? 0.77 : 0.99
      const midY = tier === 0 ? 0.93 : 0.97
      const baseC = new T.Color(tier === 0 ? 0x2e4a52 : 0x457557)
      const tipC = new T.Color(tier === 0 ? 0x4f7f5a : 0x8ea867)
      for (let i = 0; i < count; i++) {
        const a = (i * 2 * pi) / count + tier * 0.45
        const ca = Math.cos(a), sa = Math.sin(a)
        const sx = -sa * 0.042, sz = ca * 0.042
        const root = new T.Vector3(0, yBase, 0)
        const midL = new T.Vector3(ca * reach * 0.55 - sx, midY, sa * reach * 0.55 - sz)
        const midR = new T.Vector3(ca * reach * 0.55 + sx, midY, sa * reach * 0.55 + sz)
        const end = new T.Vector3(ca * reach, tipY, sa * reach)
        nA.set(ca * 0.35, 0.92, sa * 0.35).normalize()
        nB.set(ca * 0.55, 0.82, sa * 0.55).normalize()
        nC.copy(nB)
        pushTri(root, midL, end, nA, nB, nC, baseC, tipC, tipC)
        pushTri(root, end, midR, nA, nC, nB, baseC, tipC, tipC)
      }
    }
  } else if (kind === 'oak') {
    addTrunk(0.05, 0.032, 0, 0.42, 7, 0x433148, 0x6c4a55)
    // 4 staggered organic canopy tiers (base skirt + 2 offset bough lobes + sunlit dome)
    addTierPad(0, 0.58, 0, 0.44, 0.16, 0.42, 0.68, 8, 0x26384e, 0x3b6858, 0x56875c, 0.2)
    addTierPad(0.14, 0.72, 0.09, 0.33, 0.15, 0.31, 0.68, 7, 0x2b4554, 0x47775b, 0x7da468, 1.1)
    addTierPad(-0.14, 0.70, -0.10, 0.34, 0.15, 0.32, 0.68, 7, 0x2b4554, 0x447359, 0x78a065, 2.4)
    addTierPad(0.02, 0.86, -0.02, 0.27, 0.14, 0.26, 0.68, 7, 0x385e58, 0x588b5e, 0x9ab36d, 0.7)
  } else if (kind === 'cypress') {
    addTrunk(0.028, 0.018, 0, 0.2, 6, 0x433148, 0x634852)
    // 6 generously overlapping layered evergreen whorls tapering smoothly to a spire
    const whorls: [number, number, number, number][] = [
      [0.24, 0.112, 0.16, 0x2a3b56],
      [0.37, 0.118, 0.16, 0x2f5058],
      [0.50, 0.110, 0.16, 0x37645b],
      [0.64, 0.095, 0.15, 0x43765e],
      [0.78, 0.072, 0.14, 0x528862],
      [0.90, 0.044, 0.11, 0x7da06b],
    ]
    for (let i = 0; i < whorls.length; i++) {
      const [y, r, ry, midHex] = whorls[i]
      addTierPad(0.010 * Math.sin(y * 5), y, 0, r, ry, r, 0.55, 7, 0x233148, midHex, 0x89a66d, i * 0.9)
    }
  } else {
    // Layered 3-lobe shrub mound
    addTierPad(0, 0.42, 0, 0.74, 0.34, 0.70, 0.42, 8, 0x25324a, 0x3f6d5c, 0x6a955f, 0.1)
    addTierPad(0.24, 0.56, 0.16, 0.46, 0.28, 0.44, 0.42, 7, 0x2c4154, 0x4f7e5c, 0x8ca669, 1.3)
    addTierPad(-0.22, 0.54, -0.18, 0.48, 0.28, 0.46, 0.42, 7, 0x2c4154, 0x4c7b5a, 0x87a268, 2.5)
  }

  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new T.Float32BufferAttribute(norm, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(col, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  g.setIndex(idx)
  return g
}

function desktopTreeDetail(shared: Batches) {
  const trees = new Map<T.BufferGeometry, { full: T.BufferGeometry; low: T.BufferGeometry; shrub: boolean }>()
  for (const kind of ['oak', 'palm', 'shrub', 'cypress'] as const) {
    const low = crown(kind)
    for (const variant of [0, 1]) {
      const full = shared.parts.get(kind + variant)!.geo
      trees.set(full, { full, low, shrub: kind === 'shrub' })
    }
  }
  const originals = new WeakMap<T.InstancedMesh, T.BufferGeometry>()
  return (batch: Batches, x: number, z: number) => {
    for (const { group } of batch.cells.values()) {
      if (!group.visible) continue
      for (const o of group.children) {
        if (!(o instanceof T.InstancedMesh)) continue
        const center = o.boundingSphere!.center
        const d = Math.hypot(center.x - x, center.z - z)
        if (crownDetail(o, d)) continue
        const high = originals.get(o) ?? o.geometry
        const plant = trees.get(high)
        if (!plant) continue
        originals.set(o, high)
        const near = plant.shrub ? 165 : 210
        o.geometry = d > near + (o.geometry === high ? 25 : 0) ? plant.low : high
      }
    }
  }
}

function mobileDetail(shared: Batches) {
  const trees = new Map<T.BufferGeometry, { full: T.BufferGeometry; low: T.BufferGeometry; shrub: boolean }>()
  for (const kind of ['oak', 'palm', 'shrub', 'cypress'] as const) {
    const low = crown(kind)
    for (const variant of [0, 1]) {
      const full = shared.parts.get(kind + variant)!.geo
      trees.set(full, { full, low, shrub: kind === 'shrub' })
    }
  }
  // Remember each instance batch's original geometry for the return trip.
  const originals = new WeakMap<T.InstancedMesh, T.BufferGeometry>()
  const glows = new WeakMap<T.Sprite, number>()
  return (batch: Batches, x: number, z: number) => {
    for (const { group } of batch.cells.values()) {
      if (!group.visible) continue
      for (const o of group.children) {
        if (o instanceof T.InstancedMesh) {
          if (o.userData.partSpec) continue
          const center = o.boundingSphere!.center
          const d = Math.hypot(center.x - x, center.z - z)
          if (crownDetail(o, d)) continue
          const high = originals.get(o) ?? o.geometry
          const plant = trees.get(high)
          if (plant) {
            originals.set(o, high)
            o.visible = !plant.shrub || d < 334
            const near = plant.shrub ? 215 : 269
            o.geometry = d > near + (o.geometry === high ? 24 : 0) ? plant.low : high
          } else if (batch !== shared) {
            // Fence rails, porch fixtures and lamp posts. Building shells,
            // rooflines, windows and permanent landmarks stay visible.
            o.visible = d < 424
          }
        } else if (o instanceof T.Sprite) {
          const opacity = glows.get(o) ?? o.material.opacity
          glows.set(o, opacity)
          const d = Math.hypot(o.position.x - x, o.position.z - z)
          o.visible = d < 316
          o.material.opacity = opacity * (1 - T.MathUtils.smoothstep(d, 182, 316))
        } else if (o.userData.cullDistance && batch !== shared) {
          // Street-name lettering is subpixel at this distance.
          o.visible = Math.hypot(o.position.x - x, o.position.z - z) < o.userData.cullDistance
        }
      }
    }
  }
}

// The city is divided into 192 m cells. The big public landmarks are
// permanent and everything else can be re-created from the cell seed.
export type Contact = { nx: number; nz: number; depth: number }

function makeCollision() {
  // Rotated boxes and post radii bucketed separately from the road graph.
  type Block = { x: number; z: number; c: number; s: number; w: number; d: number; rail: boolean }
  // Only freeway geometry opts into the rail solver. Retired foliage
  // and lamp blockers are used during seeded generation and removed later.
  const retired = new Set<Block>()
  const rails = new BarrierGrid()
  const bins = new Map<number, Block[]>()
  function block(x: number, z: number, w: number, d: number, yaw = 0, rail = false, retire = false) {
    const b = { x, z, c: Math.cos(yaw), s: Math.sin(yaw), w: w / 2, d: d / 2, rail }
    if (retire) retired.add(b)
    if (rail) {
      const dx = b.s * b.d, dz = b.c * b.d
      rails.add(x - dx, z - dz, x + dx, z + dz, b.w)
    }
    const r = Math.max(w, d) * 0.74 + 2
    for (let u = Math.floor((x - r) / 16); u <= Math.floor((x + r) / 16); u++)
      for (let v = Math.floor((z - r) / 16); v <= Math.floor((z + r) / 16); v++) {
        const k = u + v * STRIDE
        if (!bins.has(k)) bins.set(k, [])
        bins.get(k)!.push(b)
      }
  }
  function flushRetired() {
    if (!retired.size) return
    for (const [id, list] of bins) bins.set(id, list.filter((b) => !retired.has(b)))
    retired.clear()
  }
  function collision(x: number, z: number, r = 0.93, driving = false) {
    const nearby = bins.get(Math.floor(x / 16) + Math.floor(z / 16) * STRIDE)
    return (
      nearby?.some((b) => {
        // Keep rails in placement queries for lamps and trees.
        if (driving && b.rail) return false
        const u = x - b.x,
          v = z - b.z
        const dx = Math.max(0, Math.abs(u * b.c - v * b.s) - b.w)
        const dz = Math.max(0, Math.abs(v * b.c + u * b.s) - b.d)
        return dx * dx + dz * dz < r * r
      }) ?? false
    )
  }
  function collide(x: number, z: number, r = 0.93, driving = false): Contact | null {
    const nearby = bins.get(Math.floor(x / 16) + Math.floor(z / 16) * STRIDE)
    if (!nearby) return null
    let best: Contact | null = null
    for (const b of nearby) {
      if (driving && b.rail) continue
      const u = x - b.x,
        v = z - b.z
      const lx = u * b.c - v * b.s
      const lz = v * b.c + u * b.s
      const cx = Math.max(-b.w, Math.min(b.w, lx))
      const cz = Math.max(-b.d, Math.min(b.d, lz))
      const ox = lx - cx
      const oz = lz - cz
      const d2 = ox * ox + oz * oz
      if (d2 >= r * r) continue
      let lnx: number, lnz: number, depth: number
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2)
        lnx = ox / d
        lnz = oz / d
        depth = r - d
      } else {
        const px = b.w - Math.abs(lx)
        const pz = b.d - Math.abs(lz)
        if (px < pz) {
          lnx = lx < 0 ? -1 : 1
          lnz = 0
          depth = px + r
        } else {
          lnx = 0
          lnz = lz < 0 ? -1 : 1
          depth = pz + r
        }
      }
      if (!best || depth > best.depth) {
        best = {
          nx: lnx * b.c + lnz * b.s,
          nz: -lnx * b.s + lnz * b.c,
          depth,
        }
      }
    }
    return best
  }
  return { block, flushRetired, collision, collide, rails }
}

type CoreLayer = {
  decor: Flat
  collision: (x: number, z: number, r?: number, driving?: boolean) => boolean
  collide: (x: number, z: number, r?: number, driving?: boolean) => Contact | null
  batch: Batches
}

function district(
  scene: T.Scene,
  map: Terrain,
  lots: Lots,
  roofs: Uint16Array,
  key: number | null,
  mods: DistrictModules,
  shared?: Batches,
  rows?: Row[],
  obstructed?: (x: number, z: number, r: number) => boolean,
  freeway?: ReturnType<typeof FreewayPlanFn>,
) {
  const decor: Flat = { lawns: lots.grounds, paving: [], shadows: [], lights: [] }
  const batch = new Batches(shared),
    height = (x: number, z: number) => map.height(x, z)
  let seed = 536825 + (key ?? 0) * 541
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const { block, flushRetired, collision, collide, rails } = makeCollision()
  const buildingsMod = mods['core-buildings']
  const landmarksMod = mods['core-landmarks']
  const libraryMod = mods['core-library']
  const centralMod = mods['central-streets']
  const northMod = mods['north-suburbs']
  const southMod = mods['south-transit']
  const westMod = mods['west-i880']
  const nwMod = mods['west-northwest']
  const eastMod = mods['east-sierra']
  const sierraMod = mods['sierra-foothills']
  // Install these only after seeded tree and hardware placement, so a
  // new porch or fence collider cannot displace a surveyed lamp.
  const frontages: [number, number, number, number, number][] = []
  const streetAssets=survey(map)
  const localHardware=key===null?null:streetAssets.get(key)
  function plant(x: number, z: number, h: number, kind: Plant, force = false) {
    if (civicGround(x, z) || libraryFront(x,z) || corridor(x,z)) return
    // Prune just the prior canopy samples crossing the new theater,
    // its entrance walk and the high school marquee sightline.
    if (
      (x > -1540 && x < -1510 && z > -1917 && z < -1860) ||
      (x > -1436 && x < -1416 && z > -1770 && z < -1749)
    ) return
    if (x > -427 && x < -310 && z > 32 && z < 152) {
      const { u, s } = bridgeUV(x, z)
      if (Math.abs(u) < 39.5 && Math.abs(s) < 32) return
    }
    // Keep tree crowns off signs and their approach sight lines, also
    // when a tree and the adjacent pole stream in different cells.
    if (h > 2) {
      const radius = Math.min(6, h * 0.44 + 1)
      for (let i = -1; i <= 1; ++i)
        for (let j = -1; j <= 1; ++j) {
          const cell = streetAssets.get(bucket(x, z) + i + j * STRIDE)
          const controls=cell?.heads
          if(cell?.faces.some(f=>(f.x-x)**2+(f.z-z)**2<radius**2))return
          if (controls?.some((c) => (c.x - x) ** 2 + (c.z - z) ** 2 < radius ** 2)) return
        }
    }
    // Keep procedural trees out of the open Home Depot pickup portico,
    // garden sheds and the full height of the recessed entrance canopy.
    if (x > -1481 && x < -1431 && z > 2135 && z < 2290) return
    if (map.rail?.occupied(x, z, Math.min(4, h * 0.38))) return
    if (
      map.parking?.contains(x, z) ||
      (force && map.closest(x, z).seg.road.parking && map.closest(x, z).margin < 1)
    )
      return
    if (!force && x > 20 && x < 80 && z > -12 && z < 23) return
    if (
      !force &&
      (obstructed?.(x, z, 1.3) ||
        collision(x, z, 1) ||
        map.closest(x, z).margin < (kind === 'oak' ? 2.1 : 1.16))
    )
      return
    if (h > 3 && map.near(x, z).some((s) => s.road.deck && segDist(s, x, z) < s.road.width / 2 + h * 0.48))
      return
    const w = Math.min(kind === 'oak' ? 11.5 : 19, h * (0.84 + random() * 0.3))
    const model = kind + Math.floor(random() * 2)
    const tint = random() > 0.5 ? '#fbecf8' : '#c9caec'
    const turn = random() * 6.28
    if (centralMod && key === bucket(-672, 288) && centralMod.inletTree(x, z)) {
      block(x, z, .34, .34, 0, false, true)
      return
    }
    if (westMod && key !== null && h > 2 && kind !== 'shrub' && westMod.abelRoot(x, z)) {
      block(x, z, 0.34, 0.34, 0, false, true)
      return
    }
    if (northMod && key !== null && h > 2 && kind !== 'shrub' && northMod.evansDuplicate(x, z)) {
      block(x, z, .34, .34, 0, false, true)
      return
    }
    // Decorative shrubs and verge trees must not sprout in the access
    // path. Consume their random draws and retire the trunk as usual.
    const inDriveway = decor.paving.some((p) => {
      if (!p.driveway || Math.abs(p.x - x) > 17 || Math.abs(p.z - z) > 17) return false
      const c = Math.cos(p.yaw), s = Math.sin(p.yaw)
      return Math.abs((x - p.x) * c + (z - p.z) * s) < p.w / 2 + 0.25 &&
        Math.abs((z - p.z) * c - (x - p.x) * s) < p.d / 2 + 0.25
    })
    if (eastMod && !inDriveway && key !== null && h > 2 && kind !== 'shrub' && eastMod.landessCrown(batch, map, x, z)) {
      block(x, z, 0.34, 0.34)
      decor.shadows.push([x - h * 0.13, z + 0.1, Math.min(w * 0.44, 4.6)])
      return
    }
    if (inDriveway && (h <= 2 || kind === 'shrub')) return
    if (southMod && key === southMod.piperCell && !inDriveway && kind !== 'shrub' && h > 2 && southMod.piperTree(batch, map, x, z, turn)) {
      block(x, z, 0.34, 0.34)
      decor.shadows.push([x - 0.42, z + 0.1, 1.42])
      return
    }
    if (
      key !== null && h > 2 && kind !== 'shrub' &&
      (inDriveway ||
        westMod?.pinesFront(map, x, z) ||
        nwMod?.curtnerVerge(x, z) ||
        libraryMod?.onMainWalk(x, z) ||
        centralMod?.replaced(map, x, z, true) ||
        // One generated trunk in Mount Olive's low front planting.
        (Math.abs(x - 984.835) < 0.08 && Math.abs(z + 294.334) < 0.08) ||
        centralMod?.ashlandFront(map, x, z, true) ||
        westMod?.hammondVerge(x, z) ||
        starliteGrove(x, z))
    ) {
      block(x, z, 0.34, 0.34, 0, false, true)
      return
    }
    if (southMod && key !== null && h > 2 && kind !== 'shrub' && southMod.montagueVerge(x,z)) {
      block(x,z,.34,.34,0,false,true)
      return
    }
    if (southMod && kind === 'cypress' && southMod.dempseyLowPlant(x, z)) {
      batch.shape('shrub0', x, height(x, z) - .08, z, .51, .85, .51, '#c5c993', turn)
      block(x, z, .34, .34)
      decor.shadows.push([x, z, .42])
      return
    }
    if (eastMod && key !== null && h > 2 && kind !== 'shrub' && eastMod.yosemiteDuplicate(x, z)) {
      block(x, z, 0.34, 0.34, 0, false, true)
      return
    }
    const crown = landmarksMod?.restaurantPalm(x, z) && batch.parts.has('townPalm') ? 'townPalm' : model
    const local = northMod && key === bucket(672, -864) ? northMod.kennedyCrown(batch, x, z) : undefined
    if (!southMod || key !== bucket(500, 1224) || !southMod.olympicCrown(batch, map, x, z, h, turn)) {
      batch.shape(local ?? crown, x, height(x, z) - 0.15, z, w, h, w, tint, turn)
    }
    if (h > 2 && kind !== 'shrub') block(x, z, 0.34, 0.34)
    decor.shadows.push([x - h * 0.13, z + 0.1, Math.min(w * 0.44, 4.6)])
  }
  if (key !== null && map.rail) {
    for (const [x, z, h] of yardPlanting) {
      if (bucket(x, z) === key && map.closest(x, z).margin > h * .58 && !map.rail.occupied(x, z, h * .58)) {
        plant(x, z, h, 'oak')
      }
    }
  }
  const roadPanel = (...args: Parameters<NonNullable<typeof buildingsMod>['roadPanel']>) =>
    buildingsMod?.roadPanel(...args)
  if(localHardware){
    for(const c of localHardware.heads){
      drawControl(batch,c,height(c.x,c.z))
      if(map.closest(c.x,c.z).margin>.12)block(c.x,c.z,.235,.235)
      decor.shadows.push([c.x-.16,c.z,.7])
    }
    for(const f of localHardware.faces){
      roadPanel(batch,f,height(f.x,f.z))
      if (f.light) eastMod?.yosemiteExtension(batch, decor, f, height)
      if(f.shared||f.mount==='arm'||f.mount==='mast')continue
      if(map.closest(f.x,f.z).margin>.12)block(f.x,f.z,.082,.082)
      decor.shadows.push([f.x-.09,f.z,.245])
    }
  }
  if (key !== null) freeway?.(batch, decor, block, key)
  if (key !== null && map.decks.has(51383539)) {
    for (const [x, z, h] of calaverasCanopy) {
      if (bucket(x, z) === key && map.closest(x, z).margin > Math.max(4, h * 0.52)) plant(x, z, h, 'oak')
    }
  }
  if (key !== null && buildingsMod) {
    buildingsMod.architecture(batch, map, lots.buildings, roofs, decor, block, plant,
      (m, x, z) =>
        Boolean(
          centralMod?.onCanton(m, x, z) ||
            centralMod?.ashlandFront(m, x, z) ||
            nwMod?.curtnerApron(x, z),
        ),
      buildingsMod.southMain,
      (...args) => frontages.push(args))
    buildingsMod.storefronts(batch, map, lots.buildings, decor, block)
    if (southMod && key === southMod.piperCell) southMod.piper(batch, map)
  }
  const detachDriveways = map.driveways.attach(decor.paving)
  if (key !== null)
    for (const [x, z, h] of lots.trees ?? []) {
      const blocked = decor.paving.some((p) => {
        if (p.grass || Math.abs(x - p.x) > 27 || Math.abs(z - p.z) > 27) return false
        const c = Math.cos(p.yaw),
          s = Math.sin(p.yaw)
        return (
          Math.abs((x - p.x) * c + (z - p.z) * s) < p.w / 2 + 0.17 &&
          Math.abs((z - p.z) * c - (x - p.x) * s) < p.d / 2 + 0.17
        )
      })
      if (!blocked) plant(x, z, h, random() < 0.16 ? 'cypress' : 'oak')
    }
  if (key === null) {
    if (map.decks.has(51383538)) {
      for (const pier of calaverasPiers) block(pier.x, pier.z, 2 * pier.radius, 2 * pier.radius)
      // Only the two solid abutment faces below the bridge. Deck traffic
      // uses the bridge's separate height and lateral limits.
      for (const side of [-1, 1]) {
        const a = bridgePoint(-36, side * 21.8),
          b = bridgePoint(36, side * 21.8)
        block(
          (a.x + b.x) * 0.5,
          (a.z + b.z) * 0.5,
          0.45,
          Math.hypot(b.x - a.x, b.z - a.z),
          -Math.atan2(b.x - a.x, a.z - b.z),
        )
      }
    }
    // Follow every setback in the mall walls. The garage is open below
    // the first deck, with raised floors supported by solid columns.
    for (const b of lots.buildings) {
      if (!b.custom || b.osmId === 117914878 || b.osmId === 157809680 || fuelBuildings.has(b.osmId)) continue
      b.ring.forEach(([x, z], i) => {
        const [u, v] = b.ring[(i + 1) % b.ring.length]
        block((x + u) / 2, (z + v) / 2, Math.hypot(u - x, v - z), 0.16, Math.atan2(z - v, u - x))
      })
    }
    decor.lights.push([...bayPoint(0, -1), 6])
    for (const [x, z] of garageColumns) block(x, z, 0.8, 0.8, garageYaw)
  } else if (rows && obstructed) {
    for (const row of rows) populate(row, map, batch, decor, block, obstructed)
  }
  const lampPole = '#64576a'
  function lamp(id: number, x: number, z: number, yaw: number, h: number) {
    if (civicGround(x, z) || libraryFront(x,z) || corridor(x,z) || map.rail?.occupied(x, z, 1.4)) return
    if (map.parking?.contains(x, z) || collision(x, z, 1.75) || map.closest(x, z).margin < 0.72) return
    if (map.near(x, z).some((s) => s.road.deck && segDist(s, x, z) < s.road.width / 2 + 4.5)) return
    if (centralMod && key !== null && centralMod.replaced(map, x, z, false)) {
      block(x, z, 0.16, 0.16, 0, false, true)
      return
    }
    const y = height(x, z)
    if (libraryMod?.mainLight(batch, decor, id, x, y, z, h) || eastMod?.yosemiteLight(batch, decor, id, x, y, z, yaw)) {
      block(x, z, 0.16, 0.16)
      return
    }
    const ux = Math.sin(yaw),
      uz = Math.cos(yaw),
      add = batch.frame(x, y, z, yaw)
    const u = x + ux * 2.68,
      v = z + uz * 2.68
    if (!centralMod?.gadsdenShaft(id)) {
      add('cylinder', 0, h * 0.48, 0, 0.158, h + 0.34, 0.158, lampPole)
      add('cylinder', 0, 0.43, 0, 0.31, 1.02, 0.31, '#6d6678')
    }
    batch.beam([x, y + h - 0.56, z], [x + ux * 1.36, y + h + 0.05, z + uz * 1.36], 0.11, lampPole)
    add('box', 0, h + 0.05, 1.86, 0.125, 0.12, 1.27, lampPole)
    add('box', 0, h + 0.05, 2.68, 0.49, 0.18, 1.16, '#555067')
    add('box', 0, h - 0.08, 2.68, 0.454, 0.14, 1.06, '#fff3bb', 0, true)
    halo(batch, u, y + h - 0.18, v, 3.6, '#ffc06f', 0.93)
    decor.lights.push([u, v, 10.2])
    block(x, z, 0.16, 0.16)
  }
  function side(seg: Segment, t: number, offset: number): [number, number] {
    return [
      seg.a[0] + seg.dx * t + offset * Math.cos(seg.heading),
      seg.a[1] + seg.dz * t + offset * Math.sin(seg.heading),
    ]
  }
  if (eastMod && key !== null) eastMod.landessEast(key, batch, map, decor, halo)
  // Space fixtures by distance along each road instead of by OSM node density.
  // Only surveyed, height-tagged utility lights. No interval-generated poles.
  for(const [id,x,z,feet,yaw] of localHardware?.lights??[])lamp(id,x,z,yaw,feet*.3048)
  if (centralMod && key !== null) centralMod.gadsdenVerge(key, batch, map)
  const ages = new Map<string, number>()
  for (const seg of key === null ? [] : (map.segmentTiles.get(key) ?? [])) {
    if (seg.road.deck || seg.road.freeway) continue
    const road = seg.road,
      u = ages.get(road.name) ?? 0
    ages.set(road.name, u + seg.l)
    const hill = road.rural || road.name === 'Calaveras Road'
    const interval = road.rural ? 22 : hill ? 12 : 16
    const k = Math.floor(u / interval)
    if (Math.floor((u + seg.l) / interval) === k) continue
    const t = ((k + 1) * interval - u) / seg.l
    if (hill) continue
    if (road.name === 'Ayer Street' && seg.a[0] > -187) continue
    if (Math.hypot(seg.a[0] - 25, seg.a[1] + 45) < 22) continue
    const dir = road.dir ? 1 : k % 2 ? 1 : -1
    for (const sign of [-1, 1]) {
      if (
        (road.dir && sign === -1) ||
        random() < ((lots.trees?.length ?? 0) > 10 ? 0.86 : 0.41) ||
        (sign === dir && k % 3 === 1)
      )
        continue
      const [x, z] = side(seg, t, sign * (road.width / 2 + 3.8 + random() * 2))
      const p = random()
      if (p < 0.19) plant(x, z, 10 + random() * 7, 'palm')
      else if (p < 0.39) plant(x, z, 6 + random() * 6, 'cypress')
      else plant(x, z, 5.6 + random() * 5, 'oak')
    }
  }
  if (eastMod) eastMod.pinard(batch, map, key)
  // Break up the broad interchange infields with low clumps, leaving
  // room beside ramps and below overpasses for sight lines.
  for (const s of key === null ? [] : (map.segmentTiles.get(key) ?? [])) {
    if (!s.road.freeway || s.road.deck) continue
    const station = (s.road.station ?? 0) + s.at
    const d = 32 - (station % 32)
    if (d >= s.l) continue
    const [x, z] = side(s, d / s.l, s.road.width / 2 + 6 + random() * 9)
    const nearest = map.closest(x, z)
    if (
      !nearest.seg.road.freeway ||
      nearest.margin < 4 ||
      collision(x, z, 3.5) ||
      map.parking?.contains(x, z)
    )
      continue
    if (!map.near(x, z).some((o) => o.road.freeway && o.road.way !== s.road.way && segDist(o, x, z) < 31))
      continue
    if (random() < 0.29 && nearest.margin > 7) plant(x, z, 4.5 + random() * 3, 'oak')
    for (let j = 0; j < 4; j++)
      plant(x + random() * 6 - 3, z + random() * 5 - 2.5, 0.82 + random() * 1.32, 'shrub')
  }
  if (key !== null && map.data.corridor?.id === 'sierra-loop') {
    if (sierraMod) {
      sierraMod.felterRidge(batch, map, habitat, key)
      sierraLandmarks(batch, map, key, decor, block)
      hollowEdge(batch, map, key)
      sierraFields(batch, map, key)
      levin(batch, map, key)
      sierraMod.riseRoad(batch, map, key)
      sierraMod.lowerSierra(batch, map, key, decor, halo)
      sierraMod.piedmont(batch, map, key, decor, halo)
    } else {
      sierraLandmarks(batch, map, key, decor, block)
      hollowEdge(batch, map, key)
      sierraFields(batch, map, key)
      levin(batch, map, key)
    }
  }
  if (eastMod && key !== null) eastMod.yosemite(key, { batch, map, decor, block })
  // Planted screen along the shopping center and Ayer's residential side.
  if (key === null) {
    const start = map.route('start')[0],
      heading = map.spawn().yaw
    function ayer(t: number, side: number): [number, number] {
      return [
        start[0] + Math.sin(heading) * t + Math.cos(heading) * side,
        start[1] - Math.cos(heading) * t + Math.sin(heading) * side,
      ]
    }
    for (const [t, d, h] of [
      [14, 9, 12],
      [29, -8, 11],
      [43, 8.2, 13],
      [57, -8, 10],
      [65, 10.1, 12],
      [91, -8.5, 12],
      [112, 7.9, 13.7],
      [120, -9, 16],
    ]) {
      plant(...ayer(t, d), h, 'palm', true)
    }
    for (let t = 0; t < 108; t += 3.05) {
      if (t > 61 && t < 69) continue
      const [x, z] = ayer(t, -11.8)
      if (map.closest(x, z).margin < 1.7) continue
      const add = batch.frame(x, height(x, z), z, pi / 2 - heading)
      frontages.push([x, z, 3.07, 0.12, pi / 2 - heading])
      add('box', 0, 0.47, 0, 3.07, 1.09, 0.12, '#aa7468')
      add('box', 0, 1.035, 0, 3.1, 0.08, 0.14, '#f9c295')
      add('box', -1.48, 0.51, 0, 0.16, 1.37, 0.2, '#7c5151')
      if (t % 4 < 2) plant(...ayer(t, -10.9), 0.75 + random() * 0.5, 'shrub')
    }
    for (const [t, h] of [
      [21, 6.9],
      [53, 5.4],
      [77, 7.6],
    ])
      plant(...ayer(t, -9.17), h, 'oak', true)
    // A row of trees backs the school lot across Park Victoria.
    for (let i = 0; i < 14; i++) plant(25 - i * 2.65, -83 - i * 8.6, 6 + random() * 4, 'oak')
    for (let k = 0; k < 42; k++) {
      const [x, z] = ayer(1.45 + k * 2.28, 10)
      plant(x, z, 1.3 + random() * 0.51, 'shrub', true)
    }
    for (let i = 0; i < 1560; i++) {
      const x = 1130 + random() * 3020,
        z = -1570 + random() * 1490
      if (map.closest(x, z).margin < 9) continue
      plant(x, z, 4 + random() * 11, random() < 0.88 ? 'oak' : 'shrub')
    }
  }
  if (southMod && key === bucket(500, 1224)) southMod.olympicWalk(batch, map, decor)
  if (northMod && key === bucket(-1080, -1240)) northMod.jacklinWalk(batch, map, decor)
  if (map.data.padRadius && key === bucket(map.data.pad[0], map.data.pad[1])) {
    const p = map.data.pad,
      yaw = map.data.padHeading
    for (let i = 0; i < 21; i++) {
      const t = yaw - Math.PI / 2 + (i - 10) * 0.251
      const x = p[0] + 16.58 * Math.cos(t),
        z = p[1] + 16.58 * Math.sin(t)
      block(x, z, 4.22, 0.5, -pi / 2 - t)
      batch.shape(
        'box',
        x,
        height(x, z) + 0.446,
        z,
        3.97,
        0.86,
        0.46,
        i % 2 ? '#ee855f' : '#ebc99c',
        -pi / 2 - t,
      )
    }
  }
  if (key === null) {
    // Mark the artificial edge where the bake cuts a through street.
    for (const { arm, p } of map.ends) {
      if (!p[3] || p[3] === map.data.pad[3] || !map.data.boundsCuts.includes(p[3])) continue
      const heading = arm.heading + (arm.a === p ? pi : 0)
      const y = arm.road.deck ? p[2] : height(p[0], p[1])
      const add = batch.frame(p[0], y, p[1], -heading)
      if (arm.road.freeway) {
        // Span the cut with alternating marker panels, one set per lane.
        for (let i = 0; i < arm.road.lanes; i++) {
          const u = (i - (arm.road.lanes - 1) / 2) * 3.6
          add('box', u, 0.36, 0, 3.5, 0.85, 0.5, i % 2 ? '#f3d7ae' : '#ca6747')
          for (const v of [-1.35, 1.35]) add('box', u + v, 0.9, 0, 0.17, 0.21, 0.19, '#ffb54d', 0, true)
        }
      }

    }
  }
  if (centralMod && key === bucket(-672, 288)) centralMod.berryessaInlet({ batch, map, decor, block })
  if (westMod && key !== null) westMod.southAbel(key, { batch, map, decor, block })
  flushRetired()
  if (nwMod && key !== null) nwMod.sunnyhills(key, { batch, map, decor, block })
  if (centralMod && key !== null) centralMod.canton(key, { batch, map, decor, block })
  if (centralMod && key !== null) centralMod.ashland(key, { batch, map, decor, block })
  if (southMod && key !== null) southMod.dempsey(key, batch, map)
  if (westMod && key !== null) westMod.starlite(key, { batch, map, decor, block })
  if (northMod && key === bucket(672, -864)) northMod.kennedy(batch, map, decor, frontages)
  if (westMod && key !== null) westMod.hammond(key, batch, map, decor, block)
  if (nwMod && key !== null) nwMod.curtner(key, { batch, map, decor, block })
  if (libraryMod && key !== null) libraryMod.northMain(key, { batch, map, decor, block })
  if (westMod && key !== null) westMod.pines(key, { batch, map, decor, block })
  if (northMod && key === bucket(535, -1100)) northMod.stemelBend({ batch, map, decor, block })
  if (northMod && key !== null) northMod.evans(key, { batch, map, decor, block })
  for (const b of frontages) block(...b)
  if (westMod && key !== null) westMod.serraWalk(key, { batch, map, decor, block })
  if (southMod && key === bucket(-87,2515)) southMod.montagueCreek({ batch, map, decor, block })
  if (westMod && key === bucket(-3452,2708)) westMod.coyoteBank(batch, map)
  if (key !== null) {
    decorateStreetCell({ key, batch, map, decor, streetAssets, collision, obstructed })
  }
  batch.finish(scene)
  return { decor, collision, collide, batch, rails, detachDriveways }
}

const COLLISION_SYNC_RADIUS = 250
const JUMP_DISTANCE = 120
const OUTER_BUILD_BUDGET_MS = 6
const OUTER_BUILD_MAX_COUNT = 2

export function scenery(scene: T.Scene, map: Terrain, lots: Lots, roofs: Uint16Array) {
  prepareBay(map)
  map.driveways.exclusions = new DrivewayExclusions(map, lots)
  const mods = getLoadedDistricts()
  const core = district(scene, map, lots, roofs, null, mods)
  registerMicroPropKit(core.batch)
  const mobile = document.documentElement.classList.contains('touch-ui')
  const detail = mobile ? mobileDetail(core.batch) : desktopTreeDetail(core.batch)
  const refresh = (batch: Batches, x: number, z: number) => {
    batch.update(x, z)
    batch.updateLOD(x, z, mobile)
    detail(batch, x, z)
    if (!mobile) desktopCrowns(batch, x, z)
  }

  let freeway: ReturnType<typeof FreewayPlanFn> | undefined
  let apronsReady = false
  let verges: ((x: number, z: number) => void) | null = null
  const coreLayers = new Map<DistrictId, CoreLayer>()

  function buildCoreLayer(id: DistrictId, build: (batch: Batches, decor: Flat, block: (x: number, z: number, w: number, d: number, yaw?: number, rail?: boolean, retire?: boolean) => void) => void) {
    if (coreLayers.has(id)) return
    const batch = new Batches(core.batch)
    const decor: Flat = { lawns: [], paving: [], shadows: [], lights: [] }
    const col = makeCollision()
    build(batch, decor, col.block)
    col.flushRetired()
    batch.finish(scene)
    coreLayers.set(id, { decor, collision: col.collision, collide: col.collide, batch })
    if (lastX < 1e5) refresh(batch, lastX, lastZ)
  }

  function coreObstructed(x: number, z: number, r: number) {
    if (core.collision(x, z, r)) return true
    for (const layer of coreLayers.values()) if (layer.collision(x, z, r)) return true
    return false
  }

  const active = new Map<number, ReturnType<typeof district>>()
  const dirtyKeys = new Set<number>()
  let activeRoofs = roofs
  let hasPending = false
  let dirty = false
  const nearby: ReturnType<typeof district>[] = []
  const trees = new Map<number, [number, number, number][]>()
  for (const p of lots.trees ?? []) put(trees, bucket(p[0], p[1]), p)
  const buildings = new Map<number, Lot[]>()
  const suites = new Map<number, import('./commerce').Merchant[]>()
  for (const m of lots.directory?.businesses ?? []) if (m.front && m.building) put(suites, m.building, m)
  const indexLot = (lot: Lot) => {
    if (fuelBuildings.has(lot.osmId) || campusBuildings.has(lot.osmId)) return
    lot.suites = suites.get(lot.osmId)
    if (lot.osmId === libraryId) return
    let x = 0,
      z = 0
    for (const [u, v] of lot.ring) {
      x += u
      z += v
    }
    put(buildings, bucket(x / lot.ring.length, z / lot.ring.length), lot)
  }
  for (const lot of lots.buildings) indexLot(lot)
  const rows = new Map<number, Row[]>()
  // Stream each row once with the cell containing its midpoint.
  for (const row of map.parking?.allRows ?? []) {
    const [x, z, yaw, n] = row,
      t = (n - 1) * map.parking!.pitch * 0.5
    put(rows, bucket(x + Math.cos(yaw) * t, z + Math.sin(yaw) * t), row)
  }
  const keys = new Set([
    ...rows.keys(),
    ...buildings.keys(),
    ...trees.keys(),
    ...map.segmentTiles.keys(),
    ...survey(map).keys(),
  ])
  if (map.data.pad) keys.add(bucket(map.data.pad[0], map.data.pad[1]))
  const half = STRIDE / 2
  const dist = (x: number, z: number, k: number) => {
    const i = ((((k + half) % STRIDE) + STRIDE) % STRIDE) - half,
      j = (k - i) / STRIDE
    return Math.hypot((i + 0.5) * 192 - x, (j + 0.5) * 192 - z)
  }

  function applyLoaded(id: DistrictId) {
    const m = getLoadedDistricts()
    if (id === 'core-buildings' && m['core-buildings']) {
      if (!apronsReady) {
        m['core-buildings'].mainStreetAprons(map, lots.buildings)
        apronsReady = true
      }
      if (!freeway) freeway = m['core-buildings'].freewayPlan(map, lots.buildings)
    }
    if (id === 'core-landmarks' && m['core-landmarks']) {
      const lm = m['core-landmarks']
      buildCoreLayer(id, (batch, decor, block) => {
        lm.landmarks(batch, map, lots.buildings, decor, block)
        lm.campuses(batch, map, lots.buildings, roofs, decor, block)
        lm.corners(batch, map, lots.buildings, decor, block)
        lm.retail(batch, map, lots.buildings, decor, block)
        lm.fuel(batch, map, lots.buildings, decor, block)
        if (lots.directory) {
          lm.mallBoards(batch, map, decor, block)
          lm.observedSites(batch, map, lots, decor, block)
          lm.townFrontages(batch, map, lots, decor, block)
        }
      })
    }
    if (id === 'core-library' && m['core-library']) {
      const lib = m['core-library']
      buildCoreLayer(id, (batch, decor, block) => {
        if (lots.buildings.some((b) => b.osmId === libraryId)) lib.publicLibrary(batch, map, decor, block)
      })
    }
    if (id === 'south-transit' && m['south-transit']) {
      const st = m['south-transit']
      buildCoreLayer(id, (batch, decor, block) => {
        st.berryessa(batch, map, block)
        st.playerBayModel(batch, bayPoint, bayYaw, bayBase)
        void decor
      })
    }
    if (id === 'west-northwest' && m['west-northwest']) {
      const nw = m['west-northwest']
      buildCoreLayer(id, (batch, decor, block) => {
        nw.milmontDetails(batch, map, block)
        if (lots.directory) nw.dixonLanding(batch, map, lots, decor, block)
      })
    }
    if (id === 'sierra-foothills' && m['sierra-foothills'] && map.data.corridor?.id === 'sierra-loop' && !verges) {
      verges = m['sierra-foothills'].sierraVerges(scene, map, mobile)
      if (lastX < 1e5) verges(lastX, lastZ)
    }
  }

  function onDistrictReady(id: DistrictId) {
    applyLoaded(id)
    const entry = DISTRICT_REGISTRY.find((d) => d.id === id)
    if (!entry) return
    let marked = false
    for (const k of active.keys()) {
      if (entry.bounds === null || cellIntersectsBounds(k, STRIDE, entry.bounds)) {
        dirtyKeys.add(k)
        marked = true
      }
    }
    if (marked) {
      hasPending = true
      dirty = true
    }
  }

  // Apply any chunks already cached before this scenery instance was constructed.
  for (const entry of DISTRICT_REGISTRY) {
    if (mods[entry.id] !== undefined) applyLoaded(entry.id)
  }

  function ensurePrefetch(x: number, z: number) {
    for (const id of districtsNear(x, z, PREFETCH_MARGIN, map.data.corridor?.id)) {
      if (getLoadedDistricts()[id] === undefined) {
        ensureDistrict(id, onDistrictReady).catch(() => {})
      }
    }
  }

  function buildCell(k: number) {
    const prev = active.get(k)
    if (prev) {
      prev.detachDriveways()
      prev.batch.destroy(scene)
      active.delete(k)
    }
    dirtyKeys.delete(k)
    active.set(
      k,
      district(
        scene,
        map,
        { buildings: buildings.get(k) ?? [], grounds: [], trees: trees.get(k) },
        activeRoofs,
        k,
        getLoadedDistricts(),
        core.batch,
        rows.get(k),
        coreObstructed,
        freeway,
      ),
    )
  }

  let lastX = 1e6,
    lastZ = 1e6
  function update(x: number, z: number) {
    verges?.(x, z)
    const move = Math.hypot(lastX - x, lastZ - z)
    if (move < 16 && !hasPending && !dirty) return
    const jump = move >= JUMP_DISTANCE
    if (move >= 16) {
      lastX = x
      lastZ = z
      ensurePrefetch(x, z)
      refresh(core.batch, x, z)
      for (const layer of coreLayers.values()) refresh(layer.batch, x, z)
      for (const [key, area] of active) {
        if (dist(x, z, key) > (mobile ? 737 : 802)) {
          area.detachDriveways()
          area.batch.destroy(scene)
          active.delete(key)
          dirtyKeys.delete(key)
        }
      }
    }
    dirty = false

    // Collect missing or dirty in-range districts and sort closest-first.
    const missing: { k: number; d: number }[] = []
    const home = bucket(x, z)
    for (let j = -4; j <= 4; j++)
      for (let i = -4; i <= 4; i++) {
        const k = home + i + STRIDE * j
        if (!keys.has(k)) continue
        const d = dist(x, z, k)
        if (d > 670) continue
        if (!active.has(k) || dirtyKeys.has(k)) missing.push({ k, d })
      }
    missing.sort((a, b) => a.d - b.d)

    let outerBuilt = 0
    const t0 = performance.now()
    let remaining = false
    for (let idx = 0; idx < missing.length; idx++) {
      const { k, d } = missing[idx]
      if (!jump && d > COLLISION_SYNC_RADIUS) {
        if (outerBuilt >= OUTER_BUILD_MAX_COUNT || performance.now() - t0 >= OUTER_BUILD_BUDGET_MS) {
          remaining = true
          break
        }
        outerBuilt++
      }
      buildCell(k)
    }
    hasPending = remaining

    nearby.length = 0
    for (const [k, v] of active) {
      refresh(v.batch, x, z)
      // Include neighboring cells for long rows, even at a tile seam.
      if (dist(x, z, k) < 350) nearby.push(v)
    }
  }
  function collision(x: number, z: number, r: number) {
    if (core.collision(x, z, r, true)) return true
    for (const layer of coreLayers.values()) if (layer.collision(x, z, r, true)) return true
    for (const v of nearby) if (v.collision(x, z, r, true)) return true
    return false
  }
  function collide(x: number, z: number, r: number): Contact | null {
    let best = core.collide(x, z, r, true)
    for (const layer of coreLayers.values()) {
      const hit = layer.collide(x, z, r, true)
      if (hit && (!best || hit.depth > best.depth)) best = hit
    }
    for (const v of nearby) {
      const hit = v.collide(x, z, r, true)
      if (hit && (!best || hit.depth > best.depth)) best = hit
    }
    return best
  }
  function flats(x: number, z: number, size: number): Flat {
    const stat = core.decor
    const result = {
      lawns: stat.lawns,
      paving: stat.paving.slice(),
      shadows: stat.shadows.slice(),
      lights: stat.lights.slice(),
    }
    for (const layer of coreLayers.values()) {
      result.shadows.push(...layer.decor.shadows)
      result.lights.push(...layer.decor.lights)
      result.paving.push(...layer.decor.paving)
    }
    for (const [k, area] of active) {
      if (dist(x + size / 2, z + size / 2, k) > size * 0.71 + 205) continue
      const a = area.decor
      result.shadows.push(...a.shadows)
      result.lights.push(...a.lights)
      result.paving.push(...a.paving)
    }
    return result
  }
  function collectRails(x: number, z: number, contact: BarrierContact) {
    for (const v of nearby) v.rails.collect(x, z, contact.candidates)
  }
  function preload(x: number, z: number, margin = STARTUP_PRELOAD_MARGIN) {
    return preloadDistricts(x, z, margin, map.data.corridor?.id, onDistrictReady)
  }
  function enableCorridor(nextRoofs: Uint16Array, addedBuildings: Lot[] = []) {
    activeRoofs = nextRoofs
    for (const lot of addedBuildings) {
      indexLot(lot)
      let x = 0,
        z = 0
      for (const [u, v] of lot.ring) {
        x += u
        z += v
      }
      if (lot.ring.length) keys.add(bucket(x / lot.ring.length, z / lot.ring.length))
    }
    for (const k of map.segmentTiles.keys()) keys.add(k)
    for (const k of survey(map).keys()) keys.add(k)
    const padKey = map.data.pad ? bucket(map.data.pad[0], map.data.pad[1]) : null
    if (padKey !== null && active.has(padKey)) dirtyKeys.add(padKey)
    for (const k of active.keys()) {
      const i = ((((k + half) % STRIDE) + STRIDE) % STRIDE) - half
      if ((i + 0.5) * 192 > 1400) dirtyKeys.add(k)
    }
    dirty = true
    hasPending = true
    if (getLoadedDistricts()['sierra-foothills'] !== undefined) applyLoaded('sierra-foothills')
  }
  return { collision, collide, flats, update, collectRails, preload, enableCorridor }
}
