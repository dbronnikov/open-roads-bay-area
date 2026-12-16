import { civicGround } from './civicSite'
import { mallBoards } from './mallBoards'
import { drawControl } from './controlModels'
import { garageColumns, garageYaw } from './mallGarage'
import { fuel } from './fuel'
import { fuelBuildings } from './stations'
import { storefronts, monuments } from './shopfronts'
import { retail } from './retail'
import { populate } from './parkingScene'
import type { Row } from './parking'
import * as T from 'three'
import { bucket, put, segDist, type Lot, type Lots, type Terrain, type Segment } from './map'
import type { Flat } from './ground'
import { Batches, type Plant } from './batch'
import { buildings as architecture } from './houses'
import { sign, halo, streetName } from './signs'
import { corners } from './corners'
import { landmarks } from './landmarks'
import { freewayPlan } from './freeway'

const pi = Math.PI

// Distant foliage keeps the instance's placement, dimensions and tint. The
// simplified crowns share four small meshes across all streamed districts.
function crown(kind: Plant) {
  const rings: [number, number, number][] =
    kind === 'palm'
      ? [
          [0, 0.018, 0x67455a],
          [0.81, 0.016, 0x93605c],
          [0.86, 0.062, 0x39465a],
          [0.79, 0.221, 0x456b58],
          [0.94, 0.112, 0x56865e],
          [1, 0.01, 0x97ab6e],
        ]
      : kind === 'oak'
        ? [
            [0, 0.046, 0x493651],
            [0.36, 0.032, 0x684559],
            [0.44, 0.36, 0x384866],
            [0.63, 0.46, 0x41685c],
            [0.85, 0.34, 0x50835e],
            [1, 0.055, 0x93a66c],
          ]
        : kind === 'cypress'
          ? [
              [0, 0.026, 0x493651],
              [0.1, 0.02, 0x4e4650],
              [0.18, 0.104, 0x353962],
              [0.54, 0.099, 0x36645f],
              [0.82, 0.064, 0x477e61],
              [1, 0.002, 0x86a16f],
            ]
          : [
              [0, 0.52, 0x383e60],
              [0.46, 0.82, 0x426d5f],
              [0.85, 0.56, 0x598458],
              [1, 0.12, 0x95a46c],
            ]
  const sides = kind === 'palm' ? 10 : kind === 'oak' ? 7 : 5
  const g = new T.CylinderGeometry(1, 1, 1, sides, rings.length - 1, true)
  const p = g.attributes.position
  const colors = new T.BufferAttribute(new Float32Array(p.count * 3), 3)
  const color = new T.Color()
  for (let i = 0; i < p.count; i++) {
    const row = rings.length - 1 - Math.floor(i / (sides + 1))
    const [y, radius, tint] = rings[row]
    const angle = ((i % (sides + 1)) * 2 * pi) / sides
    const frond = kind === 'palm' && row === 3 && i % 2
    const r = frond ? radius * 0.32 : radius * (1 + 0.06 * Math.sin(angle * 3 + row))
    p.setXYZ(i, r * Math.sin(angle), frond ? 0.9 : y, r * Math.cos(angle))
    color.setHex(tint)
    colors.setXYZ(i, color.r, color.g, color.b)
  }
  g.setAttribute('color', colors)
  g.deleteAttribute('uv')
  const flat = g.toNonIndexed()
  flat.computeVertexNormals()
  return flat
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
          const center = o.boundingSphere!.center
          const d = Math.hypot(center.x - x, center.z - z)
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
        } else if (o.userData.release && batch !== shared) {
          // Street-name lettering is subpixel at this distance.
          o.visible = Math.hypot(o.position.x - x, o.position.z - z) < 175
        }
      }
    }
  }
}

