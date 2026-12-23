import * as T from 'three'
import type { Batches } from '../batch'
import { STRIDE, bucket, type Terrain } from '../map'
import { ashlandTree } from './ashlandTree'
import { treePart } from './crowns'
import { at, beds, belt, cuts } from './dempseyPlan'

const concrete = new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true, flatShading: true })

// One streamable strip mesh. Follow the triangle-interpolated ground under
// both edges. The raised portion always dies below grade outside the pads.
function edges(batch: Batches, map: Terrain, compact: boolean) {
  const xyz: number[] = [], rgb: number[] = [], indices: number[] = []
  // City details 410, 427 and 436. Lay the lip just above this game's terrain.
  const curb = [
    [0, -.046, 0x433b3a], [.035, .036, 0xb4a696], [.402, .021, 0x837569],
    [.45, .12, 0xc1b09a], [.47, .145, 0xe6d5b8], [.6, .145, 0xb8ad9e],
  ]
  const walk = [...curb, [.618, .141, 0x7e7168], [.641, .146, 0xcabeb1],
    [1.79, .168, 0xb9afa3], [1.83, .165, 0x968879], [1.87, -.033, 0x605246]]
  const verge = [...curb, [.65, .047, 0x9b8766], [.71, -.045, 0x5f523a]]
  function stretch(a: number, b: number, side: number) {
    const profile = side > 0 ? walk : verge
    const n = profile.length
    const stations = new Map<number, number>([[a, 0], [b, 0]])
    for (const d of [.34, .65, 1, 1.52]) {
      stations.set(a + d, 0)
      stations.set(b - d, 0)
    }
    // Narrow V scores every four feet and a full joint every third slab.
    for (let i = Math.ceil((a + .1) / 1.2192); i * 1.2192 < b - .1; i++) {
      const u = i * 1.2192, wide = i % 3 === 0
      stations.set(u, wide ? 2 : side > 0 && !compact ? 1 : 0)
      if (wide || (side > 0 && !compact)) {
        const width = wide ? .031 : .018
        stations.set(u - width, 0)
        stations.set(u + width, 0)
      }
    }
    for (const [u, joint] of [...stations].sort(([i], [j]) => i - j)) {
      const d = Math.min(u - a, b - u)
      const shade = side < 0
        ? 1 - .4 * Math.max(...belt.map(([s, v, , w]) =>
          Math.max(0, 1 - Math.hypot((s - u) / w, (v + 9) / 11))))
        : 1 - .36 * Math.max(0, 1 - Math.min(Math.abs(u - 93), Math.abs(u - 142)) / 5)
      const corner = side < 0 ? 0 : Math.max(0, 18.6 - u, u - 194) ** 2 / 25
      for (const [j, [r, h, tint]] of profile.entries()) {
        const [x, z] = at(u, side * (6.329 + r + corner))
        const score = joint === 2 || (joint === 1 && r >= .618)
        const ramp = T.MathUtils.smoothstep(d, 0, 1.52 - Math.max(0, r - .45) * .77)
        const lift = T.MathUtils.lerp(Math.min(-.015, h), h - (score ? .001 : 0), ramp)
        const k = xyz.length / 3, color = new T.Color(tint)
        color.multiplyScalar(shade * (score ? .49 : 1))
        xyz.push(x, map.height(x, z) + lift, z)
        rgb.push(color.r, color.g, color.b)
        if (j && u > a) indices.push(k - n - 1, k - n, k, k, k - 1, k - n - 1)
      }
    }
  }
  let start = 13
  for (const [a, b] of cuts) {
    stretch(start, a, 1)
    start = b
  }
  stretch(start, 199.8, 1)
  stretch(8, 202, -1)

  // Sparse, straw-coloured clumps break the low silhouette at the dry
  // gaps. Use the same draw and a local sequence independent of scenery.
  for (let i = 0; i < 142; i++) {
    const u = 11 + i * 1.32 + .28 * Math.cos(i * 21)
    const v = -8.4 - 1.05 * Math.cos(i * 1.73)
    const [x, z] = at(u, v), y = map.height(x, z)
    const h = .24 + .19 * Math.sin(i * 2.1) ** 2
    for (let j = 0; j < 7; j++) {
      const a = i + j * 2.41, dx = Math.cos(a), dz = Math.sin(a)
      const k = xyz.length / 3
      xyz.push(x + .13 * dx, y - .05, z + .13 * dz,
        x + .13 * dx + .096 * dz, y - .05, z + .13 * dz - .096 * dx,
        x + .38 * dx, y + h * (.74 + .26 * dz), z + .38 * dz)
      rgb.push(.1, .061, .038, .19, .124, .047, .64, .45 + .1 * dx, .163)
      indices.push(k, k + 1, k + 2)
    }
  }
  // Pack low plantings into the same draw. A skirt and staggered upper
  // whorl give a soft outline without expanding other shrub batches.
  for (const [a, b, v] of beds) {
    const west = v < 0, count = Math.ceil((b - a) / (west ? 1.49 : .86))
    for (let i = 0; i <= count; i++) {
      const u = a + i * (b - a) / count
      const [x, z] = at(u, v + Math.sin(7 * u) * (west ? .55 : .16))
      const y = map.height(x, z)
      const h = (.68 + .38 * Math.sin(9 * u) ** 2) * (west ? 1.42 : .77)
      const mid = new T.Color([0x83783e, 0x466741, 0x697c46, 0x516c46][Math.floor(7 * u) % 4])
      const n = compact ? 5 : 7
      const tip = xyz.length / 3
      xyz.push(x, y + h, z)
      rgb.push(.35, .39, .086)
      for (let j = 0; j < n; j++) {
        const a = u + j * 2 * Math.PI / n
        const r = h * (.92 + .19 * Math.sin(13 * a))
        const k = xyz.length / 3, next = j + 1 < n ? k + 2 : tip + 1
        xyz.push(x + Math.cos(a) * r, y - .18, z + Math.sin(a) * r,
          x + Math.cos(a + .38) * .71 * r, y + h * (.64 + .15 * Math.sin(a * 12)),
          z + Math.sin(a + .38) * .71 * r)
        rgb.push(.022, .029, .041, mid.r, mid.g, mid.b)
        indices.push(k, k + 1, next, next, k + 1, next + 1, k + 1, tip, next + 1)
      }
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const mesh = new T.Mesh(geo, concrete)
  mesh.name = 'Dempsey Road • Richter to Mount Shasta'
  geo.computeBoundingBox()
  geo.boundingBox!.getCenter(mesh.position)
  geo.translate(-mesh.position.x, -mesh.position.y, -mesh.position.z)
  batch.attach(mesh)
}

// The old procedural cypress falls next to vacant City site 18344.
// Keep its existing small blocker visible as a low planting, with all
// random draws, lighting and the actual collision rectangle preserved.
export function dempseyLowPlant(x: number, z: number) {
  return Math.abs(x - 217.412) < .02 && Math.abs(z - 1513.148) < .02
}

export function dempsey(key: number, batch: Batches, map: Terrain) {
  if (key !== 7 * STRIDE && key !== 1 + 7 * STRIDE && key !== 1 + 8 * STRIDE) return
  const compact = document.documentElement.classList.contains('touch-ui')
  if (key === bucket(...at(106, 0))) edges(batch, map, compact)
  for (const [u, v, h, w] of belt) {
    const [x, z] = at(u, v)
    if (key !== bucket(x, z)) continue
    const tint = u < 60 ? '#eacf97' : u < 145 ? '#d5e9c7' : '#eef0ae'
    const form = compact ? treePart(batch, 'round', 0, true) : ashlandTree(batch, true)
    batch.shape(form, x, map.height(x, z) - .1, z, w, h, w * .88, tint, u)
  }
}
