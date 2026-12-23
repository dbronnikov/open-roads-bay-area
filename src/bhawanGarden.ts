import type { Front, Model } from './campusGeometry'
import type { Flat } from './ground'

// Grass and hardscape follow the NAIP 2022 contrast at the Main frontage.
// Let the game's paving painter follow the height field down to the walk.
// No changes to the access lane, its two mouths, or parking surfaces.
export function bhawanGarden(m: Model, f: Front, decor: Flat, evening: boolean) {
  const slate = '#454253',
    path = '#c6b1a0',
    border = '#b39882'
  const { at, paving, solid, box } = f
  const ground = (u: number, v: number) => m.ground(...at(u, v)) - 8.03
  decor.shadows.push([...at(0, -0.15), 1.26, 1.37332, 7.76], [...at(24.85, -8.12), 1.1, 1.37332, 3.91])
  paving(-0.24, 5.72, 31.92, 16.55, '#5f8158', true)
  paving(-19.74, 1.87, 7.22, 24.12, '#726f74')
  paving(25.45, 2.08, 19.66, 19.2, '#706b72')
  paving(0, 1.51, 36.24, 2.57, path)
  paving(24.78, -2.77, 3.13, 9.76, path)
  paving(0, 8.49, 3.78, 14.43, border)
  paving(0, 8.44, 3.33, 14.4, path)
  for (let i = 0; i < 8; i++) paving(0, 3.14 + i * 1.68, 3.34, 0.06, '#96847c')

  function bed(u: number, v: number, w: number, d: number) {
    const g = ground(u, v)
    box(u, g - 0.11, v, w, 0.76, d, '#978875')
    box(u, g + 0.27, v, w + 0.085, 0.09, d + 0.086, '#ddc4a1')
    box(u, g + 0.31, v, w - 0.14, 0.049, d - 0.14, '#583e38')
    solid(u, v, w, d)
    decor.shadows.push([...at(u, v), d * 0.56, 1.37332, w * 0.49])
    return g + 0.31
  }
  // Bevel the tops of small clipped bushes directly into the opaque mesh.
  // The broad highlights read through the rail without many leaf instances.
  function shrub(u: number, v: number, y: number, w: number, h: number) {
    const at = (a: number, r: number, t: number) =>
      f.pt(u + w * Math.cos(a) * r, y + h * t, v + Math.sin(a) * r * 0.527)
    const phase = u * 0.49
    for (let i = 0; i < 6; i++) {
      const a = phase + (i * Math.PI) / 3,
        b = phase + ((i + 1) * Math.PI) / 3
      const tint = Math.sin(13 * a) > 0 ? '#63864b' : '#517547'
      m.shell.quad(at(a, 0.82, 0), at(b, 0.82, 0), at(b, 1, 0.66), at(a, 1, 0.66), '#203f3d', tint)
      m.shell.quad(at(a, 1, 0.66), at(b, 1, 0.66), at(b, 0.51, 0.94), at(a, 0.51, 0.94), tint, '#91a557')
      for (const p of [at(a, 0.51, 0.94), at(b, 0.51, 0.94), at(0, 0, 1)]) m.shell.vertex(p, '#829d59')
    }
  }
  function hedge(u: number, v: number, w: number) {
    const y = bed(u, v, w, 1.19)
    const n = Math.ceil(w / 0.94)
    for (let j = 0; j < n; j++) {
      const x = u + w * ((j + 0.5) / n - 0.5)
      shrub(x, v, y, 0.647, 0.48 + 0.085 * (j % 3))
    }
  }
  for (const side of [-1, 1]) {
    hedge(side * 11.71, -0.88, 6.69)
    hedge(side * 5.61, 3.58, 5.26)
    const u = side * 8.65
    const g = bed(u, 1.38, 1.63, 1.62)
    // Foreground palms sit in square raised tree wells beside the columns.
    const h = side < 0 ? 5.81 : 4.34
    m.batch.shape('palm0', ...f.pt(u, g - 0.05, 1.38), 6.25, h, 6.25, '#fff2d8', 2.7 * side)
    m.shade(...at(u - 0.48, 1.63), 1.83)
    if (evening) decor.lights.push([...at(side * 3.2, 0.71), 3.84])
    // The iron panels follow the setback line in short sections. The middle
    // walk remains open and the ends stop well short of either driveway.
    const a = side * 2.14,
      b = side < 0 ? -19.8 : 32.8
    const offset = (u: number) => 13.53 - 0.096 * u
    const edge = m.edge(at(a, offset(a)), at(b, offset(b)), 8.03)
    const n = Math.ceil(edge.w / 2.57),
      span = edge.w / n
    for (let i = 0; i < n; i++) {
      const from = span * i - edge.w / 2,
        to = from + span
      const level = (x: number) => m.ground(...edge.at(x, 0)) - 8.03
      if (i) edge.box(from, level(from) + 0.576, 0, 0.088, 1.383, 0.092, slate)
      for (const y of [0.18, 1.17])
        m.batch.beam(edge.pt(from, level(from) + y, 0), edge.pt(to, level(to) + y, 0), 0.06, slate, 'box')
      for (let j = 1; j < 10; j++) {
        const x = from + (span * j) / 10,
          y = level(x)
        edge.pane(x, y + 0.085, y + 1.179, 0, 0.041, '#262432', '#45434b')
        m.shell.quad(
          edge.pt(x, y + 0.085, -0.022),
          edge.pt(x, y + 0.085, 0.022),
          edge.pt(x, y + 1.179, 0.022),
          edge.pt(x, y + 1.179, -0.022),
          slate,
        )
      }
    }
    edge.solid(0, 0, edge.w, 0.11)
    for (const x of [a, b]) {
      const v = offset(x),
        y = ground(x, v)
      box(x, y + 0.64, v, 0.152, 1.49, 0.152, slate)
      box(x, y + 1.34, v, 0.192, 0.081, 0.192, '#827463')
    }
  }
  // The 2022 city study photo shows a small pink-flowering tree on the
  // south half of the lawn. Stagger sprigs so it still reads from either lane.
  const x = 13.22,
    v = 6.01,
    y = ground(x, v)
  const foot = f.pt(x, y - 0.12, v),
    fork = f.pt(x + 0.08, y + 1.56, v)
  m.batch.beam(foot, fork, 0.212, '#675042', 'box')
  solid(x, v, 0.24, 0.24)
  m.shade(...at(x - 0.71, v), 1.83)
  for (let j = 0; j < 7; j++) {
    const a = j * 2.4,
      r = j === 6 ? 0 : 1.19
    const u = x + r * Math.sin(a),
      z = v + r * Math.cos(a),
      top = y + (j === 6 ? 3.88 : 2.67 + j * 0.121)
    m.batch.beam(fork, f.pt(u, top + 0.26, z), 0.103, '#725749', 'box')
    for (let k = 0; k < 4; k++) {
      const p = u + 0.46 * Math.cos(k * 1.59),
        q = z + 0.49 * Math.sin(k * 1.59)
      shrub(p, q, top - 0.131 * k, 0.717, 1.16)
      for (let i = 0; i < 6; i++) {
        const b = a + (i * Math.PI) / 3
        const bud = (t: number, r: number, rise: number) =>
          f.pt(p + r * Math.sin(b + t), top - 0.131 * k + rise, q + r * Math.cos(b + t))
        m.shell.quad(
          bud(-0.19, 0.62, 0.71),
          bud(0.26, 0.62, 0.71),
          bud(0.29, 0.52, 1.09),
          bud(-0.16, 0.54, 1.24),
          '#a6426b',
          i % 3 ? '#fb86aa' : '#eb5c99',
        )
      }
    }
  }
  // Low flowering border along the lawn, below the sightline to the door.
  for (const u of [-12.54, -6.1, 5.95, 12.1]) {
    const v = 11.4 - u * 0.1
    const g = bed(u, v, 5.78, 1.18)
    for (let j = 0; j < 7; j++) {
      const x = u + (j - 3) * 0.824
      shrub(x, v, g, 0.549, 0.31 + 0.07 * (j % 2))
      for (const side of [-1, 1])
        box(
          x + side * 0.092,
          g + 0.35 + side * 0.041,
          v + side * 0.13,
          0.134,
          0.094,
          0.178,
          j % 3 === 0 ? '#ffcba8' : '#db6172',
        )
    }
  }
}
