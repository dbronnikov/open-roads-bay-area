import * as T from 'three'
import type { Props } from './props'
import { ashlandTree } from './ashlandTree'
import { peppermint } from './peppermint'

// Evans Road, inside of the bend toward Stemel Way. Stations in metres
// northwest of Kennedy. Way 261041761 © OpenStreetMap contributors, ODbL.
// Use the v21 axis for pavement fit. Round each change of heading over
// twelve metres so the offsets meet on the inside of the curve.
const axis = [
  [107.60, 679.97, -1046.63], [134.98, 662.63, -1067.82], [164.65, 641.40, -1088.54],
  [200.72, 611.42, -1108.60], [227.03, 586.95, -1118.27], [254.70, 560.74, -1127.14],
  [276.28, 539.59, -1131.39], [318.85, 497.05, -1133.04], [347.50, 468.44, -1134.60],
  [377.64, 438.35, -1136.24], [410.54, 405.71, -1140.38], [442.27, 375.40, -1149.78],
]
function at(t: number) {
  const i = axis.findIndex(([s]) => t <= s)
  const [a, x, z] = axis[i - 1], [b, u, v] = axis[i]
  return new T.Vector2(x, z).lerp(new T.Vector2(u, v), (t - a) / (b - a))
}
function section(t: number) {
  const a = at(t - 6), b = at(t + 6)
  const center = at(t)
  // Round toward the planted strip only. On the reverse bend an
  // averaged centre would pull the gutter across the asphalt edge.
  const mid = a.clone().lerp(b, .5)
  if (center.clone().sub(a).cross(b.clone().sub(center)) < 0) center.lerp(mid, .5)
  const dir = b.sub(a).normalize()
  return (d: number) => [center.x + d * dir.y, center.y - d * dir.x] as const
}

// City of Milpitas tree inventory, with heights interpreted from 2020
// 3DEP returns and the city's size classes. Positive spread for Nichols'
// peppermint, negative for evergreen pear. Leave existing peak trees at
// 148, 374 and 401. Set the pear at 210 back along the run for the lamp.
const trees = [
  [135.7, 9.2, 14, 8.1], [160.2, 9.1, 9.2, -6.5], [168, 9.2, 9.5, -7],
  [181.1, 9.4, 16.7, 7.1], [184.1, 9, 18.1, 8.8], [189.8, 9.1, 17.5, 8.1],
  [194, 9.2, 15.6, 7.6], [206.8, 9.3, 9.3, -6.9], [218.7, 9, 9.7, -7.6],
  [226.8, 9, 11.2, -8.4], [245.1, 9.1, 17.4, 8.2], [252.1, 9.6, 18.1, 8.4],
  [259, 9.1, 18.5, 8.6], [263.5, 9, 19, 8], [269.3, 9.6, 18.4, 8.6],
  [282.2, 9.7, 8.9, -6.3], [287.9, 9, 6.2, -5.2], [307.7, 9.4, 18.6, 8.8],
  [315.3, 9.7, 18.3, 8.5], [358.2, 9.3, 6.7, -5.2],
].map(([t, d, h, span]) => {
  const [x, z] = section(t)(d)
  return { t, x, z, h, width: Math.abs(span), pear: span < 0 }
})

// City 410 and 427. Gutter, bevel, cap, four-foot walk and soil edge.
// Keep every lip outside the existing travel surface.
const profile = [
  [6.39, -.055, 0x453e41], [6.43, .054, 0x978b80], [6.77, .023, 0x72665e],
  [6.82, .16, 0xb3a69b], [6.84, .175, 0xe6dbca], [6.99, .175, 0xb7aa9b],
  [7.02, .168, 0x897e73], [7.05, .176, 0xc4b9a8], [8.22, .2, 0xbeb4a6],
  [8.26, .192, 0xa4998a], [8.3, .07, 0x776454], [8.35, -.07, 0x463935],
].map(([d, h, c]) => ({ d, h, color: new T.Color(c) }))
const concrete = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })

// Vertical returns behind the planted strip, fitted as capped timber.
// Station limits, initial and final offset, approximate panel height.
// Gaps keep the existing paths, dividers, background trees and pads.
const screens = [
  [153, 169, 10.1, 10.75, 1.91], [169, 188, 10.75, 10.62, 2.03],
  [188, 204, 10.62, 11.38, 2.09], [204, 218, 11.38, 10.6, 2.04],
  [218, 242, 10.6, 10.46, 1.83], [260, 277, 11.18, 11.83, 1.8],
  [277, 295, 11.83, 11.36, 1.97], [295, 302, 11.36, 10.88, 1.92],
  [350, 360, 10.59, 10.49, 1.66], [383, 396, 10.54, 10.45, 1.81],
  [405, 414, 9.92, 9.62, 1.58],
]
const timber = [0xb48361, 0xa37055, 0xa9765c, 0xbc916e, 0xa67861].map(c => new T.Color(c))

