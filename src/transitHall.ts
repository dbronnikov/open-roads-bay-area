import type { StationKit } from './railStation'

type Point = [number, number, number]
const alloy = 0xb3bcc2,
  joint = 0x434d58,
  rim = 0xe2e7e5,
  steelBlue = 0x626f7a
// 3DEP roof returns for OSM 394227414. Simplified from the longitudinal
// section, with extra headroom north of t=-58 for the existing columns.
// The roof bends along its length, almost flat across the full width.
const section = [
  [-116, 24.17],
  [-97, 23.18],
  [-88, 23.87],
  [-78, 25.52],
  [-70, 25.47],
  [-60, 25.27],
  [-54, 25.81],
  [-47, 27.12],
  [-39, 28.15],
  [-31, 28.66],
  [-26, 28.78],
  [-19, 28.62],
  [-11, 28.11],
  [-3, 27.1],
  [5, 25.68],
  [13, 23.7],
  [17, 22.48],
]
function interpolate(data: number[][], t: number, col = 1) {
  const i = data.findIndex(([m]) => m >= t)
  if (i <= 0) return data[i === 0 ? 0 : data.length - 1][col]
  const a = data[i - 1],
    b = data[i]
  return a[col] + ((b[col] - a[col]) * (t - a[0])) / (b[0] - a[0])
}
const roof = (t: number) => interpolate(section, t)
// Outer rings in NAIP. Glass clear diameter is less than the outer drum.
const rings = [
  [-52.6, 7.32, 27.85],
  [-25.6, 10.72, 30.09],
  [1.65, 7.14, 27.91],
]
const hole = (t: number) => Math.sqrt(Math.max(0, ...rings.map(([m, r]) => r * r - (t - m) ** 2)))

// The entrance glass reads as a four by three grid of undulating, colored
// panes. Original contours and colors only, generated in the station mesh.
function entrance({ quad, bar, box, label }: StationKit, side: number, u: number, y: number, lit: boolean) {
  const frame = u + side * 0.54
  const height = 6.04
  const glass = (t: number, h: number, offset = 0): Point => [frame + side * offset, y + height + h, -26 + t]
  const palette = [0x39a0bc, 0xb1c750, 0xe5a32b, 0x95486f, 0x3f7a94, 0x7ea44e, 0x5e5f92, 0xc2784a, 0x228675]
  const pale = [0x95d4db, 0xdeeb94, 0xf7cf74, 0xd88b9e, 0x66b4d0, 0x93c582, 0xa69ac6, 0xf2a661, 0x56c2ab]
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 3; j++) {
      const x = (i - 2) * 2.7,
        h = 1.8 * j,
        k = (i * 4 + j * 2) % 9,
        m = (k + 3 + j) % 9
      const wave = (t: number) =>
        h + 0.91 + 0.3 * Math.sin(1.32 * t + 0.53 * i + 1.2 * j) + 0.123 * Math.cos(t * 2.1 - j)
      for (let n = 0; n < 6; n++) {
        const a = x + n * 0.45,
          b = a + 0.45
        const s = wave(a),
          t = wave(b)
        quad(glass(a, h), glass(b, h), glass(b, t), glass(a, s), [
          palette[k],
          palette[k],
          pale[k],
          palette[k],
        ])
        quad(glass(a, s + 0.035), glass(b, t + 0.035), glass(b, h + 1.8), glass(a, h + 1.8), [
          pale[m],
          palette[m],
          palette[m],
          palette[m],
        ])
        quad(glass(a, s), glass(b, t), glass(b, t + 0.035), glass(a, s + 0.035), 0xffefcc)
      }
      bar(glass(x, h, 0.025), glass(x + 2.7, h, 0.025), 0.048, joint)
      bar(glass(x, h, 0.025), glass(x, h + 1.8, 0.025), 0.048, joint)
    }
  for (const s of [-1, 1]) {
    const t = -26 + s * 5.62
    box(frame, y + 5.72, t, 0.49, 11.44, 0.49, alloy, 0, true)
    for (const d of [-1, 1])
      bar([frame, y + 9.42, t], [frame + side * 0.5, roof(t + d * 0.97) - 0.36, t + d * 0.97], 0.17, rim)
    box(frame, y + 8.8, t - s * 0.16, 0.31, 5.72, 0.16, alloy)
  }
  // White aluminum sign panel and recessed lighting under the deep return.
  const x = frame + side * 0.91
  box(frame - side * 0.62, y + 5.12, -26, 3.52, 1.81, 18.14, alloy)
  box(frame - side * 0.25, y + 4.21, -26, 4.23, 0.186, 18.41, joint)
  box(frame - side * 0.11, y + 4.34, -26, 4.24, 0.165, 18.5, rim)
  // The public drop-off view documents this arrangement. Do not mirror it onto the opposite entrance.
  if (side === 1) {
    label(
      x + side * 0.271,
      y + 5.2,
      -26,
      12.77,
      1.55,
      (side * Math.PI) / 2,
      'M I L P I T A S',
      '#e6edf0',
      '#057fc8',
    )
    for (const t of [-33.61, -18.39])
      label(x + side * 0.28, y + 5.2, t, 1.55, 1.38, (side * Math.PI) / 2, 'BART', '#f0f4f2', '#182233')
  }
  for (let t = -34; t <= -18; t += 2) {
    const p = (a: number, d: number): Point => [frame + side * a, y + 4.109, t + d]
    quad(p(0.18, -0.06), p(1.17, -0.06), p(1.17, 0.06), p(0.18, 0.06), lit ? 0xffe4ac : 0xdce2e2)
  }
}

