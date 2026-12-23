import type { Batches } from './batch'
import type { Lot, Terrain } from './map'
import type { Flat } from './ground'
import type { Block } from './storefronts'
import { mallEntries } from './mallEntries'
import { greatMallPortal } from './greatMallPortal'
import { greatMallMonument } from './greatMallMonument'

const [x, z, yaw] = mallEntries[3]
const c = Math.cos(yaw),
  s = Math.sin(yaw)
const at = (u: number, v: number): [number, number] => [x + u * c + v * s, z - u * s + v * c]

// Render-only recess at vertex 20 of way 158925764. Leave the surveyed
// ring used for the atlas, boundary wall and collision queries intact.
export function greatMallShell(lot: Lot): Lot {
  const ring = lot.ring.slice()
  const vertex = ring.findIndex(([a, b]) => x === a && z === b)
  if (vertex < 0) return lot
  ring.splice(vertex, 2, at(69, 0), at(69, -10), at(-63.99, -10))
  return { ...lot, ring }
}

export function greatMallEntry(batch: Batches, map: Terrain, decor: Flat, block: Block) {
  const y = map.height(x, z),
    add = batch.frame(x, y, z, yaw)
  const day = typeof location === 'undefined' || location.search.includes('daylight')
  const box = (
    u: number,
    h: number,
    v: number,
    width: number,
    rise: number,
    d: number,
    color: string,
    lit = false,
  ) => add('box', u, h, v, width, rise, d, color, 0, lit)
  const point = (u: number, h: number, v: number) => {
    const [a, b] = at(u, v)
    return [a, y + h, b]
  }
  const cream = '#e4deda',
    zinc = '#9d9fa9',
    charcoal = '#363746',
    amber = '#efac0e'

  // Retain the exact three v15 collision rectangles and their ordering.
  block(...at(0, 0.93), 29.2, 1.86, yaw)
  for (const k of [-1, 1]) block(...at(k * 15.25, 0.83), 1.68 + 0.15, 1.68 + 0.15, yaw)

  // Sidewalk apron and the hardstand inside the dogleg. These only
  // underpaint the existing surface. Road and stall paint goes on last.
  function paving(u: number, v: number, w: number, d: number, color: string) {
    const [a, b] = at(u, v)
    decor.paving.push({ x: a, z: b, yaw: -yaw, w, d, color })
  }
  paving(2.51, 3.6, 132.91, 11.74, '#a29a93')
  paving(-91, -11.64, 54.08, 31.94, '#787481')
  paving(-0.26, 4.81, 18.28, 6.77, '#b5a9a0')
  for (let i = -4; i <= 4; i++) paving(1.98 * i, 5.26, 0.106, 7.15, '#8e8680')
  for (let i = 0; i <= 2; i++) paving(-0.26, 3.52 + 1.56 * i, 18.26, 0.122, '#8e8680')
  paving(-0.26, 8.56, 18.15, 0.42, '#d9aa47')
  for (const u of [-36, 36]) paving(u, 8.55, 53.02, 0.36, '#a2443c')

  // The thin metal fins stand forward of the old plant's roofline. The
  // north section also has the second, taller screen behind the yellow one.
  function siding(left: number, right: number, top: number, gold = false) {
    const u = (left + right) / 2,
      w = right - left
    box(u, (top + 5.32) / 2, -4.72, w, top - 5.32, 10.64, gold ? amber : '#a8a8ae')
    for (let j = 0; j < 13; j++) {
      const h = 5.45 + j * 0.297
      box(u, h, 0.662, w, 0.196, 0.144, gold ? '#f9c728' : '#d2d3d6')
      box(u, h - 0.11, 0.644, w, 0.041, 0.1, gold ? '#bb7315' : '#666978')
    }
    box(u, top, 0.67, w, 0.097, 0.24, cream)
  }
  siding(-63.99, -8.38, 9.31)
  siding(7.95, 52, 9.23, true)
  siding(52, 69, 9.23)
  box(30, 10.06, -1.88, 44, 1.98, 0.42, zinc)
  for (let j = 0; j < 6; j++) box(30, 9.46 + j * 0.29, -1.645, 44, 0.166, 0.117, '#c4c3c4')
  box(30, 11.08, -1.89, 44.16, 0.124, 0.61, cream)
  box(2.51, 9.91, -10.035, 133, 0.99, 0.19, '#898996')
  box(2.51, 10.59, -10.035, 133, 0.213, 0.22, '#c1bfc3')

  // The two jambs face into the sheltered walk. Slender diamonds
  // continue around the return to the sliding doors at the back of the bay.
  function wall(left: number, right: number, v: number, gold = false) {
    const u = (left + right) * 0.5,
      w = right - left
    const inShade = v < -3
    box(u, 1, v - 0.31, w, 3.12, 0.6, inShade ? (day ? '#746e73' : '#a67053') : '#9a979b', inShade)
    box(
      u,
      3.93,
      v - 0.31,
      w,
      2.98,
      0.6,
      gold ? amber : inShade ? (day ? '#aaa4a5' : '#cc9363') : '#d5d2d0',
      inShade,
    )
    box(u, 2.51, v, w, 0.093, 0.092, '#b5b1ac')
    const n = Math.round(w / 3.24),
      pitch = w / n
    for (let i = 0; i < n; i++)
      for (const side of [-1, 1]) {
        const a = left + i * pitch
        batch.beam(
          point(a, 3.94 + side * 1.31, v + 0.048),
          point(a + pitch, 3.94 - side * 1.31, v + 0.048),
          0.033,
          gold ? '#c98f14' : inShade ? '#776963' : '#92929b',
          'box',
        )
      }
  }
  wall(-63.99, -14.6, -1.12)
  wall(14.6, 52, -0.22, true)
  wall(52, 69, -0.22)
  wall(-14.6, -2.95, -6.39)
  wall(2.43, 14.6, -6.39, true)
  box(-39.3, 2.23, -5.76, 49.37, 6, 8.47, '#a29fa3')
  box(41.8, 2.23, -5.33, 54.4, 6, 9.44, '#bcb9b9')
  for (const k of [-1, 1]) {
    box(14.76 * k, 2.33, -3.46, 0.34, 6, 6.96, k < 0 ? '#bcb7b3' : amber)
    box(15.29 * k, 2.41, 0.62, 1.52, 5.9, 1.91, k < 0 ? '#adaaae' : amber)
    box(15.29 * k, 0.4, 0.71, 1.66, 1.28, 1.98, '#85838b')
  }
  // The hedge is tucked under the overhang to stay behind the existing
  // collision line. Its broken top hides the base of the long blank wall.
  box(-35, 0.43, -0.55, 36, 1.18, 0.96, '#3c4933')
  for (let i = 0; i < 16; i++) {
    const [a, b] = at(-51.92 + i * 2.24, -0.62)
    batch.shape('shrub' + (i % 2), a, y + 0.27, b, 3.41, 1.22 + (i % 3) * 0.089, 1.12, '#758647', yaw)
  }

  // The door recess extends 6.4 m into the footprint. The
  // soffit sits beneath the measured portal header, 5.4 to 12.24 m.
  const floor = 0.235
  box(0, 7.33, -4.91, 16.55, 3.89, 10.44, '#9e9da4')
  // Silver coping and a recessed shadow joint under the cladding.
  for (const [a, b] of [
    [-63.99, -14.6],
    [14.6, 52],
    [52, 69],
  ]) {
    const u = (a + b) / 2,
      w = b - a
    box(u, 5.32, 0.09, w, 0.115, 1.22, charcoal)
    box(u, 1.26, a < 0 ? -1.1 : -0.197, w, 0.068, 0.094, '#86838a')
    const n = Math.round(w / 6.27)
    for (let i = 1; i < n; i++)
      box(a + (w * i) / n, 1.26, a < 0 ? -1.105 : -0.206, 0.048, 2.56, 0.047, '#79757d')
  }
  box(0, 5.32, -3.08, 29.25, 0.287, 7.44, day ? '#928b8d' : '#cf8c5e', true)
  box(0, 2.06, -8.5, 29.3, 6.8, 3.18, charcoal)
  box(0, -0.15, -2.47, 29.2, 2 * (floor + 0.15), 8.62, day ? '#b7aaa1' : '#be895d', true)
  // The existing terrain rises a little at the rear left corner.
  box(-12.68, 0.249, -4.825, 3.78, 0.173, 3.11, '#847675')
  for (let i = -7; i <= 7; i++) box(1.88 * i, floor + 0.006, -2.47, 0.019, 0.006, 8.61, '#867a72')
  for (let i = 0; i < 5; i++) box(0, floor + 0.006, 0.44 - i * 1.52, 29.2, 0.006, 0.022, '#938880')
  box(0, 0.083, 1.83, 29.2, 0.297, 0.053, '#ac403c')
  box(-0.26, 0.149, 1.847, 13.43, 0.167, 0.026, '#edbf45')
  box(-0.26, floor + 0.009, 1.626, 13.4, 0.009, 0.377, '#e9b13e')
  box(-0.26, 2.56, -6.8, 5.47, 5.26, 0.42, charcoal)
  const [gx, gz] = at(10.36, -6.315)
  batch.shape('display7', gx, y + 1.375, gz, 5.8, 2.245, 1, day ? '#695865' : '#edc49b', yaw)
  for (let j = -2; j <= 2; j++) {
    box(-0.26 + j * 1.329, 2.67, -6.284, 0.081, 4.85, 0.115, cream)
    box(10.36 + j * 1.42, 1.375, -6.288, 0.105, 2.24, 0.126, charcoal)
  }
  for (const h of [0.31, 2.54, 5.049]) box(-0.26, h, -6.278, 5.38, 0.123, 0.092, cream)
  for (const k of [-1, 1]) {
    const u = -0.26 + 6.98 * k
    box(u, 2.72, 0.212, 1.61, 5.38, 1.26, day ? '#e0dfdc' : '#8c8991')
    box(u, 0.346, 0.21, 1.76, 0.295, 1.4, zinc)
    box(u - 0.825 * k, 2.91, 0.21, 0.04, 4.81, 1.27, day ? '#a39a90' : '#ffd495', true)
    for (let i = 0; i < 4; i++) {
      box(-0.26 + 3.82 * k, 5.161, -0.37 - i * 1.594, 2.3, 0.049, 0.112, '#fff5d5', true)
      box(-0.26 + 8.9 * k, 5.16, -0.37 - i * 1.594, 0.2, 0.045, 0.19, '#fff5d5', true)
    }
    decor.lights.push([...at(u * 0.53, 1.48), 6.17])
  }
  for (let i = 0; i < 3; i++) box(-0.26, 5.155, -1.9 - i * 1.59, 2.66, 0.05, 0.129, '#fff4d0', true)
  for (let i = -2; i <= 2; i++) {
    const u = -0.66 + 2.35 * i
    add('cylinder', u, 0.744, 1.524, 0.17, 1.038, 0.17, '#34343e')
    add('cylinder', u, 0.344, 1.524, 0.21, 0.247, 0.21, '#262631')
    add('cylinder', u, 1.245, 1.524, 0.174, 0.049, 0.174, '#635b55')
  }
  // Red strollers are nested in the shade to the left in the city's
  // photo. Keep these and both bins well behind the v15 path edge.
  for (let i = 0; i < 8; i++) {
    const u = -10.81 + i * 1.04
    box(u, 0.578, -5.47, 0.758, 0.27, 0.735, '#8d2533')
    box(u, 0.913, -5.695, 0.704, 0.547, 0.15, '#ad2d39')
    box(u, 1.263, -5.777, 0.753, 0.073, 0.108, '#c04446')
    box(u, 0.612, -5.084, 0.547, 0.176, 0.085, '#d34944')
    for (const k of [-1, 1]) {
      box(u + k * 0.29, 0.375, -5.296, 0.105, 0.248, 0.247, charcoal)
      box(u + k * 0.319, 1.018, -5.768, 0.056, 0.551, 0.055, charcoal)
    }
  }
  for (const u of [-5.32, 3.69]) {
    add('cylinder', u, 0.671, 0.093, 0.499, 0.895, 0.499, '#685f5c')
    add('cylinder', u, 1.097, 0.093, 0.53, 0.091, 0.53, '#c0b6a2')
    add('cylinder', u, 1.148, 0.093, 0.338, 0.02, 0.338, charcoal)
  }
  // Photo and laser returns agree on an ornamental tree on this flank.
  // Move its base inward onto the old abutment instead of using lane space.
  const [tx, tz] = at(14.08, 1.1)
  batch.shape('oak1', tx, y + floor, tz, 4.65, 6.24, 3.93, '#997f84', yaw)
  decor.shadows.push([tx, tz, 2.93])
  greatMallPortal(batch, y, day)
  greatMallMonument(batch, y + floor, day)

  // Just the public-facing returns and the raised block in the service
  // court. No speculative dock numbers, openings, trucks or tenant signs.
  box(-100.85, 11.18, -33.95, 23.49, 3.37, 13, '#bcb7b2')
  box(-100.85, 12.87, -33.95, 23.68, 0.15, 13.21, zinc)
  box(-100.85, 10.31, -27.27, 23.53, 0.32, 0.46, '#79767d')
  for (const [a, b] of [
    [-117.98, -89.1],
    [-89.1, -64],
  ]) {
    const u = (a + b) / 2,
      w = b - a
    box(u, 4.29, -27.59, w, 10.31, 0.25, '#aaa7a8')
    box(u, 0.68, -27.52, w, 1.81, 0.25, '#787374')
    box(u, 9.28, -27.44, w, 0.155, 0.3, '#c5c3c2')
    const count = Math.ceil(w / 5.5)
    for (let i = 1; i < count; i++) box(a + (i * w) / count, 5.42, -27.441, 0.058, 7.71, 0.063, '#73747c')
  }
  for (const u of [-118.025, -63.962]) {
    box(u, 4.26, -13.765, 0.21, 10.09, 27.49, '#a29d9e')
    box(u, 9.28, -13.765, 0.3, 0.154, 27.5, cream)
    box(u, 0.66, -13.765, 0.256, 1.84, 27.46, '#797474')
    for (let i = 1; i <= 4; i++) box(u, 5.42, -5.5 * i, 0.25, 7.67, 0.064, '#75737b')
  }
}
