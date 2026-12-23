import * as T from 'three'
import type { Batches } from '../batch'
import type { Terrain } from '../map'
import type { Flat } from '../ground'
import { treePart } from './crowns'

// Kennedy Drive between Old Evans and Evans. Local metres east and south.
// Fit to way 8956965 © OpenStreetMap contributors, ODbL 1.0. The city's
// sweetgum inventory gives the groups. Heights approximate 2020 3DEP tops.
// Leave out stems landing on driveway pads and keep the two stock trunks.
const trees: [number, number, number, number, string][] = [
  [596.44, -903.70, 10.8, 7.0, '#f2f9cf'], // 28089
  [630.29, -912.72, 11.6, 7.6, '#e2efc4'], // 28090
  [662.22, -920.94, 12.2, 7.9, '#f9e1b1'], // 28091
  [674.78, -924.89, 12.6, 7.1, '#e7f4c0'], // 22997
  // Shift north stems behind the narrower in-game sidewalk.
  [594.85, -925.00, 13.6, 9.3, '#eddcb0'], // 30722
  [632.06, -935.12, 7.8, 6.2, '#e0f9dc'], // 24276
  [645.25, -938.10, 9.5, 7.0, '#ffe9c6'], // 24275
]

function gum(batch: Batches) {
  return treePart(batch, 'gum', 0, document.documentElement.classList.contains('touch-ui'))
}

// Change only the crown and bark at these existing stem coordinates.
// Their generation draws, shadows and collision boxes stay in place.
export function kennedyCrown(batch: Batches, x: number, z: number) {
  if ((x === 641.3 && z === -916) || (x === 651.6 && z === -939.9))
    return gum(batch)
}

type Frontage = [number, number, number, number, number]
const boards = ['#ae7452', '#90614b', '#ab7359', '#95604a', '#a26b50', '#bd8761']

// Keep the built-in divider as a plinth. Match its own frame so the
// vertical boards can scribe to the ground even on the steeper yards.
function facing(batch: Batches, map: Terrain, decor: Flat, [x, z, , length, yaw]: Frontage) {
  const y = map.height(x, z)
  const add = batch.frame(x, y, z, yaw)
  const foot = (t: number) => map.height(x + Math.sin(yaw) * t, z + Math.cos(yaw) * t) - y
  const bays = Math.ceil(length / 2.35), pitch = length / bays
  const count = Math.ceil(pitch / .169), span = pitch / count
  const seed = Math.floor(x)
  for (let i = 0; i <= bays; i++) {
    const t = i * pitch - length / 2
    const top = Math.max(1.16, 1.29 + foot(Math.min(t + pitch / 2, length / 2)) - (i >= bays - 1 ? .15 : 0))
    const base = foot(t) - .095
    const cap = Math.max(top + .08, 1.37 + foot(t))
    add('box', 0, (base + cap) / 2, t, .21, cap - base, .145, '#674739')
    add('box', 0, cap, t, .238, .048, .18, '#d8a579')
    if (i === bays) break
    for (let j = 0; j < count; j++) {
      const v = t + (j + .5) * span
      const bottom = foot(v) - .051
      const color = boards[(seed + j * 7 + i * 3 + Math.floor(j * j * .27)) % boards.length]
      add('box', 0, (bottom + top) / 2, v, .18, top - bottom, span - .012, color)
    }
    add('box', 0, top - .13, t + pitch / 2, .201, .082, pitch, '#764b37')
    add('box', 0, top, t + pitch / 2, .216, .053, pitch, '#c49169')
  }
  decor.shadows.push([x, z, length / 2 + .27, -yaw, .16])
}