export function transitHall(k: StationKit, outline: number[][], y: number) {
  const { quad, bar, box } = k
  const lit = !location.search.includes('daylight')
  const samples = new Set([...outline, ...section].map(([t]) => t))
  const n = 40
  for (const [t, r] of rings) {
    for (let i = 0; i <= n / 2; i++) samples.add(t + r * Math.cos((i * Math.PI * 2) / n))
  }
  const cuts = [...samples].sort((a, b) => a - b)
  for (const s of [-1, 1]) {
    const edge = (t: number) => interpolate(outline, t, s < 0 ? 1 : 2)
    const p = (t: number, along: number, dy = 0): Point => [
      s * hole(t) * (1 - along) + edge(t) * along,
      roof(t) + dy,
      t,
    ]
    for (let j = 1; j < cuts.length; j++) {
      const a = cuts[j - 1],
        b = cuts[j]
      quad(p(a, 0), p(a, 1), p(b, 1), p(b, 0), a < -96 ? 0xd1c9be : 0xa4d1c1)
      const light = lit ? 0xb7aea3 : 0xa2a1a0,
        dark = lit ? 0x66565c : 0x50515b
      quad(p(a, 0, -0.35), p(a, 1, -0.35), p(b, 1, -0.35), p(b, 0, -0.35), [dark, light, light, dark])
      quad(p(a, 1), p(a, 1, -0.35), p(b, 1, -0.35), p(b, 1), [rim, alloy, alloy, rim])
      quad(p(a, 1, -0.35), p(a, 1, -0.43), p(b, 1, -0.43), p(b, 1, -0.35), joint)
    }
    for (let t = -94; t < 16; t += 3) {
      const u = s * hole(t)
      const a = roof(t),
        b = edge(t)
      // Regular transverse metal seams and soffit rib shadows.
      quad(
        [u, a + 0.026, t],
        [b, a + 0.026, t],
        [b, a + 0.026, t + 0.066],
        [u, a + 0.026, t + 0.066],
        0x789e95,
      )
      bar([u, a - 0.43, t], [b, a - 0.43, t], 0.17, alloy)
    }
    const wall = (t: number) => edge(t) - s * 3.45
    for (let t = -95; t < 14; t += 2) {
      const u = wall(t),
        v = wall(t + 2)
      const a = roof(t) - 0.42,
        b = roof(t + 2) - 0.42
      const door = Math.abs(t + 25) < 10
      const sill = door ? y + 4.44 : y + 0.12
      const lower = lit ? 0x41485c : 0x273648,
        upper = lit ? 0x636c7a : 0x5a8296
      const shade = lit ? 0x604f48 : 0x354250
      const pt = (h: number, offset = 0): Point => [u + s * offset, h, t]
      const end = (h: number, offset = 0): Point => [v + s * offset, h, t + 2]
      quad(pt(sill), end(sill), end(b), pt(a), [lower, lower, upper, shade], 1)
      if (!door) {
        quad(pt(y + 0.13, 0.014), end(y + 0.13, 0.014), end(y + 1.28, 0.014), pt(y + 1.28, 0.014), [
          joint,
          joint,
          lower,
          lower,
        ])
        bar(pt(y + 1.32), end(y + 1.32), 0.096, alloy)
        bar(pt(y + 3.24), end(y + 3.24), 0.085, alloy)
      }
      bar(pt(sill), pt(a), 0.12, alloy)
      bar(pt(a - 0.89), end(b - 0.89), 0.101, alloy)
    }
    for (let t = -92; t < 11; t += 8) {
      if (Math.abs(t + 26) < 10) continue
      const u = edge(t) - s * 2.84,
        h = roof(t) - y - 0.43
      box(u, y + h / 2, t, 0.48, h, 0.48, alloy, 0, true)
      for (const d of [-1, 1])
        bar(
          [u, y + h * 0.68, t],
          [edge(t + d * 2.1) - s * 0.77, roof(t + d * 2.1) - 0.38, t + d * 2.1],
          0.18,
          rim,
        )
    }
    entrance(k, s, s === 1 ? 20.98 : -24.12, y, lit)
  }
  // Three raised collars, with the largest over the entrance. Lift each
  // lens level while the roof underneath slopes in longitudinal section.
  for (const [center, r, h] of rings) {
    const at = (i: number, f: number, dy: number): Point => {
      const a = (i * 2 * Math.PI) / n
      return [Math.sin(a) * r * f, h + dy, center + r * f * Math.cos(a)]
    }
    for (let i = 0; i < n; i++) {
      const base = (j: number): Point => {
        const [x, , z] = at(j, 1, 0)
        return [x, roof(z) - 0.44, z]
      }
      const a = at(i, 1, 0),
        b = at(i + 1, 1, 0)
      quad(base(i), base(i + 1), b, a, [0x678888, 0x759592, alloy, alloy])
      quad(at(i, 1.006, 0), at(i + 1, 1.006, 0), at(i + 1, 1.006, -0.16), at(i, 1.006, -0.16), rim)
      const c = at(i, 0.59, 0.32),
        d = at(i + 1, 0.59, 0.32)
      quad(a, b, d, c, 0x426683, 1)
      quad(c, d, at(i + 1, 0, 0.45), at(i, 0, 0.45), 0x547593, 1)
      if (i % 2 === 0) {
        bar(a, at(i, 0, 0.46), 0.09, steelBlue)
        bar(base(i), a, 0.085, joint)
      }
      bar(c, d, 0.073, steelBlue)
    }
  }
  // Dark, unlettered south curtain wall below the swept-down canopy.
  for (let i = -7; i < 7; i++) {
    const x = i * 1.76
    const p = (h: number, a: number): Point => [x + a, h, 14.08 - (h - y) * 0.18]
    const top = roof(13) - 0.35
    quad(p(y, 0), p(y, 1.76), p(top, 1.76), p(top, 0), [0x283a46, 0x263a4a, 0x52768a, 0x4f697b], 1)
    bar(p(y, 0), p(top, 0), 0.128, steelBlue)
    for (const h of [17.55, 19.72, 21.82]) bar(p(h, 0), p(h, 1.76), 0.089, alloy)
  }
  for (const t of [-116, 17]) {
    const [a, b] = t === 17 ? [-14.68, 15.38] : [-11.1, 12]
    box((a + b) / 2, roof(t) - 0.18, t, b - a, 0.38, 0.16, rim)
  }
  // Short equipment block at the Montague end and a deeply recessed grille.
  box(0, y + 3.03, -105.67, 21.52, 6.05, 19.55, 0xa4a3a0)
  for (const side of [-1, 1]) {
    const p = (t: number, h: number): Point => [10.73 * side, h, t]
    for (let j = 1; j < 3; j++) {
      const a = section[j - 1][0],
        b = Math.min(-95.89, section[j][0])
      quad(p(a, 22.45), p(a, roof(a) - 0.34), p(b, roof(b) - 0.34), p(b, 22.45), 0x676876)
    }
  }
  box(0, 23.15, -115.41, 21.5, 1.35, 0.08, 0x777781)
  box(0, y + 3.76, -115.51, 14.82, 2.57, 0.18, joint)
  for (let i = 0; i <= 9; i++) box(0, y + 2.59 + i * 0.26, -115.63, 14.88, 0.088, 0.23, 0x747c82)
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) box(s * 10.79, y + 2.97, -113.8 + i * 3.21, 0.074, 5.95, 0.05, steelBlue)
    box(s * 10.81, y + 2.79, -106, 0.11, 2.46, 14.83, joint)
    for (let i = 0; i < 9; i++) box(s * 10.92, y + 1.71 + i * 0.269, -106, 0.24, 0.065, 14.87, 0x889193)
  }
}
