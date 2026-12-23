import { STRIDE, bucket } from '../map'
import { treePart } from './crowns'
import { ashlandTree } from './ashlandTree'
import type { Props } from './props'
import { evansWalk } from './evansWalk'

// West side only. Metres south from Kennedy, then offset to driver's right.
// Centerline © OpenStreetMap contributors, way 8931875 (ODbL 1.0).
const axis = [
  [101.81, 768.63, -856.97], [139.70, 784.56, -822.59], [361.78, 875.62, -620.04],
  [519.19, 941.13, -476.91], [571.53, 963.89, -429.78],
]
function point(t: number, west: number) {
  const i = axis.findIndex(([s]) => s >= t)
  const [a, x, z] = axis[i - 1], [b, u, v] = axis[i]
  const dx = (u - x) / (b - a), dz = (v - z) / (b - a)
  return [x + dx * (t - a) - dz * west, z + dz * (t - a) + dx * west] as const
}

// Station, modeled height, spread and form (evergreen pear, ornamental
// pear, ash). City of Milpitas tree wells + USGS 3DEP, April 2020.
// Retain the vacancy at 222 and the gap beneath the tall yard crowns.
// Move conflicting wells beside the game pads, never move an apron.
const row: [number, number, number, 'E' | 'O' | 'A'][] = [
  [111.7, 7.2, 6.1, 'O'], [120.8, 7.2, 6.5, 'O'], [129.9, 4.6, 3.4, 'A'],
  [136.6, 4.5, 4, 'E'], [145.7, 5.5, 5, 'E'], [157.5, 4.6, 3.2, 'A'],
  [167.1, 4.6, 3.1, 'A'], [176.2, 7.1, 6.3, 'O'], [185.4, 6.3, 5.8, 'O'],
  [194.9, 7.5, 6.6, 'O'], [203.9, 4.7, 3.5, 'A'], [213.3, 6.9, 6.2, 'O'],
  [231.3, 7.2, 6.4, 'O'], [237.7, 6.4, 5.8, 'E'], [249.6, 7.2, 6.1, 'O'],
  [258.6, 7.8, 6.6, 'O'], [296.6, 6, 4.4, 'E'], [312.6, 5.3, 4.9, 'E'],
  [319.8, 7.2, 6.4, 'E'], [331.6, 4.6, 3.1, 'A'], [340.8, 4.6, 3.6, 'A'],
  [358.1, 4.9, 4.3, 'A'], [366, 6.7, 5.9, 'E'], [385.3, 4.6, 3.8, 'A'],
  [391.3, 4.6, 4.1, 'E'], [400.8, 5.3, 5.1, 'E'], [406.2, 3.1, 2.3, 'A'],
  [420, 3.8, 2.7, 'A'], [430.5, 4.2, 3.6, 'A'], [448.4, 4.5, 3.4, 'A'],
  [462.1, 3.6, 2.7, 'A'], [466.9, 3.9, 3, 'A'], [473, 5.9, 5.4, 'E'],
  [483.9, 9.1, 7.8, 'E'], [494.3, 8.4, 7.2, 'E'], [502.2, 9.8, 8, 'E'],
  [510.9, 9, 7.9, 'E'], [518.8, 9.8, 8.1, 'E'], [532.1, 3.9, 2.7, 'A'],
  [541.6, 9.1, 7.8, 'E'],
]

// These three seeded trees, one peak duplicate and one seeded cypress
// would stand in the new screen or in a modeled crown. Keep background
// lidar peaks, the original lamp positions and all random draws.
export function evansDuplicate(x: number, z: number) {
  if (x < 775 || x > 945 || z < -810 || z > -444) return false
  return [[779.01, -807.4], [785.61, -792.8], [791.87, -778.1], [925.4, -489.4], [942.73, -448.95]]
    .some(([u, v]) => Math.abs(x - u) < .03 && Math.abs(z - v) < .03)
}

const trees = row.map(([t, h, width, form]) => {
  const [x, z] = point(t, 8.96 + .17 * Math.sin(t))
  return { t, x, z, h, width, form }
})
// Low return clusters behind the walk. Approximate their extent with
// the existing groundcover, leaving lamp bases and openings clear.
const beds = [
  [154, 9, .83], [183, 4, .63], [192, 4, .79], [201, 5, .77], [211, 3, .66],
  [252, 4, .73], [262, 5, .95], [335, 4, 1.03], [353, 4, 1.09], [371, 3, .86],
]
const owner = bucket(...point(330, 9))

export function evans(key: number, props: Props) {
  const half = STRIDE / 2
  const i = ((((key + half) % STRIDE) + STRIDE) % STRIDE) - half
  const j = (key - i) / STRIDE
  if (j < -5 || j > -3 || i < 3 || i > 5) return
  const { map, batch, decor, block } = props
  if (key === owner) {
    evansWalk(props, point, trees)
    for (const [start, count, height] of beds) {
      for (let i = 0; i < count; i++) {
        const t = start + i * .94
        const [x, z] = point(t, 10.36 + .39 * Math.sin(t * 4))
        const h = height * (.9 + .18 * Math.cos(t * 2))
        batch.shape('shrub0', x, map.height(x, z) - .09, z, h * 1.3, h, h, '#d8d78c', t)
        decor.shadows.push([x, z, h * .93])
      }
    }
  }
  const touch = document.documentElement.classList.contains('touch-ui')
  for (const { t, x, z, h, width, form } of trees) {
    if (bucket(x, z) !== key) continue
    const tint = form === 'E' ? '#c0e3de' : form === 'O' ? '#fff2b9' :
      t === 167.1 ? '#ffae8a' : '#e6eea1'
    const trunk = Math.max(.16, width * .045)
    const part = touch ? treePart(batch, form === 'A' ? 'ash' : 'round', 0, true)
      : ashlandTree(batch, form === 'A')
    batch.shape(part, x, map.height(x, z) - .06, z,
      width, h + .06, width, tint, t)
    block(x, z, trunk, trunk)
    decor.shadows.push([x, z, .58], [x - h * .115, z + .18, width * .43])
  }
}
