import * as T from 'three'
import { bucket, put, type Terrain } from './map'
import type { Batches } from './batch'
import type { Flat } from './ground'
import { sapling } from './hammondSapling'
import { halo } from './signs'
import { plant, span, support, type Props, type Support } from './streetscape/props'

// Hammond Way, OSM 158699948. Distances are from the v15 road centreline,
// positive to the east. The jogs matter at the north end of the warehouse.
const street = [
  [-1713.5, 1372.65],
  [-1694.57, 1442.18],
  [-1678.72, 1519.83],
  [-1669.96, 1555.21],
  [-1634.51, 1733.85],
]
function cross(z: number, offset = 0) {
  const i = Math.max(
    1,
    street.findIndex((p) => p[1] >= z),
  )
  const [x0, z0] = street[i - 1],
    [x1, z1] = street[i]
  const slope = (x1 - x0) / (z1 - z0),
    scale = Math.hypot(1, slope)
  return { x: x0 + (z - z0) * slope + offset * scale, z, yaw: Math.atan(slope), scale }
}

// Consume the usual procedural tree draws before retiring only the trees on
// the two surveyed verges. The rest of the seeded district remains identical.
export function hammondVerge(x: number, z: number) {
  if (x < -1726 || x > -1622 || z < 1390 || z > 1715) return false
  const c = cross(z),
    side = (x - c.x) / c.scale
  return Math.abs(side) >= 7 && Math.abs(side) <= 12.2
}

const cells = new Map<number, ((p: Props) => void)[]>()
function own(x: number, z: number, draw: (p: Props) => void) {
  put(cells, bucket(x, z), draw)
}

// CIP 4301. Six 25 ft poles on 3 ft exposed concrete bases, with a 4 ft
// swept arm and a single 310 W module. Longitudinal stations are estimates
// fitted to the city's exhibit. Reuse shared instanced primitives throughout.
const ink = '#30313a',
  graphite = '#424653'
function solar({ batch, map, decor, block }: Props, z: number) {
  const { x, yaw } = cross(z, -7.82),
    y = map.height(x, z)
  const add = batch.frame(x, y, z, yaw)
  const at = (d: number, h: number) => [x + d * Math.cos(yaw), y + h, z - d * Math.sin(yaw)]
  add('cylinder', 0, 0.386, 0, 0.61, 1.055, 0.61, '#d1cabc')
  add('cylinder', 0, 0.964, 0, 0.39, 0.1, 0.39, ink)
  add('cylinder', 0, 2.81, 0, 0.164, 3.6, 0.164, ink)
  add('cylinder', 0, 6.57, 0, 0.126, 3.94, 0.126, ink)
  add('cylinder', 0, 9, 0, 0.097, 1.03, 0.097, graphite)
  let last = at(-0.235, 8.35)
  for (const [u, h] of [
    [0.31, 8.8],
    [0.8, 9.045],
    [1.22, 9.14],
  ]) {
    const next = at(u, h)
    batch.beam(last, next, 0.072, ink)
    last = next
  }
  add('box', 1.36, 9.14, 0, 0.375, 0.077, 0.36, ink)
  const lit = !location.search.includes('daylight')
  for (const v of [-0.079, 0.079])
    add('box', 1.382, 9.091, v, 0.254, 0.028, 0.135, lit ? '#fff9de' : '#cacac6', 0, lit)
  add('box', 0, 9.476, 0, 0.66, 0.174, 0.34, ink)
  // South-facing module on a 10 degree bracket. The battery housing and
  // pale edges separate the wafer-thin panel from the sky from below.
  const angle = Math.PI / 18,
    cos = Math.cos(angle),
    sin = Math.sin(angle)
  function panel(dx: number, v: number, rise: number, w: number, h: number, d: number, color: string) {
    const o = batch.obj
    o.position.set(x + dx, y + 9.64 + rise * cos - v * sin, z + v * cos + rise * sin)
    o.rotation.set(angle, 0, 0)
    o.scale.set(w, h, d)
    batch.put('box', color)
  }
  panel(0, 0, 0, 1.645, 0.035, 0.955, '#252e3d')
  for (const d of [-0.8, 0.8]) panel(d, 0, -0.01, 0.048, 0.063, 0.955, graphite)
  for (const v of [-0.447, 0.447]) panel(0, v, -0.01, 1.645, 0.063, 0.044, graphite)
  for (const d of [-0.26, 0.26]) panel(d, 0, -0.057, 0.05, 0.078, 0.83, '#616369')
  block(x, z, 0.61, 0.61)
  decor.shadows.push([x - 0.12, z, 0.67])
  if (lit) {
    const [u, h, v] = at(1.382, 9.04)
    halo(batch, u, h, v, 4.3, '#ffe7b5', 0.94)
    decor.lights.push([u + 1.8, v - 0.4, 15.2])
  }
}
for (const z of [1444, 1497, 1550, 1603, 1656, 1709]) own(cross(z, -7.82).x, z, (p) => solar(p, z))