// The city is divided into 192 m cells. The big public landmarks are
// permanent and everything else can be re-created from the cell seed.
function district(
  scene: T.Scene,
  map: Terrain,
  lots: Lots,
  roofs: Uint16Array,
  key: number | null,
  shared?: Batches,
  rows?: Row[],
  obstructed?: (x: number, z: number, r: number) => boolean,
  freeway?: ReturnType<typeof freewayPlan>,
) {
  const decor: Flat = { lawns: lots.grounds, paving: [], shadows: [], lights: [] }
  const batch = new Batches(shared),
    height = (x: number, z: number) => map.height(x, z)
  let seed = 536825 + (key ?? 0) * 541
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  // Rotated boxes and post radii bucketed separately from the road graph.
  type Block = { x: number; z: number; c: number; s: number; w: number; d: number }
  const bins = new Map<number, Block[]>()
  function block(x: number, z: number, w: number, d: number, yaw = 0) {
    const b = { x, z, c: Math.cos(yaw), s: Math.sin(yaw), w: w / 2, d: d / 2 }
    const r = Math.max(w, d) * 0.74 + 2
    for (let u = Math.floor((x - r) / 16); u <= Math.floor((x + r) / 16); u++)
      for (let v = Math.floor((z - r) / 16); v <= Math.floor((z + r) / 16); v++) {
        const k = u + v * 1000
        if (!bins.has(k)) bins.set(k, [])
        bins.get(k)!.push(b)
      }
  }
  function collision(x: number, z: number, r = 0.93) {
    const nearby = bins.get(Math.floor(x / 16) + Math.floor(z / 16) * 1000)
    return (
      nearby?.some((b) => {
        const u = x - b.x,
          v = z - b.z
        const dx = Math.max(0, Math.abs(u * b.c - v * b.s) - b.w)
        const dz = Math.max(0, Math.abs(v * b.c + u * b.s) - b.d)
        return dx * dx + dz * dz < r * r
      }) ?? false
    )
  }
  function plant(x: number, z: number, h: number, kind: Plant, force = false) {
    // Keep tree crowns off signs and their approach sight lines, also
    // when a tree and the adjacent pole stream in different cells.
    if (civicGround(x, z)) return
    if (h > 2) {
      const radius = Math.min(6, h * 0.44 + 1)
      for (let i = -1; i <= 1; ++i)
        for (let j = -1; j <= 1; ++j) {
          const controls = map.controlTiles.get(bucket(x, z) + i + j * 1000)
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
    batch.shape(
      kind + Math.floor(random() * 2),
      x,
      height(x, z) - 0.15,
      z,
      w,
      h,
      w,
      random() > 0.5 ? '#fbecf8' : '#c9caec',
      random() * 6.28,
    )
    if (h > 2 && kind !== 'shrub') block(x, z, 0.34, 0.34)
    decor.shadows.push([x - h * 0.13, z + 0.1, Math.min(w * 0.44, 4.6)])
  }
  if (key !== null) {
    for (const c of map.controlTiles.get(key) ?? []) {
      drawControl(batch, c, height(c.x, c.z))
      const width = c.kind === 'stop' ? 0.095 : 0.235
      block(c.x, c.z, width, width)
      decor.shadows.push([c.x - 0.16, c.z, width * 3])
    }
  }
  if (key !== null) freeway?.(batch, decor, block, key)
  if (key !== null) {
    architecture(batch, map, lots.buildings, roofs, decor, block, plant)
    storefronts(batch, map, lots.buildings, decor, block)
  }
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
    landmarks(batch, map, lots.buildings, decor, block)
    corners(batch, map, lots.buildings, decor, block)
    retail(batch, map, lots.buildings, decor, block)
    fuel(batch, map, lots.buildings, decor, block)
    if (lots.directory) mallBoards(batch, map, decor, block, lots.directory.businesses)
    if (lots.directory) monuments(batch, map, lots.directory.centers, decor, block)
    // Follow every setback in the mall walls. The garage is open below
    // the first deck, with raised floors supported by solid columns.
    for (const b of lots.buildings) {
      if (!b.custom || b.osmId === 117914878 || b.osmId === 157809680 || fuelBuildings.has(b.osmId)) continue
      b.ring.forEach(([x, z], i) => {
        const [u, v] = b.ring[(i + 1) % b.ring.length]
        block((x + u) / 2, (z + v) / 2, Math.hypot(u - x, v - z), 0.16, Math.atan2(z - v, u - x))
      })
    }
    for (const [x, z] of garageColumns) block(x, z, 0.8, 0.8, garageYaw)
  } else if (rows && obstructed) {
    for (const row of rows) populate(row, map, batch, decor, block, obstructed)
  }
  const lampPole = '#64576a'
  function lamp(x: number, z: number, yaw: number, h: number) {
    if (civicGround(x, z) || map.rail?.occupied(x, z, 1.4)) return
    if (map.parking?.contains(x, z) || collision(x, z, 1.75) || map.closest(x, z).margin < 0.72) return
    if (map.near(x, z).some((s) => s.road.deck && segDist(s, x, z) < s.road.width / 2 + 4.5)) return
    const y = height(x, z),
      ux = Math.sin(yaw),
      uz = Math.cos(yaw),
      add = batch.frame(x, y, z, yaw)
    const u = x + ux * 2.68,
      v = z + uz * 2.68
    add('cylinder', 0, h * 0.48, 0, 0.158, h + 0.34, 0.158, lampPole)
    add('cylinder', 0, 0.43, 0, 0.31, 1.02, 0.31, '#6d6678')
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
  // Space fixtures by distance along each road instead of by OSM node density.
  const ages = new Map<string, number>()
  for (const seg of key === null ? [] : (map.segmentTiles.get(key) ?? [])) {
    if (seg.road.deck || seg.road.freeway) continue
    const road = seg.road,
      u = ages.get(road.name) ?? 0
    ages.set(road.name, u + seg.l)
    const hill = road.name === 'Calaveras Road'
    const interval = hill ? 12 : 16
    const k = Math.floor(u / interval)
    if (Math.floor((u + seg.l) / interval) === k) continue
    const t = ((k + 1) * interval - u) / seg.l
    if (hill) {
      for (const sign of [-1, 1]) {
        const [x, z] = side(seg, t, sign * (road.width / 2 + 0.68)),
          y = height(x, z)
        if (map.closest(x, z).margin < 0.3) continue
        const add = batch.frame(x, y, z, -seg.heading)
        add('box', 0, 0.41, 0, 0.117, 1.15, 0.133, '#c0b19d')
        add('box', 0, 0.832, 0, 0.125, 0.183, 0.146, '#332944')
        add('box', 0, 0.848, 0, 0.13, 0.075, 0.162, '#ffbc62', 0, true)
        const bend = map.segments[map.segments.indexOf(seg) + 3]
        const delta = bend ? Math.sin(bend.heading - seg.heading) : 0
        if (k % 2 === 1 && sign === 1 && Math.abs(delta) > 0.074) {
          const [u, v] = side(seg, t, 8.2)
          if (map.closest(u, v).margin > 1)
            signBoard(u, v, -seg.heading, delta > 0 ? '❯' : '❮', '#ffba38', '#292139', 1.21, 1.4)
        }
      }
      continue
    }
    if (road.name === 'Ayer Street' && seg.a[0] > -187) continue
    if (Math.hypot(seg.a[0] - 25, seg.a[1] + 45) < 22) continue
    const dir = road.dir ? 1 : k % 2 ? 1 : -1
    if (k % 3 === 1) lamp(...side(seg, t, dir * (road.width / 2 + 1.58)), -seg.heading - (dir * pi) / 2, 7.65)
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
  function signBoard(
    x: number,
    z: number,
    yaw: number,
    text: string,
    bg: string,
    fg: string,
    w: number,
    h: number,
  ) {
    const y = height(x, z)
    batch.shape('cylinder', x, y + 1.24, z, 0.091, 2.7, 0.091, '#86768a')
    sign(batch, x + 0.08 * Math.sin(yaw), y + 2.42, z + 0.08 * Math.cos(yaw), yaw, w, h, text, bg, fg)
  }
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
    for (const t of [17, 55, 93]) lamp(...ayer(t, 6.59), -heading - pi / 2, 7.5)
    for (const t of [36, 83]) lamp(...ayer(t, -6.59), -heading + pi / 2, 7.5)
    for (let i = 0; i < 1560; i++) {
      const x = 1130 + random() * 3020,
        z = -1570 + random() * 1490
      if (map.closest(x, z).margin < 9) continue
      plant(x, z, 4 + random() * 11, random() < 0.88 ? 'oak' : 'shrub')
    }
  }
  // Road-facing green name blades. Place each outside all arms.
  const important = new Set([
    'Ayer Street',
    'North Park Victoria Drive',
    'East Calaveras Boulevard',
    'Kennedy Drive',
    'Evans Road',
    'Calaveras Road',
  ])
  for (const j of key === null ? [] : (map.junctionTiles.get(key) ?? [])) {
    if (j.names.length < 2 || j.arms.every((s) => s.road.freeway)) continue
    const divided = Math.hypot(j.p[0] - 5, j.p[1] + 8) < 14
    for (const arm of j.arms) {
      if (arm.road.freeway || (arm.road.dir && arm.a === j.p)) continue
      const heading = arm.heading + (arm.a === j.p ? pi : 0)
      if (divided) {
        const vx = 5 - j.p[0],
          vz = -8 - j.p[1]
        if (vx * Math.sin(heading) - vz * Math.cos(heading) < 0) continue
      }
      const name = divided
        ? arm.road.name.includes('Calaveras')
          ? 'North Park Victoria Drive'
          : 'East Calaveras Boulevard'
        : j.arms.find((s) => !s.road.freeway && s.road.name !== arm.road.name)?.road.name
      if (!name) continue
      const major = divided || (important.has(arm.road.name) && important.has(name))
      if (name === 'Connector' || name === 'Access road' || name === 'Unnamed road') continue
      if (!major && !important.has(arm.road.name) && arm.road.rank === 0 && j.arms.indexOf(arm) > 0) continue
      const px = j.p[0],
        pz = j.p[1],
        r = arm.road.width / 2,
        cs = Math.cos(heading),
        sn = Math.sin(heading)
      const far = j.radius + 2.5
      const x = px - sn * far + cs * (r + 1.94),
        z = pz + cs * far + sn * (r + 1.94)
      if (map.parking?.contains(x, z) || map.closest(x, z).margin < 0.75) continue
      const y = height(x, z)
      // Keep the name blade above the octagon at a shared corner.
      const pole = major || collision(x, z, 2.5) ? 3.65 : 3.1
      batch.shape('cylinder', x, y + pole * 0.5, z, 0.108, pole + 0.38, 0.108, '#8a8295')
      const width = major ? 4.55 : 3.44,
        high = major ? 0.87 : 0.68
      batch.shape('box', x, y + pole, z, width, high, 0.103, '#315761', -heading)
      sign(batch, x - 0.13 * sn, y + pole, z + 0.13 * cs, -heading, width, high, streetName(name), '#12665d')
    }
  }
  if (key === null) {
    const p = map.data.pad,
      yaw = map.data.padHeading
    signBoard(
      p[0] + 17.8 * Math.sin(yaw),
      p[1] - 17.8 * Math.cos(yaw),
      -yaw,
      'MAP EDGE|GAME TURNAROUND',
      '#6f354b',
      '#ffdfa7',
      6.21,
      1.96,
    )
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
      for (const side of [-1, 1]) add('box', side * 1.5, 0.46, 0, 0.16, 1.32, 0.14, '#93535b')
      add('box', 0, 0.87, 0, 4.5, 0.5, 0.27, '#fa976e')
      sign(
        batch,
        p[0] - 0.16 * Math.sin(heading),
        y + 0.87,
        p[1] + 0.16 * Math.cos(heading),
        -heading,
        4.4,
        0.49,
        'MAP EDGE',
        '#a94442',
      )
    }
  }
  batch.finish(scene)
  return { decor, collision, batch }
}

export function scenery(scene: T.Scene, map: Terrain, lots: Lots, roofs: Uint16Array) {
  const freeway = freewayPlan(map, lots.buildings)
  const core = district(scene, map, lots, roofs, null)
  const mobile = document.documentElement.classList.contains('touch-ui')
  const detail = mobile ? mobileDetail(core.batch) : null
  const refresh = (batch: Batches, x: number, z: number) => {
    batch.update(x, z)
    detail?.(batch, x, z)
  }
  const active = new Map<number, ReturnType<typeof district>>()
  const nearby: ReturnType<typeof district>[] = []
  const trees = new Map<number, [number, number, number][]>()
  for (const p of lots.trees ?? []) put(trees, bucket(p[0], p[1]), p)
  const buildings = new Map<number, Lot[]>()
  const suites = new Map<number, import('./commerce').Merchant[]>()
  for (const m of lots.directory?.businesses ?? []) if (m.front && m.building) put(suites, m.building, m)
  for (const lot of lots.buildings) {
    if (fuelBuildings.has(lot.osmId)) continue
    lot.suites = suites.get(lot.osmId)
    let x = 0,
      z = 0
    for (const [u, v] of lot.ring) {
      x += u
      z += v
    }
    put(buildings, bucket(x / lot.ring.length, z / lot.ring.length), lot)
  }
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
    ...map.controlTiles.keys(),
  ])
  const dist = (x: number, z: number, k: number) => {
    const i = ((((k + 500) % 1000) + 1000) % 1000) - 500,
      j = (k - i) / 1000
    return Math.hypot((i + 0.5) * 192 - x, (j + 0.5) * 192 - z)
  }
  let lastX = 1e6,
    lastZ = 1e6
  function update(x: number, z: number) {
    if (Math.hypot(lastX - x, lastZ - z) < 16) return
    lastX = x
    lastZ = z
    refresh(core.batch, x, z)
    for (const [key, area] of active) {
      if (dist(x, z, key) > (mobile ? 737 : 802)) {
        area.batch.destroy(scene)
        active.delete(key)
      }
    }
    const home = bucket(x, z)
    for (let j = -4; j <= 4; j++)
      for (let i = -4; i <= 4; i++) {
        const k = home + i + 1000 * j
        if (!keys.has(k) || dist(x, z, k) > 670 || active.has(k)) continue
        active.set(
          k,
          district(
            scene,
            map,
            { buildings: buildings.get(k) ?? [], grounds: [], trees: trees.get(k) },
            roofs,
            k,
            core.batch,
            rows.get(k),
            core.collision,
            freeway,
          ),
        )
      }
    nearby.length = 0
    for (const [k, v] of active) {
      refresh(v.batch, x, z)
      // Include neighboring cells for long rows, even at a tile seam.
      if (dist(x, z, k) < 350) nearby.push(v)
    }
  }
  function collision(x: number, z: number, r: number) {
    if (core.collision(x, z, r)) return true
    for (const v of nearby) if (v.collision(x, z, r)) return true
    return false
  }
  function flats(x: number, z: number, size: number): Flat {
    const stat = core.decor
    const result = {
      lawns: stat.lawns,
      paving: stat.paving.slice(),
      shadows: stat.shadows.slice(),
      lights: stat.lights.slice(),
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
  return { collision, flats, update }
}
