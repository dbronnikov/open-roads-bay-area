import type { Batches } from './batch'
import type { Flat } from './ground'
import type { Terrain } from './map'
import { bucket } from './map'
import { backdrop, island, lights, oaks, paperbarks, shrubs, sin, walls, world } from './piedmontPlan'
import { piedmontTree } from './piedmontTrees'
import type { halo } from './signs'

// Owned by the district at the split. All additions use the normal cell
// batches and stream out with the houses. No changes to driving surfaces.
const split = bucket(...world(0, 0))
export function piedmont(batch: Batches, map: Terrain, key: number, decor: Flat, glow: typeof halo) {
  if (key !== split) return
  const height = (s: number, u: number) => map.height(...world(s, u))
  const mobile = document.documentElement.classList.contains('touch-ui')
  const day = location.search.includes('daylight')
  if (!batch.parts.has('piedmontTree'))
    batch.parts.set('piedmontTree', { geo: piedmontTree(mobile), mat: batch.parts.get('oak0')!.mat })

  for (const group of [paperbarks, oaks, backdrop]) {
    group.forEach(([s, u, h, w], i) => {
      const [x, z] = world(s, u)
      const tint =
        group === paperbarks
          ? ['#fff8df', '#edf7ee', '#e6eee1']
          : group === oaks
            ? ['#edc987', '#bcc897', '#afcbb9']
            : ['#bac6b2', '#e6dfa8', '#b9d5c5']
      batch.shape(
        'piedmontTree',
        x,
        map.height(x, z),
        z,
        w,
        h,
        w * (0.89 + 0.09 * Math.cos(i)),
        tint[i % tint.length],
        i * 2.4 + 0.2 * s,
      )
    })
  }

  for (const [s, u, h] of shrubs) {
    const [x, z] = world(s, u)
    batch.shape(
      'shrub0',
      x,
      map.height(x, z) - 0.08,
      z,
      h * 1.06,
      h,
      h * 0.9,
      s % 2 < 1 ? '#dfc77c' : '#bdc695',
      s * 2.4,
    )
  }

  // Rotate around the vertical first, then along the local grade. Both
  // ends meet at a shared height even where the bank changes slope.
  function beam(
    s: number,
    u: number,
    y: number,
    t: number,
    v: number,
    h: number,
    thickness: number,
    depth: number,
    color: string,
  ) {
    const [x, z] = world(s, u),
      [a, b] = world(t, v)
    const o = batch.obj
    const length = Math.hypot(a - x, b - z)
    o.position.set((x + a) / 2, (y + h) / 2, (z + b) / 2)
    o.rotation.set(0, Math.atan2(z - b, a - x), Math.atan2(h - y, length))
    o.scale.set(Math.hypot(length, h - y) + 0.012, thickness, depth)
    batch.put('box', color)
  }
  const yaw = Math.asin(sin)
  function post(s: number, u: number, base: number, top: number, w: number, color: string) {
    const [x, z] = world(s, u)
    batch.shape('box', x, (base + top) / 2, z, w, top - base, w, color, yaw)
  }
  for (const [s, u, t, v, rise] of walls) {
    const west = u < 0
    const n = Math.ceil(Math.hypot(t - s, v - u) / 2.52)
    for (let i = 0; i < n; i++) {
      const ds = (t - s) / n,
        du = (v - u) / n
      const a = s + ds * i,
        b = u + du * i
      const low = height(a, b) + rise,
        high = height(a + ds, b + du) + rise
      const rail = (offset: number, h: number, d: number, color: string) =>
        beam(a, b, low + offset, a + ds, b + du, high + offset, h, d, color)
      // Scored concrete and a cap over a shadow course.
      rail(-rise * 0.5 - 0.18, rise + 0.36, 0.27, west ? '#947e70' : '#b6a091')
      rail(-0.088, 0.055, 0.294, '#61535a')
      rail(-0.019, 0.079, 0.34, '#d5c2a6')
      if (west) {
        rail(0.69, 1.39, 0.115, '#77564a')
        for (let j = 0; j < 12; j++) {
          const f = (j + 0.5) / 12
          const y = low * (1 - f) + high * f
          const [x, z] = world(a + ds * f, b + du * f + 0.063)
          batch.shape(
            'box',
            x,
            y + 0.72,
            z,
            0.038,
            1.31,
            ds / 12 - 0.012,
            ['#a06d51', '#915f4a', '#a7755b', '#956953'][(j + i * 5) % 4],
            yaw - Math.atan2(du, ds),
          )
        }
        rail(1.4, 0.075, 0.194, '#ba896a')
        post(a, b, low, low + 1.46, 0.2, '#795448')
        if (i === n - 1) post(t, v, high, high + 1.46, 0.2, '#795448')
      } else {
        post(a, b, low - rise - 0.18, low + 0.048, 0.32, '#a08775')
        for (let j = 1; j < 4; j++) rail((-rise * j) / 4, 0.014, 0.281, '#8d7468')
      }
    }
  }

  // The land falls away on the west at the buried Berryessa crossing.
  // Follow the upper rim, with stone piers and rail above the low face.
  const rim = [
    [64.25, -17],
    [68, -18.5],
    [71, -18.5],
    [74, -17.7],
    [77, -17.4],
    [80, -17.3],
    [83, -17.8],
    [85, -19.3],
    [87, -21.6],
    [88, -24],
    [88, -27],
    [87, -29.5],
  ]
  for (let i = 1; i < rim.length; i++) {
    const [s, u] = rim[i - 1],
      [t, v] = rim[i]
    const l = height(s, -13.8) + 0.18,
      r = height(t, -13.8) + 0.18
    beam(s, u, l - 1.14, t, v, r - 1.14, 2.28, 0.48, '#716564')
    for (let j = 0; j < 4; j++) {
      const a = s + ((t - s) * j) / 4,
        b = u + ((v - u) * j) / 4
      const y = l + ((r - l) * j) / 4
      for (let k = 0; k < 4; k++) {
        const z = y - 0.18 - 0.32 * k
        if (z + 0.22 < height(a, b)) break
        beam(
          a,
          b,
          z,
          a + (t - s) * 0.239,
          b + (v - u) * 0.239,
          z + (r - l) * 0.239,
          0.294,
          0.53,
          ['#988370', '#84756d', '#a79881', '#8d7664'][(k * 3 + i + j) % 4],
        )
      }
    }
    beam(s, u, l, t, v, r, 0.126, 0.58, '#c7b294')
    for (const h of [0.26, 0.6, 0.94]) beam(s, u, l + h, t, v, r + h, 0.059, 0.065, '#514854')
    post(s, u, l, l + 1.02, 0.31, '#977c66')
    post(s, u, l + 1.02, l + 1.1, 0.4, '#d2b89b')
    if (i === rim.length - 1) post(t, v, r, r + 1.04, 0.31, '#977c66')
  }

  // Low kerbs on the actual alternating planting beds. Keep the flared
  // approach paint-only where the road graph forks under the player.
  for (let i = 1; i < island.length; i++) {
    const [s, u, w] = island[i - 1],
      [t, v, d] = island[i]
    for (const side of [-1, 1]) {
      const n = Math.ceil((t - s) / 2.4)
      for (let j = 0; j < n; j++) {
        const a = s + ((t - s) * j) / n,
          b = a + (t - s) / n
        const q = (v - u + (d - w) * side) / n
        const left = u + side * w + q * j,
          right = left + q
        beam(
          a,
          left,
          height(a, left) + 0.012,
          b,
          right,
          height(b, right) + 0.012,
          0.23,
          0.175,
          j % 3 ? '#b9ab9c' : '#c7baab',
        )
      }
    }
  }
  for (const [s, u, w] of [island[0], island[island.length - 1]])
    beam(s, u - w, height(s, u - w) + 0.012, s, u + w, height(s, u + w) + 0.012, 0.23, 0.175, '#bbaf9d')

  // Galvanized steel, section joints and the short upsweep of an 8 ft arm.
  for (const [s, u] of lights) {
    const [x, z] = world(s, u),
      y = height(s, u),
      h = 8.23
    const add = batch.frame(x, y, z, yaw)
    const side = -Math.sign(u)
    const at = (r: number, d: number) => [x + Math.cos(yaw) * side * r, y + d, z - Math.sin(yaw) * side * r]
    add('cylinder', 0, 0.24, 0, 0.35, 0.82, 0.35, '#777178')
    add('cylinder', 0, 2.11, 0, 0.193, 4.21, 0.193, '#87848a')
    add('cylinder', 0, 6.16, 0, 0.145, 4.1, 0.145, '#a2a0a0')
    add('cylinder', 0, 0.68, 0, 0.24, 0.15, 0.24, '#514e57')
    batch.beam(at(0, h - 0.68), at(0.87, h - 0.12), 0.103, '#8c8a8d')
    batch.beam(at(0.87, h - 0.12), at(2.44, h), 0.087, '#a8a4a0')
    add('box', 2.44 * side, h, 0, 0.71, 0.15, 0.37, '#656372')
    add('box', 2.49 * side, h - 0.104, 0, 0.53, 0.078, 0.314, day ? '#e4e1d1' : '#fff4c4', 0, !day)
    if (!day) {
      const [a, b, c] = at(2.49, h - 0.14)
      glow(batch, a, b, c, 3.2, '#ffcf8a', 0.67)
      decor.lights.push([a, c, 11.4])
    }
  }
}
