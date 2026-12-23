import * as T from 'three'
import type { Batches } from '../batch'
import type { Flat } from '../ground'
import type { Terrain } from '../map'
import { ashlandTree } from './ashlandTree'
import { palmPart } from './ashlandPalm'
import { treePart } from './crowns'

// South Park Victoria between Olympic and Platt. Station along way 8930221
// from Lassen, positive offset northeast. © OpenStreetMap contributors, ODbL.
// Fit city pavement, tree and ROW observations to the narrower playable road.
const dx = .58690156, dz = .8096583
const at = (t: number, v: number): [number, number] =>
  [435.01 + dx * t + dz * v, 1132.24 + dz * t - dx * v]
const material = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })

// Match three existing 3DEP peaks only. Keep their stems, heights, random
// draws and collision boxes. The tall taper is a silhouette, not a species ID.
export function olympicCrown(batch: Batches, map: Terrain, x: number, z: number, h: number, yaw: number) {
  const tall = x === 510.9 && z === 1214.2
  const small = x === 492.7 && z === 1234
  if (!tall && !small && !(x === 496.7 && z === 1237)) return false
  const w = tall ? 7.4 : small ? 5.7 : 8.3
  const key = tall ? treePart(batch, 'spire', 0) : ashlandTree(batch, false)
  batch.shape(key, x, map.height(x, z), z, w, h, w, tall ? '#dfebc9' : '#b2dabb', yaw)
  return true
}

