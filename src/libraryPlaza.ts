import type { Flat } from './ground'
import { halo } from './signs'
import { libraryBase, libraryXZ, libraryYaw } from './librarySite'
import type { LibraryModel, V } from './libraryModel'

const lamp = '#343047',
  steel = '#a9aab1',
  sand = '#c4b7a8'
export function libraryPlaza(m: LibraryModel, decor: Flat) {
  const { stone, height, box, add, batch, day, stop, rod } = m
  // Sample each joint at the actual terrain elevation. The paving pitches
  // down about half a metre toward Main. Keep it behind the painted curb.
  const y = (x: number, z: number) => height(x, z) + 0.055
  function pad(x: number, z: number, w: number, d: number, col: string, offset = 0) {
    // Continue the same material onto the ground tile at long draw distances.
    const [a, b] = libraryXZ(x, z)
    decor.paving.push({ x: a, z: b, w, d, yaw: -libraryYaw, color: col })
    const point = (a: number, b: number): V => [a, y(a, b) + offset, b]
    const nx = Math.ceil(w / 1.36),
      nz = Math.ceil(d / 1.36)
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        const l = x - w / 2 + (w * i) / nx,
          r = l + w / nx,
          a = z - d / 2 + (d * j) / nz,
          b = a + d / nz
        m.paving.quad(point(l, a), point(l, b), point(r, b), point(r, a), col)
      }
  }
  pad(9, 8.47, 124, 4.94, '#b3a8a1')
  pad(-35.5, -2.5, 35, 17, '#b8ada6')
  pad(-0.1, 2.6, 9.4, 6.8, '#c8bbac')
  for (const x of [-11.4, 11.2]) {
    pad(x, 1.22, 13.2, 9.56, '#68805b')
    pad(x, 0.09, 13.18, 2.98, '#6c7854', 0.029)
  }
  pad(27.2, -3.33, 18.6, 18.66, '#cabcae')
  pad(53.75, -3.33, 34.5, 18.66, '#bcae9e')
  pad(70.13, -16.67, 1.26, 17.42, '#c1b7ac')
  function glow(x: number, h: number, z: number, size: number) {
    if (day) return
    const [a, b] = libraryXZ(x, z)
    halo(batch, a, h + libraryBase, b, size, '#ffcc84', 0.62)
    decor.lights.push([a, b, size * 2.4])
  }
  function grass(x: number, z: number, h: number, base = y(x, z)) {
    for (let i = 0; i < 10; i++) {
      const a = i * 2.4 + x,
        dx = Math.sin(a) * h,
        dz = Math.cos(a) * h
      const c = i % 3 ? '#618444' : '#c18a49'
      stone.tri(
        [x - 0.115 * dz, base, z + 0.115 * dx],
        [x + 0.115 * dz, base, z - 0.115 * dx],
        [x + 0.75 * dx, base + h * (0.75 + 0.25 * Math.sin(i * 5)), z + 0.75 * dz],
        c,
      )
    }
  }
  // Small planted lawns, bicycle stands, ramp edges and frosted bollards.
  for (const s of [-1, 1]) {
    for (let i = 0; i < 24; i++)
      grass(s * (11.16 + i * 0.275), -0.571 + 0.126 * Math.sin(i * 14), 0.42 + 0.15 * Math.sin(i * 4.36))
    for (let i = 0; i < 13; i++)
      grass(s * (5.26 + i * 0.31), s < 0 ? -0.86 : 1.026, 0.348 + 0.16 * Math.sin(i * 1.713))
    for (const x of [5.58 * s, 13.44 * s]) {
      const z = 5.41,
        base = y(x, z)
      box(x, base + 0.431, z, 0.23, 0.932, 0.234, steel)
      box(x, base + 0.69, z + 0.01, 0.236, 0.146, 0.245, day ? '#cfccc5' : '#ffe8bb', 0, !day)
      glow(x, base + 0.705, z, 0.985)
      stop(x, z, 0.231, 0.233)
    }
  }
  for (let i = 0; i < 4; i++) {
    const x = 18.45 + i * 0.849,
      z = 4.61,
      base = y(x, z)
    for (const s of [-1, 1]) {
      add('cylinder', x, base + 0.331, z + s * 0.402, 0.067, 0.724, 0.067, lamp)
      rod([x, base + 0.673, z + s * 0.402], [x, base + 0.813, z + s * 0.26], 0.058, lamp)
    }
    rod([x, base + 0.813, z - 0.26], [x, base + 0.813, z + 0.26], 0.058, lamp)
    stop(x, z, 0.084, 0.86)
  }
  function tree(x: number, z: number, h: number, r: number) {
    const [u, v] = libraryXZ(x, z)
    const base = y(x, z)
    box(x, base + 0.006, z, 1.49, 0.064, 1.49, '#62554f')
    batch.shape('oak' + (Math.round(x * 11) & 1), u, libraryBase + base - 0.084, v, r, h, r, '#ede9cc', x)
    stop(x, z, 0.28, 0.28)
    for (let i = 0; i < 8; i++)
      grass(x + 0.52 * Math.sin(i * 0.785), z + 0.52 * Math.cos(i * 0.785), 0.26, base + 0.011)
    for (const s of [-1, 1]) {
      add('cylinder', x + 0.182 * s, base + 0.868, z, 0.039, 1.784, 0.039, lamp)
      box(x, base + 1.7, z, 0.408, 0.041, 0.122, lamp)
    }
    decor.shadows.push([u, v, r * 0.56])
  }
  // Crown clusters from the 2020 returns, thinned at the door sight lines.
  for (const [x, z, h, r] of [
    [-45.2, 0.64, 6.7, 5.97],
    [-34.1, 0.92, 7.9, 6.52],
    [-30.26, 1.06, 5.75, 4.04],
    [-44.6, 8.8, 4.36, 3.55],
    [-40.2, 8.31, 4.1, 3.26],
    [-10.23, 8.43, 4.07, 2.65],
    [10.3, 8.46, 3.89, 2.36],
    [14.64, 9.82, 4.83, 4.267],
    [22.51, -5.14, 5.77, 4.89],
    [22.54, 1.03, 4.41, 3.382],
    [27.77, 9.66, 4.76, 3.41],
    [37.15, -2.49, 5.73, 3.41],
    [43.25, -2.08, 5.49, 4.45],
    [56.9, 8.49, 4.05, 3.21],
    [63.31, 2.2, 4.54, 4.274],
    [67.0, 8.68, 4.52, 3.58],
  ])
    tree(x, z, h, r)

  // Dressed concrete seat walls, the rose beds and three poles in the
  // plaza. The cloth is folded in 3D, including the canton on the US flag.
  for (const [x, z, w] of [
    [39.8, 0.15, 10.21],
    [49.36, 1.64, 8.89],
    [58.44, 3.759, 9.04],
  ]) {
    const base = y(x, z)
    box(x, base + 0.048, z, w, 0.594, 1.181, '#a89b8c')
    box(x, base + 0.366, z, w + 0.052, 0.104, 1.225, sand)
    box(x, base + 0.414, z, w - 0.546, 0.056, 0.71, '#6d583f')
    for (let i = 0; i < w * 3; i++) {
      const t = x - w * 0.5 + 0.32 + i * 0.31
      grass(t, z, 0.346 + 0.125 * Math.cos(i * 3.416), base + 0.443)
      if (i % 2 === 0)
        add('cylinder', t, base + 0.711 + 0.064 * Math.sin(i), z, 0.171, 0.094, 0.163, '#d64643')
    }
    stop(x, z, w, 1.23)
  }
  for (let i = 0; i < 3; i++) {
    const x = 37.4 + i * 2.493,
      z = -0.998,
      base = y(x, z),
      top = base + (i === 1 ? 8.569 : 8.14)
    add('cylinder', x, (base + top) * 0.5, z, 0.103, top - base, 0.103, steel)
    add('cylinder', x, top + 0.054, z, 0.15, 0.128, 0.15, '#b28a53')
    add('cylinder', x, base + 0.106, z, 0.267, 0.217, 0.267, steel)
    stop(x, z, 0.22, 0.22)
    const point = (u: number, v: number): V => [
      x - u * 1.914,
      top - 0.23 - v * 1.182 - 0.495 * u * u + 0.052 * Math.sin(8 * u + i),
      z + u * 0.565 + 0.126 * Math.sin(u * 9),
    ]
    const strip = (a: number, b: number, c: number, d: number, col: string) =>
      stone.quad(point(a, b), point(c, b), point(c, d), point(a, d), col)
    for (let j = 0; j < 10; j++) {
      const a = j / 10,
        c = (j + 1) / 10
      if (i === 1) {
        for (let k = 0; k < 13; k++)
          strip(a, k / 13, c, (k + 1) / 13, j < 4 && k < 7 ? '#183968' : k % 2 ? '#fff8ec' : '#d73a42')
      } else {
        strip(a, 0, c, 0.891, '#faf3e3')
        strip(a, 0.891, c, 1, i === 0 ? '#cb373b' : '#faf3e3')
      }
    }
    // Small coloured marks read at street distance without seal textures.
    if (i === 1) {
      for (let r = 0; r < 5; r++)
        for (let t = 0; t < 6; t++) {
          const u = 0.027 + t * 0.0625,
            v = 0.047 + r * 0.107
          strip(u, v, u + 0.015, v + 0.019, '#fffbe7')
        }
    } else {
      for (let j = 0; j < 4; j++)
        strip(
          0.331 + 0.079 * j,
          0.406 - 0.039 * (j % 2),
          0.41 + 0.079 * j,
          0.603,
          i === 0 ? '#765442' : '#bfa56e',
        )
      if (i === 0) strip(0.235, 0.632, 0.758, 0.694, '#507955')
    }
    const h = y(x, z + 0.55)
    add('cylinder', x, h + 0.017, z + 0.55, 0.23, 0.032, 0.23, day ? steel : '#fff5d7', 0, !day)
    glow(x, h + 0.048, z + 0.55, 0.955)
  }
  // Local pedestrian lights on the plaza edge. Road signals stay intact.
  for (const x of [-49.1, -25.6, 16.94, 32.15, 51.3]) {
    const z = 9.76,
      h = y(x, z)
    add('cylinder', x, h + 2.184, z, 0.125, 4.49, 0.125, lamp)
    add('cylinder', x, h + 0.382, z, 0.331, 0.785, 0.331, lamp)
    for (const [r, v, k] of [
      [0.424, 0.09, 0.11],
      [0.271, 0.872, 0.132],
      [0.265, 4.212, 0.123],
      [0.612, 4.672, 0.113],
      [0.382, 4.786, 0.117],
      [0.111, 4.93, 0.203],
    ])
      add('cylinder', x, h + v, z, r, k, r, lamp)
    add('cylinder', x, h + 4.434, z, 0.384, 0.396, 0.384, day ? '#dad1bd' : '#ffeccb', 0, !day)
    glow(x, h + 4.434, z, 2.16)
    stop(x, z, 0.332, 0.332)
  }
  const py = y(70.08, 6.08)
  box(70.08, py + 1.424, 6.08, 0.452, 2.915, 0.782, '#e4ded1')
  box(70.08, py + 0.389, 6.08, 0.483, 0.16, 0.79, day ? '#b9474e' : '#fa414c', 0, !day)
  stop(70.08, 6.08, 0.478, 0.79)
  m.text(70.316, py + 1.692, 6.078, 0.464, 1.906, ['P', 'A', 'R', 'K', 'I', 'N', 'G'], Math.PI / 2)
}
