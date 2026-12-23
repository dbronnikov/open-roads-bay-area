import * as T from 'three'
import type { Batches } from './batch'
import type { Flat } from './ground'
import type { Terrain } from './map'
import type { Block } from './storefronts'
import { pools, sportsFinish } from './sportsFinish'
import { point, sportsSolar, yaw } from './sportsSolar'

// 1325 E Calaveras. The public entrance is around the north end of the
// pool court. Heights are relative to the 20.16 m pad from county lidar.
// Keep v17's building perimeter.
export function sportsCenter(batch: Batches, map: Terrain, decor: Flat, block: Block) {
  const base = 20.16
  const day = location.search.includes('daylight')
  const add = batch.frame(47.38, base, -270.65, yaw)
  const blue = '#384e72',
    sand = '#d7bb95',
    shadow = '#977764',
    cap = '#ede1cc'
  function box(u: number, v: number, y: number, w: number, d: number, h: number, color: string) {
    add('box', u, y, v, w, h, d, color)
  }
  function paving(u: number, v: number, w: number, d: number, color: string) {
    const [x, z] = point(u, v)
    decor.paving.push({ x, z, w, d, yaw: -yaw, color })
  }
  function wing(a: number, b: number, l: number, r: number, h: number, color: string) {
    const u = (a + b) / 2,
      v = (l + r) / 2,
      w = b - a,
      d = r - l
    box(u, v, (h - 1.3) / 2, w, d, h + 1.3, color)
    box(u, v, h - 0.11, w + 0.13, d + 0.13, 0.22, blue)
    box(u, v, h + 0.018, w - 0.23, d - 0.23, 0.044, '#adaaad')
    box(u, v, 0.12, w + 0.06, d + 0.06, 0.66, shadow)
  }
  // Low pool wings, central gallery and stepped gym shoulder.
  wing(0, 38.9, 0, 18.93, 3.77, sand)
  wing(1.42, 45.43, 60.97, 74.6, 4.02, '#d6b38d')
  wing(32.08, 45.6, 52.1, 61, 3.52, '#bf9e7c')
  wing(38.77, 58.6, 0.05, 52.14, 3.46, '#c9a584')
  wing(45.41, 62.31, 51.02, 76.08, 6.19, sand)
  wing(46, 60.44, -8.34, -1.82, 4.82, '#dfc7a1')
  wing(46.08, 81.83, -1.87, 26.26, 8.08, '#e1c7a2')
  for (const u of [46.36, 63.92, 81.53]) {
    box(u, 12.19, 6.45, 0.48, 28.61, 3.1, shadow)
    box(u, 12.19, 6.69, 0.37, 28.77, 2.5, cap)
  }
  for (const v of [1.1, 12.21, 23.34]) box(45.99, v, 6.41, 0.26, 0.26, 2.96, cap)
  box(45.92, 12.14, 7.74, 0.52, 28.26, 0.28, cap)
  box(45.94, 12.14, 7.46, 0.27, 28.19, 0.24, shadow)
  for (const u of [54.9, 72.9])
    for (const v of [5.6, 18.5]) {
      box(u, v, 8.2, 16.6, 12.05, 0.28, '#6e798b')
      box(u, v, 8.84, 14.65, 10.42, 1.15, '#414f66')
      for (let i = -3; i <= 3; i++) box(u + i * 2.1, v, 9.43, 0.075, 10.46, 0.06, '#a2b0bc')
      box(u, v, 9.46, 14.74, 0.096, 0.08, '#b5bcc0')
      box(u, v, 9.5, 7.6, 3.14, 0.12, '#8e94a2')
    }
  for (const [u, v, w, d] of [
    [16.6, 11.8, 4.6, 4.8],
    [22.1, 4.5, 4.8, 5.8],
    [33.7, 10.35, 5.2, 6],
    [26, 68, 11.6, 6.4],
  ]) {
    box(u, v, 4.48, w, d, 1.42, '#858390')
    box(u, v, 5.22, w + 0.18, d + 0.18, 0.14, '#bfbdba')
    for (const a of [-1, 1]) add('cylinder', u + a * w * 0.22, 5.32, v, 1.49, 0.12, 1.49, '#51596a')
  }
  // Three outdoor basins. The deck hides the small DEM undulations inside
  // this enclosed court. Its outer face forms the retaining wall by the lot.
  box(9.66, 39.6, -0.72, 59.47, 42.9, 2.34, '#cbbca6')
  box(-9.95, 10.76, -0.76, 20.14, 15.1, 2.42, '#cbbca6')
  box(-7.67, 0.8, -0.77, 15.32, 4.9, 2.42, '#cbbca6')
  box(-9.22, 64.32, -0.81, 21.7, 6.68, 2.52, '#c6b29c')
  for (const [u, v, w, d, lanes] of pools) {
    box(u, v, 0.472, w + 0.6, d + 0.6, 0.035, '#f1eae0')

    const long = d > w
    if (lanes)
      for (const end of [-1, 1]) {
        const edge = end * (Math.max(w, d) / 2 - 5),
          half = Math.min(w, d) / 2 + 0.5
        for (const side of [-1, 1])
          add(
            'cylinder',
            u + (long ? side * half : edge),
            1.62,
            v + (long ? edge : side * half),
            0.077,
            2.42,
            0.077,
            cap,
          )
        for (const side of [-1, 1]) {
          const from = point(u + (long ? 0 : edge), v + (long ? edge : 0))
          const to = point(u + (long ? side * half : edge), v + (long ? edge : side * half))
          batch.beam([from[0], base + 2.54, from[1]], [to[0], base + 2.79, to[1]], 0.031, cap, 'box')
        }
      }
    for (let i = 0; i < lanes; i++) {
      const row = (i + 0.5) / lanes - 0.5
      box(
        u + (long ? w * row : 0),
        v + (long ? 0 : d * row),
        0.545,
        long ? 0.19 : w - 2,
        long ? d - 2 : 0.19,
        0.018,
        '#126a84',
      )
      if (i) {
        const edge = i / lanes - 0.5
        box(
          u + (long ? w * edge : 0),
          v + (long ? 0 : d * edge),
          0.591,
          long ? 0.075 : w,
          long ? d : 0.075,
          0.09,
          i % 2 ? blue : cap,
        )
      }
    }
  }
  // Pool-side bays with dark mullions under a continuous blue cap.
  for (const [v, out] of [
    [18.93, 1],
    [60.97, -1],
  ]) {
    for (let i = 0; i < 7; i++) {
      const u = 4 + i * 4.23
      box(u, v + out * 0.09, 1.65, 3.95, 0.17, 2.34, '#273542')
      for (let j = -1; j <= 1; j++) box(u + j * 1.3, v + out * 0.19, 1.66, 1.21, 0.085, 2.14, '#426179')
      box(u - 2.1, v + out * 0.37, 1.71, 0.31, 0.76, 2.66, sand)
    }
    box(16.62, v + out * 0.48, 2.98, 30.17, 1.1, 0.36, blue)
  }
  // Truncated stucco drums over the entrance and gallery.
  const profile = [
    [2.55, -1.385],
    [1.58, 1.385],
    [1.65, 1.385],
    [1.65, 1.49],
    [1.53, 1.49],
    [1.53, 1.56],
    [0, 1.56],
  ]
  const drum = new T.LatheGeometry(
    profile.map(([r, h]) => new T.Vector2(r, h)),
    24,
  )
  const finish = new T.MeshLambertMaterial({ color: '#caa886' })
  const towers = new T.InstancedMesh(drum, finish, 3)
  towers.position.set(47.38, base, -270.65)
  towers.rotation.y = yaw
  for (const [i, v] of [-2.48, 23.89, 39].entries()) {
    towers.setMatrixAt(i, new T.Matrix4().makeTranslation(43.25, 4.65, v))
  }
  towers.computeBoundingSphere()
  towers.userData.release = () => {
    drum.dispose()
    finish.dispose()
  }
  batch.attach(towers)
  // A rising concrete apron, steel handrail and portico. The City's
  // entrance photo shows one small line of serif letters on the fascia.
  paving(33, -7, 26.4, 6.1, '#ae9e92')
  paving(13, -4.1, 39, 8.5, '#a49a94')
  box(43, -2.65, 1.41, 5.97, 5.64, 3.01, '#39404b')
  box(42.82, -3.78, 3.005, 6.48, 7.49, 0.45, blue)
  box(42.82, -3.79, 2.768, 6.46, 7.44, 0.072, '#a18a76')
  box(42.82, -3.78, 3.249, 6.5, 7.51, 0.046, '#66768a')
  box(42.96, -6.81, 0.018, 6.7, 3.59, 0.108, '#dbc9b3')
  for (const v of [-7.05, -4.8, -2.55, -0.3]) {
    box(39.86, v, 1.36, 0.43, 0.44, 2.81, sand)
    box(39.86, v, 2.67, 0.51, 0.5, 0.15, cap)
  }
  for (let i = 0; i < 6; i++) {
    const u = 40.67 + i * 0.949
    box(u - 0.475, -5.612, 1.42, 0.078, 0.099, 2.67, '#242733')
    if (i === 5) box(u + 0.475, -5.612, 1.42, 0.078, 0.099, 2.67, '#242733')
    box(u, -5.61, 1.05, 0.93, 0.081, 0.073, '#2f3239')
    box(u, -5.61, 0.189, 0.93, 0.081, 0.23, '#2f3239')
    if (i > 0 && i < 5) box(u + (i % 2 ? 0.34 : -0.34), -5.697, 1.26, 0.038, 0.045, 0.59, '#bdac93')
  }
  // The pale leader jogs under the header. Planters flank the front doors.
  add('cylinder', 46.44, 1.32, -8.39, 0.122, 2.89, 0.122, '#ccbb9d')
  box(46.29, -8.39, 2.75, 0.41, 0.12, 0.12, '#ccbb9d')
  for (const u of [40.19, 45.86]) {
    add('cylinder', u, 0.319, -7.87, 0.594, 0.5, 0.594, '#998778')
    add('cylinder', u, 0.543, -7.87, 0.68, 0.124, 0.68, '#cbb9a7')
    const [x, z] = point(u, -7.87)
    batch.shape('shrub0', x, base + 0.452, z, 0.9, 0.61, 0.9, '#bfcaaa')
  }
  for (let i = 0; i < 7; i++) box(40.25 + i * 0.9, -6.81, 0.078, 0.019, 3.59, 0.016, '#a19182')
  for (const u of [41.48, 44.84]) {
    add('cylinder', u, 2.703, -6.45, 0.33, 0.08, 0.33, day ? '#f5eee0' : '#ffe6b4', 0, true)
    add('cylinder', u, 0.29, -8.45, 0.065, 0.94, 0.065, '#d0c7b9')
    add('cylinder', u, 0.37, -10.67, 0.065, 0.94, 0.065, '#d0c7b9')
    box(u, -9.53, 0.774, 0.064, 2.34, 0.065, '#d0c7b9')
  }
  box(42.96, -6.42, 0.095, 5.64, 1.73, 0.027, '#9b8c82')
  for (let i = 0; i < 7; i++) box(40.38 + i * 0.89, -6.42, 0.111, 0.015, 1.73, 0.012, '#81756d')
  if (!day) decor.lights.push([...point(43, -8.3), 7])
  sportsFinish(batch, base, day)
  // Low hedge bed and walk on the lot side of the north wing.
  for (let i = 0; i < 12; i++) {
    const u = 1.42 + i * 3.08
    box(u, -0.136, 1.76, 0.19, 0.31, 3.76, '#dfc09e')
    box(u + 1.45, -0.17, 0.31, 2.81, 0.41, 0.56, '#a7856c')
    const [x, z] = point(u, -1.42)
    batch.shape(
      'shrub' + (i % 2),
      x,
      map.height(x, z) - 0.1,
      z,
      2.72,
      1.2 + 0.15 * Math.sin(i),
      1.58,
      '#b2b3a1',
      i,
    )
  }
  function screen(a: number, b: number, x: number, z: number) {
    const len = Math.hypot(x - a, z - b),
      angle = Math.atan2(b - z, x - a)
    const [cx, cz] = point((a + x) / 2, (b + z) / 2)
    const frame = batch.frame(cx, base, cz, yaw + angle)
    frame('box', 0, -0.64, 0, len, 2.23, 0.42, shadow)
    frame('box', 0, 0.46, 0, len, 0.19, 0.55, cap)
    frame('box', 0, 1.51, 0, len, 1.99, 0.08, '#243934')
    frame('box', 0, 2.53, 0, len, 0.12, 0.14, '#414459')
    const n = Math.ceil(len / 2.17)
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n
      frame('box', len * (t - 0.5), 1.55, 0, 0.1, 2.06, 0.18, '#606776')
      const [px, pz] = point(
        a + (x - a) * t - 0.37 * Math.sin(angle),
        b + (z - b) * t - 0.37 * Math.cos(angle),
      )
      frame('box', len * (t - 0.5), -0.54, 0, 0.05, 1.87, 0.44, '#84685c')
      batch.shape(
        'cypress' + (i % 2),
        px,
        base - 0.32,
        pz,
        9.2,
        5.14 + 0.42 * Math.sin(1.7 * i),
        8.16,
        '#a5b1b5',
        i * 2,
      )
    }
    block(cx, cz, len, 0.53, yaw + angle)
  }
  // Public walk and retaining face along the drive. No unverified curb paint.
  paving(-21.76, 33.1, 3.55, 61.4, '#aa9f97')
  for (let v = 3.2; v < 63; v += 2.5) {
    const y = map.height(...point(-23.43, v))
    box(-23.43, v, y - base - 0.2, 0.24, 2.49, 0.62, '#c4b9a9')
  }
  screen(-19.95, 3, -19.95, 63.7)
  screen(-19.95, 63.7, -14.1, 68.5)
  screen(-14.1, 68.5, 1.5, 68.5)
  screen(-19.95, 3, -12.8, -2.5)
  screen(-12.8, -2.5, -2, -2.5)
  screen(-2, -2.5, 0.24, 1.63)
  sportsSolar(batch, map, decor, block, !day)
}
