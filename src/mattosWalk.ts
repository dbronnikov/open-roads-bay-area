import { Color } from 'three'
import type { Batches } from './batch'
import type { Terrain } from './map'
import type { Vertex } from './roof'
import type { Panels } from './mattos'

// Northbound edge near DeLong. City pavement 37018/37019 and London
// plane records 25692–25705. Fit the two runs to the narrower available
// ground in v21. Columns are Z, gutter X and back of walk X (metres).
const north = [
  [3194, -1323.34, -1321.99], [3200, -1321.74, -1320.47],
  [3206, -1319.78, -1318.47], [3214, -1317.08, -1315.98],
  [3220, -1315.15, -1314.01], [3232, -1311.53, -1310.26],
  [3244, -1307.90, -1306.38], [3252, -1305.39, -1303.87],
  [3260, -1302.48, -1301.03], [3270, -1298.74, -1297.20],
  [3282, -1294.02, -1292.55],
]
const south = [
  [3317, -1274.92, -1270.64], [3324, -1271.30, -1266.88],
  [3334, -1265.99, -1261.18], [3338, -1263.67, -1258.71],
  [3342, -1262.98, -1256.25], [3348, -1259.19, -1252.40],
  [3356, -1253.24, -1246.09], [3363, -1247.88, -1240.67],
  [3369, -1242.88, -1235.93],
]

export function mattosWalk(batch: Batches, map: Terrain, shell: Panels) {
  for (const line of [north, south]) {
    const wide = line === south
    const start = line[0][0], end = line[line.length - 1][0]
    const fade = (z: number) => Math.min(1, (z - start) / 3, (end - z) / 3)
    const section = (z: number) => {
      const k = Math.max(1, line.findIndex(row => row[0] >= z))
      const a = line[k - 1], b = line[k]
      const mix = (i: number) => a[i] + (b[i] - a[i]) * (z - a[0]) / (b[0] - a[0])
      return [mix(1), mix(2)]
    }
    const point = (z: number, x: number, h: number): Vertex => [x, map.height(x, z) + h * fade(z), z]
    for (let z = start; z < end; z++) {
      const [g, back] = section(z), [next, far] = section(z + 1)
      const band = (x: number, u: number, a: number, b: number, h: number, y: number, color: string, shade = 1) => {
        const c = new Color(color)
        shell.quad(point(z, x, h), point(z + 1, a, h), point(z + 1, b, y), point(z, u, y), c.clone().multiplyScalar(shade), c)
      }
      const curb = (x: number, u: number, h: number, y: number, tint: string, shade = 1) =>
        band(g + x, g + u, next + x, next + u, h, y, tint, shade)
      // Light concrete only. The operator confirms white-curb loading
      // but the paint endpoints and striping are not surveyed.
      curb(0, .11, .022, .036, '#716e71', .65)
      curb(.11, .14, .036, .179, '#ddd7c9', .52)
      curb(.14, .32, .179, .171, '#e5dece')
      curb(.32, .36, .171, .152, '#736d69')
      const paving = Math.floor(z / 2) % 3 ? '#b9afa1' : '#c3b8ae'
      if (wide) {
        curb(.36, 2.04, .152, .133, '#776650', .72)
        curb(2.04, 2.16, .133, .164, '#b2aaa0')
      }
      const setback = wide ? 2.16 : .36
      band(g + setback, back - .09, next + setback, far - .09, .164, .173, paving, .91)
      band(back - .09, back, far - .09, far, .173, -.08, '#8a847d')
      if (z % 2 === 0) shell.quad(point(z, g + setback, .18), point(z + .044, g + setback + .02, .18),
        point(z + .044, back - .07, .188), point(z, back - .09, .188), new Color('#746e68'))
    }
    const wells = wide ? [3324.2, 3332.2, 3340.1, 3355, 3362.4]
      : [3202, 3210.4, 3219.5, 3228.8, 3236.9, 3245.8, 3254.8, 3263, 3271.5]
    for (const [i, z] of wells.entries()) {
      const [a, b] = section(z)
      const x = wide ? a + 1.23 : (a + b) / 2 + .11
      const h = 9.7 + .53 * Math.sin(7.6 * i + .6)
      const y = map.height(x, z)
      const yaw = Math.atan((section(z + 1)[0] - section(z - 1)[0]) / 2)
      if (!wide) batch.shape('box', x, y + .177, z, .62, .043, 1.22, '#514b46', yaw)
      // Reuse the two faceted broadleaf meshes with narrower crowns.
      batch.shape('oak' + (i % 2), x, y + .09, z, h * .60, h, h * .60, i % 3 ? '#e1e69f' : '#c7dcac', yaw)
    }
    if (wide) for (let z = start + 3; z < end - 3; z += 1.03) {
      if (wells.some(t => Math.abs(t - z) < .93) || Math.sin(z * .68) < -.73) continue
      const x = section(z)[0] + 1.16 + .16 * Math.cos(2.7 * z)
      batch.shape('shrub0', x, map.height(x, z) + .11, z, .93, .39 + .14 * Math.sin(z), 1.1, '#c7d481')
    }
  }
}