// The opposite silhouette in the completed project photos. Positions and
// wire sag are illustrative. Stop short of v15's surveyed lights to the north.
const line: Support[] = [1441, 1501, 1566, 1628, 1689].map((z, i) => [
  cross(z, 7.57).x,
  z,
  10.45 + 0.22 * (i % 3),
])
line.forEach(([x, z], i) => {
  own(x, z, (p) => support(p, line, i))
  if (i) own(x, z, (p) => span(p, line, i - 1))
})

// A small repeating alpha tile, generated once, prefiltered to avoid
// shimmering diamonds on oblique approaches. No source image or extra pass.
let weave: T.MeshLambertMaterial | undefined
function wire() {
  if (weave) return weave
  const n = 64,
    data = new Uint8Array(n * n * 4)
  for (let v = 0; v < n; v++)
    for (let u = 0; u < n; u++) {
      const a = Math.min((u + v) % n, n - ((u + v) % n))
      const b = Math.min(Math.abs(u - v), n - Math.abs(u - v))
      const i = (v * n + u) * 4,
        shade = a < b ? 201 : 119
      data.set(
        [shade, shade + 5, shade + 10, Math.round(225 * T.MathUtils.clamp(2.75 - Math.min(a, b), 0, 1))],
        i,
      )
    }
  const texture = new T.DataTexture(data, n, n)
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.magFilter = T.LinearFilter
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.colorSpace = T.SRGBColorSpace
  texture.needsUpdate = true
  weave = new T.MeshLambertMaterial({
    map: texture,
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
  })
  weave.forceSinglePass = true
  return weave
}

type Strip = { pos: number[]; uv: number[] }
function fence({ batch, map, decor, block }: Props, a: number, b: number, mesh: Strip) {
  const A = cross(a, 8.3),
    B = cross(b, 8.3)
  const dx = B.x - A.x,
    dz = b - a,
    len = Math.hypot(dx, dz)
  const n = Math.ceil(len / 3.14),
    pitch = len / n,
    height = 2.17
  let last: number[] = []
  for (let i = 0; i <= n; i++) {
    const x = A.x + (dx * i) / n,
      z = a + (dz * i) / n,
      y = map.height(x, z)
    const tube = i === 0 || i === n ? 0.106 : 0.064
    if (i || !mesh.pos.length) {
      batch.shape('box', x, y + 1.035, z, tube, 2.38, tube, '#a9afb4', 0.197)
      batch.shape('box', x, y + 2.238, z, tube + 0.04, 0.047, tube + 0.04, '#cdd2ce', 0.197)
    }
    if (i) {
      const [u, h, v] = last,
        midX = (u + x) / 2,
        midZ = (v + z) / 2,
        yaw = Math.atan2(dx, dz)
      batch.beam([u, h + height, v], [x, y + height, z], 0.058, '#9faab0', 'box')
      batch.beam([u, h + 0.125, v], [x, y + 0.125, z], 0.035, '#64696e', 'box')
      const L = [u, h + 0.11, v],
        R = [x, y + 0.11, z],
        P = [x, y + height, z],
        Q = [u, h + height, v]
      mesh.pos.push(...L, ...R, ...P, ...L, ...P, ...Q)
      const r = Math.round(pitch / 0.106),
        k = 18
      mesh.uv.push(0, 0, r, 0, r, k, 0, 0, r, k, 0, k)
      block(midX, midZ, 0.105, pitch + 0.015, yaw)
      decor.shadows.push([midX - 0.11, midZ, pitch * 0.5 + 0.19, -yaw, 0.13])
    }
    last = [x, y, z]
  }
}