export function stemelBend({ batch, map, decor, block }: Props) {
  const xyz: number[] = [], rgb: number[] = [], faces: number[] = []
  function vertex(x: number, y: number, z: number, color: T.Color, light: number) {
    xyz.push(x, y, z)
    rgb.push(color.r * light, color.g * light, color.b * light)
  }
  function shade(t: number, x: number, z: number) {
    let light = 1
    for (const tree of trees) {
      if (Math.abs(tree.t - t) > 9) continue
      const r = Math.hypot(x - tree.x + tree.h * .115, z - tree.z - .18)
      light *= .63 + .37 * T.MathUtils.smoothstep(r, tree.width * .27, tree.width * .62)
    }
    return Math.max(.42, light)
  }
  for (const { t, x, z, h, width, pear } of trees) {
    const form = pear ? ashlandTree(batch, false) : peppermint(batch)
    const tint = pear ? '#dceeb2' : t < 200 ? '#d1e9ed' : '#e5edde'
    batch.shape(form, x, map.height(x, z) - .085, z, width, h + .085, width, tint, t)
    const stem = width * (pear ? .044 : .054)
    block(x, z, stem, stem)
    decor.shadows.push([x, z, .65], [x - h * .115, z + .18, width * .44])
  }

  // Localized low returns at the edge of the city landscape polygons.
  for (const [start, count, height] of [[236, 5, .65], [351, 5, .53], [385, 7, .58], [406, 8, .72]]) {
    for (let i = 0; i < count; i++) {
      const t = start + i * .89
      const [x, z] = section(t)(9.06 + .11 * Math.cos(t * 3))
      const h = height * (.91 + .19 * Math.sin(4 * t))
      batch.shape('shrub0', x, map.height(x, z) - .07, z, h * 1.24, h, h, '#d5d38c', t)
      decor.shadows.push([x, z, h * .83])
    }
  }

  // End the raised walk either side of the full skew driveway envelopes.
  // Short flares finish below the old apron, leaving its surface intact.
  for (const [start, end] of [[128, 323.6], [334.5, 338.3], [349.8, 361.5], [372.8, 416]]) {
    const count = Math.round((end - start) / 1.2192)
    const pitch = (end - start) / count
    const steps = new Set([start, end])
    for (const a of [.34, .74, 1.48]) steps.add(start + a).add(end - a)
    for (let i = 1; i < count; i++) {
      const s = start + i * pitch
      steps.add(s - .022).add(s).add(s + .022)
    }
    for (const t of [...steps].sort((a, b) => a - b)) {
      const point = section(t), panel = (t - start) / pitch
      const joint = Math.abs(panel - Math.round(panel)) < .001
      const edge = Math.min(t - start, end - t)
      for (const [i, { d, h, color }] of profile.entries()) {
        const [x, z] = point(d)
        const lift = T.MathUtils.smoothstep(edge, .09, 1.68 - .32 * (d - 6.39))
        const cut = joint && (i >= 6 || Math.round(panel) % 3 === 0)
        const y = map.height(x, z) + T.MathUtils.lerp(-.065, h, lift) - (cut ? .009 : 0)
        const n = xyz.length / 3, a = n - profile.length
        vertex(x, y, z, color, shade(t, x, z) * (cut ? .33 : .74 + .037 * Math.cos(4 * panel)))
        if (i && t !== start) faces.push(a - 1, n - 1, n, n, a, a - 1)
      }
    }
  }

  // Each cap is level for one bay. Scribe individual boards to the slope.
  for (const [start, end, left, right, h] of screens) {
    const bays = Math.ceil((end - start) / 2.43), pitch = (end - start) / bays
    const post = (i: number) => section(start + i * pitch)(left + (right - left) * i / bays)
    for (let i = 0; i < bays; i++) {
      const [x, z] = post(i), [u, v] = post(i + 1)
      const a = map.height(x, z), b = map.height(u, v), top = Math.max(a, b) + h
      const mx = (x + u) / 2, mz = (z + v) / 2, length = Math.hypot(u - x, v - z)
      const yaw = Math.atan2(z - v, u - x), boards = Math.round(length / .166)
      for (let j = 0; j < boards; j++) {
        const n = xyz.length / 3, tint = timber[(start + i + j * 7 + j * j) % timber.length]
        for (const s of [j / boards, (j + 1) / boards]) {
          const px = x + s * (u - x), pz = z + s * (v - z)
          const light = shade(start + (i + s) * pitch, px, pz) * (s === j / boards ? .78 : 1)
          vertex(px, map.height(px, pz) - .13, pz, tint, light * .49)
          vertex(px, top, pz, tint, light)
        }
        faces.push(n, n + 2, n + 3, n + 3, n + 1, n)
      }
      batch.shape('box', mx, top, mz, length + .02, .074, .177, '#c5916a', yaw)
      batch.shape('box', x, (a + top) / 2, z, .13, top - a + .21, .155, '#815841', yaw)
      if (i === bays - 1 && !screens.some(([s]) => s === end))
        batch.shape('box', u, (b + top) / 2, v, .13, top - b + .21, .155, '#815841', yaw)
      block(mx, mz, length + .12, .17, yaw)
      decor.shadows.push([mx, mz, length / 2 + .1, Math.PI / 2 - yaw, .29])
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  g.setIndex(faces)
  g.computeVertexNormals()
  const mesh = new T.Mesh(g, concrete)
  mesh.name = 'Evans Road at Stemel bend'
  mesh.position.set(535, 32, -1100)
  g.translate(-535, -32, 1100)
  batch.attach(mesh)
}