type Section = [offset: number, lift: number, color: number][]
export function olympicWalk(batch: Batches, map: Terrain, decor: Flat) {
  const [x0, z0] = at(111, 0)
  const xyz: number[] = [], rgb: number[] = [], indices: number[] = []
  const tint = new T.Color()
  const day = location.search.includes('daylight')
  const lamps = decor.lights.filter(([x, z]) => Math.hypot(x - x0, z - z0) < 29)
  const shadows = [[110, 13, 4.2], [116, -13, 2.7], [120, -11, 3.9]]
  // Three gaps in the base canopy. Keep the inventoried stump gap open.
  for (const [t, v, h, w, palm] of [
    [102.6, -12.55, 5.9, 5.55, 0], [124.6, 9.82, 5.8, 5.7, 0], [128.7, 9.84, 4.35, 3.4, 1],
  ]) {
    const [x, z] = at(t, v)
    const key = palm ? palmPart(batch) : ashlandTree(batch, false)
    batch.shape(key, x, map.height(x, z) + .08, z, w, h, w, palm ? '#ffeccc' : '#c5e1bf', t)
    decor.shadows.push([x - .55, z + .2, w * .47])
    shadows.push([t - .2, v - .5, w * .47])
  }

  function point(t: number, v: number, y: number, color: number, gain: number) {
    const [x, z] = at(t, v)
    xyz.push(x - x0, y, z - z0)
    tint.setHex(color)
    for (const [along, offset, radius] of shadows) {
      const d = ((t - along) ** 2 + (v - offset) ** 2) / radius ** 2
      if (d < 1) gain *= .54 + .46 * T.MathUtils.smoothstep(d, .18, 1)
    }
    if (!day) for (const [u, w, r] of lamps) {
      const pool = Math.max(0, 1 - ((x - u) ** 2 + (z - w) ** 2) / (r * r)) ** 2
      tint.r += .28 * pool
      tint.g += .15 * pool
      tint.b += .06 * pool
    }
    rgb.push(tint.r * gain, tint.g * gain, tint.b * gain)
  }

  // The northeast planting strip runs on the curb side of the walk.
  // On the southwest, move the walk inboard of both retained stems.
  // Return to the base surface before the corners, signs and path mouths.
  function walk(side: number, from: number, to: number) {
    const east = side > 0
    const edge = east ? 13.05 : 14.55
    const panels = Math.round((to - from) / 1.22), pitch = (to - from) / panels
    function row(t: number, joint = 0) {
      const reach = Math.min(t - from, to - t)
      const blend = T.MathUtils.smoothstep(reach, 0, 2.45)
      // Flare the path back to the original 8.6–10.2 m strip. The
      // southeast end only opens out beyond the lamp at t = 133.55.
      const outer = 8.26
      const tie = T.MathUtils.smoothstep(Math.min((t - from) / 4.6, (to - t) / 1.32), 0, 1)
      const start = 8.94 + (east ? 1.89 : .18) * tie
      const end = start + 1.33 + (east ? 1.08 * (1 - tie) : 0)
      const section: Section = [
        [outer, -.065, 0x514b47], [outer + .03, .041, 0xada398], [outer + .39, .026, 0x726862],
        [outer + .43, .143, 0xcfc2af], [outer + .46, .171, 0xd6cdbc],
        [outer + .6, .171, 0x988b7a], [outer + .62, .136, 0x837657],
        [start - .04, .128, 0x605344], [start, .17, 0xb7ac9e],
        [end, .19, 0x786f61], [end + .035, .13, 0x8a8058],
        [(end + edge) / 2, .155, 0x726944], [edge, .124, 0x56493c],
        [edge + .11, -.08, 0],
      ]
      const stride = 2 * (section.length - 1)
      for (let i = 0; i < section.length - 1; i++) {
        const k = xyz.length / 3, color = section[i][2]
        const groove = i === 8 ? joint : i < 6 && joint === 2 ? 1 : 0
        const soil = i === 6 || i >= 10
        for (const [v, lift] of [section[i], section[i + 1]]) {
          const y = map.height(...at(t, side * v)) + (lift + .06) * blend - .06
          const mottling = soil ? .88 + .12 * Math.sin(t * 2.7 + v) : .66 + .34 * blend
          point(t, side * v, y - groove * .006, color, groove ? .57 / groove : mottling)
        }
        if (t > from) indices.push(k - stride, k - stride + 1, k, k, k - stride + 1, k + 1)
      }
    }
    row(from)
    row(from + .59)
    for (let i = 1; i < panels; i++) {
      const t = from + pitch * i
      row(t - .022)
      row(t, i % 3 === 0 ? 2 : 1)
      row(t + .022)
    }
    row(to - .63)
    row(to - .31)
    row(to)
  }
  walk(-1, 88.8, 135.5)
  walk(1, 91.5, 135.1)

  // Upright bands from April 2020 Santa Clara lidar. Do not bridge
  // ambiguous spans beneath crowns. Board finish and bays use city
  // detail 210 as a visual reference. Caps step with the local grade.
  function screen(from: number, to: number, v: number, height: number, bays: number, warm: boolean) {
    const pitch = (to - from) / bays
    const wood = warm ? [0xa97453, 0xa47658, 0xb27c59, 0x986547] : [0x957466, 0x967f70, 0x877267, 0x9c8071]
    for (let j = 0; j < bays; j++) {
      const a = from + pitch * j
      const [x, z] = at(a + pitch / 2, v)
      const y = map.height(x, z)
      const add = batch.frame(x, y, z, Math.atan2(-dz, dx))
      add('box', 0, .075, 0, pitch, .41, .155, '#938b7b')
      add('box', 0, height - .08, 0, pitch, .14, .095, '#6d5041')
      add('box', 0, height, 0, pitch, .065, .166, warm ? '#ce976d' : '#af9380')
      for (const sign of j === bays - 1 ? [-1, 1] : [-1]) {
        add('box', sign * pitch / 2, height / 2, 0, .135, height + .19, .174, '#655246')
      }
      const slats = Math.round(pitch / .157)
      for (let i = 0; i < slats; i++) {
        const k = xyz.length / 3
        const col = wood[(i * 7 + j * 3 + Math.floor(i / 3)) % wood.length]
        for (const u of [i, i + 1]) {
          const t = a + pitch * u / slats
          point(t, v, y + .26, col, .48)
          point(t, v, y + height - .09, col, u === i ? 1.08 : .85)
        }
        indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3)
      }
    }
  }
  screen(108, 116.7, -14.55, 2.09, 4, false)
  screen(128.2, 134.1, -14.45, 2.02, 3, true)
  screen(115, 131.6, 13.1, 1.88, 7, true)

  // Broader low bands north of the screens, behind the walking surface.
  for (const [from, to, v, h] of [[94, 105.3, 13.31, 1.73], [97.6, 107.7, -14.3, 1.87]]) {
    for (let t = from; t < to; t += .76) {
      const [x, z] = at(t, v + .075 * Math.cos(t * 4))
      const lift = h + .23 * Math.sin(t * 1.05)
      batch.shape('shrub0', x, map.height(x, z) + .09, z, 1.52, lift, 1.48, '#c4d497', t)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  g.setIndex(indices)
  g.computeVertexNormals()
  const mesh = new T.Mesh(g, material)
  mesh.name = 'South Park Victoria / Olympic to Platt'
  mesh.position.set(x0, 0, z0)
  batch.attach(mesh)
}