// Street-facing sections only. Respect all baked pavement and driveway
// flares, even where the aerial and the game disagree at the pavement edge.
const sections = [
  [1396, 1442.18],
  [1442.18, 1508],
  [1568, 1707],
]
const net = new Map<number, number[][]>()
for (const [a, b] of sections) {
  const z = (a + b) / 2
  put(net, bucket(cross(z, 8.3).x, z), [a, b])
}

// Mature rounded crowns bookend the shed in NAIP. The smaller west row
// follows the saplings in the city's closeout photos, with estimated spacing.
for (const [z, d, h, w] of [
  [1435.5, 14.7, 9.4, 8.8],
  [1493.8, 10.9, 11.8, 8.35],
  [1424, -9.9, 3.1, 1.75],
  [1458, -9.6, 4.4, 2.65],
  [1478, -9.5, 3.8, 2.1],
  [1511, -9.7, 3.35, 2.3],
  [1532, -10, 3.5, 2.3],
  [1570, -9.6, 3.05, 1.68],
  [1591, -10, 4.1, 2.3],
  [1616, -9.8, 3.7, 2.3],
  [1644, -9.7, 3.88, 2.42],
  [1672, -9.4, 3.1, 1.8],
  [1695, -9.6, 4.05, 2.13],
]) {
  const { x } = cross(z, d)
  own(x, z, (p) => (d > 0 ? plant(p, [x, z, h, w, 'round']) : sapling(p, x, z, h, w)))
}

// Flanking strips are painted into the existing terrain atlas before parking
// and road surfaces. No change to road widths, edges, stall paint or heights.
for (const [a, b] of [
  [1392, 1442.18],
  [1442.18, 1519.83],
  [1519.83, 1555.21],
  [1555.21, 1713],
]) {
  // Short pieces also reach the smaller car-centred texture at tile seams.
  const count = Math.ceil((b - a) / 48)
  for (let i = 0; i < count; i++) {
    const z = a + ((b - a) * (i + 0.5)) / count,
      { x, yaw, scale } = cross(z)
    own(x, z, ({ decor }) => {
      for (const [d, w, color] of [
        [-9.55, 5.25, '#656648'],
        [-8.03, 1.9, '#6e704f'],
        [-11.85, 1.6, '#716b58'],
        [9.94, 6.4, '#737257'],
        [7.8, 1.83, '#686a4f'],
        [8.43, 0.37, '#827660'],
      ] as const) {
        decor.paving.push({
          x: x + d * scale,
          z,
          yaw: -yaw,
          w,
          d: ((b - a) * scale) / count + 0.26,
          color,
          grass: true,
        })
      }
    })
  }
}

// Ambient occlusion on the concrete toe at the two public-facing walls.
// Match the Canvas rotation convention (opposite to Three's yaw).
for (const [x, z, u, v] of [
  [-1679.93, 1444.49, -1667.59, 1507.53],
  [-1667.59, 1507.53, -1626.81, 1499.61],
]) {
  own((x + u) / 2, (z + v) / 2, ({ decor }) => {
    const angle = Math.atan2(x - u, v - z),
      length = Math.hypot(u - x, v - z)
    decor.shadows.push([(x + u) / 2, (z + v) / 2, length * 0.5, angle, 0.74])
  })
}