// Signed station from the small change of grade at (613.4, -921.26).
// Break the curb on both sides of each skew driveway, including its flare.
const walks = [
  [-1, -21.1, 9.65], [-1, 16.1, 44.0], [-1, 51.0, 65.5],
  [1, -23.9, -13.5], [1, -6.55, 3.62], [1, 10.3, 26.55],
  [1, 33.2, 36.9], [1, 43.5, 61.72],
]
const concrete = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
const section = [
  [6.06, -.025, 0x39333c], [6.105, .036, 0x7a7069],
  [6.37, .035, 0x645c56], [6.405, .136, 0xafa59b],
  [6.44, .153, 0xcfc3b9], [6.57, .151, 0xb5a89b],
  [6.59, .146, 0x948a83], [6.62, .151, 0xb3a79d],
  [7.91, .166, 0xaa9e93], [7.98, .15, 0x908476],
  [8.02, -.04, 0x4b403c],
].map(([d, h, tint]) => ({ d, h, color: new T.Color(tint) }))

function sidewalk(batch: Batches, map: Terrain) {
  const xyz: number[] = [], rgb: number[] = [], indices: number[] = []
  for (const [side, start, end] of walks) {
    const n = Math.round((end - start) / 1.48)
    const pitch = (end - start) / n
    const stations = new Set([start, end])
    for (let i = 1; i < n; i++) {
      const t = start + i * pitch
      stations.add(t - .025).add(t).add(t + .025)
    }
    if (start < 0 && end > 0) stations.add(0)
    for (const delta of [.32, .74, 1.14]) stations.add(start + delta).add(end - delta)
    for (const t of [...stations].sort((a, b) => a - b)) {
      const angle = t < 0 ? .29997 : .24569
      const x0 = 613.4 + Math.cos(angle) * t, z0 = -921.26 - Math.sin(angle) * t
      // Blend the two normals near the kink so both edges meet.
      const normal = T.MathUtils.lerp(.29997, .24569, T.MathUtils.smoothstep(t, -2, 2))
      const edge = Math.min(t - start, end - t)
      const panel = (t - start) / pitch
      const seam = Math.abs(panel - Math.round(panel)) < .001
      for (const [j, { d, h, color }] of section.entries()) {
        const x = x0 + side * d * Math.sin(normal), z = z0 + side * d * Math.cos(normal)
        const ramp = T.MathUtils.smoothstep(edge, 0, 1.36 - (d - 6) * .28)
        const groove = seam && (d > 6.57 || Math.round(panel) % 3 === 0)
        const lift = T.MathUtils.lerp(-.025, h, ramp) - (groove ? .009 : 0)
        let light = groove ? .48 : 1 + .037 * Math.sin(7.2 * panel)
        for (const [u, v, , w] of trees) {
          const r = Math.hypot(x - u + 1, z - v)
          light *= .62 + .38 * T.MathUtils.smoothstep(r, .19 * w, .52 * w)
        }
        const k = xyz.length / 3, a = k - section.length
        xyz.push(x, map.height(x, z) + lift, z)
        rgb.push(color.r * light, color.g * light, color.b * light)
        if (j && t !== start) indices.push(a - 1, a, k, k, k - 1, a - 1)
      }
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  g.setIndex(indices)
  g.computeVertexNormals()
  const mesh = new T.Mesh(g, concrete)
  mesh.name = 'Kennedy Drive walks'
  mesh.position.set(637, 0, -927)
  g.translate(-637, 0, 927)
  batch.attach(mesh)
}

export function kennedy(batch: Batches, map: Terrain, decor: Flat, frontages: Frontage[]) {
  sidewalk(batch, map)
  for (const f of frontages) {
    const [x, z, w] = f
    if (w !== .12 || x < 593 || x > 669 || z > -901 || z < -948) continue
    const hit = map.closest(x, z, 0)
    if (hit.seg.road.way === 8956965 && hit.d < 14) facing(batch, map, decor, f)
  }
  const part = gum(batch)
  for (const [x, z, h, w, tint] of trees) {
    batch.shape(part, x, map.height(x, z) - .09, z, w, h + .09, w, tint, x)
    decor.shadows.push([x, z, .77], [x - h * .1, z + .12, w * .44])
  }
}