// East verge of north Hammond Way, OSM 158699948. UP's 2009 facility
// plan identifies the perimeter fence. In two 2020 3DEP strips its narrow
// upright profile tops out near 2.1 m. Follow the v21 apron at a small
// setback instead of projecting the measured line into the parking surface.
const north = new Map<number, number[]>()
const bays = 120
function stake(i: number) {
  const t = i / bays,
    z = 1015 + 357 * t,
    offset = 13.18 - 0.48 * t,
    slope = 75.33 / 373.13
  return { x: -1788.83 + (z - 999.52) * slope + offset * Math.hypot(1, slope), z }
}
for (let i = 0; i < bays; i++) {
  const { x, z } = stake(i + 0.5)
  put(north, bucket(x, z), i)
}

// Only the street silhouette. Keep v21's yard stock, trees, lights and
// contacts. Each bay owns its first post, including at streaming seams.
function northFence({ batch, map, decor }: Props, i: number, mesh: Strip) {
  const { x, z } = stake(i),
    { x: u, z: v } = stake(i + 1),
    y = map.height(x, z),
    h = map.height(u, v)
  const top = 2.1,
    toe = 0.08,
    length = Math.hypot(u - x, v - z),
    yaw = Math.atan2(u - x, v - z)
  function post(a: number, b: number, c: number, end: boolean) {
    const d = end ? 0.092 : 0.061
    batch.shape('cylinder', a, b + 0.99, c, d, 2.24, d, '#858e93')
    batch.shape('cylinder', a, b + top, c, d + 0.027, 0.073, d + 0.027, '#bbc1bd')
  }
  post(x, y, z, i === 0)
  if (i + 1 === bays) post(u, h, v, true)
  batch.beam([x, y + top, z], [u, h + top, v], 0.042, '#b4bcbf', 'box')
  batch.beam([x, y + toe, z], [u, h + toe, v], 0.021, '#575752', 'box')
  const a = [x, y + toe, z], b = [u, h + toe, v], c = [u, h + top, v], d = [x, y + top, z]
  mesh.pos.push(...a, ...b, ...c, ...a, ...c, ...d)
  // One diagonal repeat spans about 51 mm normal to the wire.
  const w = Math.round(length / 0.072), k = Math.round((top - toe) / 0.072)
  mesh.uv.push(0, 0, w, 0, w, k, 0, 0, w, k, 0, k)
  // Worn strip on the verge, with a soft contact edge at the posts.
  const mx = (x + u) / 2, mz = (z + v) / 2
  decor.shadows.push([mx - 0.21, mz, length / 2 + 0.17, -yaw, 0.12])
  decor.paving.push({
    x: mx - 0.44 * Math.cos(yaw), z: mz + 0.44 * Math.sin(yaw),
    yaw: -yaw, w: 1.16, d: length + 0.06, color: '#83775f', grass: true,
  })
}

export function hammond(key: number, batch: Batches, map: Terrain, decor: Flat, block: Props['block']) {
  const draws = cells.get(key),
    runs = net.get(key),
    frontage = north.get(key)
  if (!draws && !runs && !frontage) return
  const props = { batch, map, decor, block }
  for (const draw of draws ?? []) draw(props)
  if (!runs && !frontage) return
  const mesh: Strip = { pos: [], uv: [] }
  for (const [a, b] of runs ?? []) fence(props, a, b, mesh)
  for (const i of frontage ?? []) northFence(props, i, mesh)
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(mesh.pos, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(mesh.uv, 2))
  g.computeVertexNormals()
  g.computeBoundingBox()
  const o = new T.Mesh(g, wire())
  g.boundingBox!.getCenter(o.position)
  g.translate(-o.position.x, -o.position.y, -o.position.z)
  batch.attach(o)
}
