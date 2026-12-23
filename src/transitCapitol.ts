import type { StationKit } from './railStation'

type V = [number, number, number]

// Milpitas LRT, looking SE from Great Mall Parkway along East Capitol.
// t in metres along the island. Sampled from the two independent v15 rail
// centrelines (© OpenStreetMap contributors, ODbL), including their splay.
// Each row is t, southwest track u/y, northeast track u/y.
const sections = [
  [-129, -4.526, 27.641, 5.301, 27.712],
  [-117, -4.952, 27.783, 5.348, 27.849],
  [-104, -5.263, 27.918, 5.399, 27.975],
  [-92, -5.334, 28.023, 5.427, 28.069],
  [-74, -5.285, 28.136, 5.46, 28.162],
  [-59, -5.186, 28.186, 5.449, 28.194],
  [-53, -5.129, 28.194, 5.307, 28.198],
  [-45, -5.094, 28.198, 5.122, 28.199],
  [-41, -5.094, 28.199, 5.107, 28.2],
  [40, -5.105, 28.2, 5.094, 28.199],
  [45, -5.098, 28.2, 5.099, 28.199],
  [58, -4.967, 28.195, 5.207, 28.188],
  [70, -5.01, 28.177, 5.22, 28.161],
]

// Station-only lower box girders, with a projecting lip, recessed web,
// sloping returns and shadowed soffits. Leave the rails and piers intact.
function guideway({ quad, box, label }: StationKit) {
  for (const side of [-1, 1]) {
    const i = side < 0 ? 1 : 3
    const section = (t: number) => {
      const j = Math.max(
        1,
        sections.findIndex((s) => s[0] >= t),
      )
      const a = sections[j - 1],
        b = sections[j]
      const f = (t - a[0]) / (b[0] - a[0])
      const u = a[i] + (b[i] - a[i]) * f
      const y = a[i + 1] + (b[i + 1] - a[i + 1]) * f
      return (offset: number, down: number): V => [u + side * offset, y - down, t]
    }
    for (let j = 1; j < sections.length; j++) {
      const a = section(sections[j - 1][0]),
        b = section(sections[j][0])
      let left = a(1.91, 0.15),
        right = b(1.91, 0.15)
      const strip = (u: number, down: number, color: number) => {
        const c = a(u, down),
          d = b(u, down)
        quad(left, right, d, c, color)
        left = c
        right = d
      }
      strip(2.26, 0.15, 0xd4cdc1)
      strip(2.26, 0.24, 0xc5bcae)
      strip(2.23, 0.74, 0xb1a7a0)
      strip(2.08, 0.79, 0x625971)
      strip(2.08, 1.8, side < 0 ? 0x878087 : 0x9d9794)
      strip(1.83, 2.06, 0x746979)
      strip(1.73, 2.09, 0x64596b)
      strip(-1.36, 2.09, 0x524a5b)
      strip(-1.76, 1.65, 0x756b77)
      strip(-1.76, 0.71, 0x877d80)
      for (const end of [a, b]) {
        if (end === a ? j !== 1 : j !== sections.length - 1) continue
        quad(end(-1.76, 0.71), end(2.08, 0.71), end(2.08, 1.8), end(-1.76, 1.65), 0x776e7b)
        quad(end(-1.76, 1.65), end(2.08, 1.8), end(1.73, 2.09), end(-1.36, 2.09), 0x696272)
      }
    }
    for (let t = -128; t < 70; t += 4) {
      const a = section(t),
        b = section(t + 0.043)
      quad(a(2.1, 0.79), b(2.1, 0.79), b(2.1, 1.8), a(2.1, 1.8), 0x5a5462)
      quad(a(1.72, 2.115), b(1.72, 2.115), b(-1.35, 2.115), a(-1.35, 2.115), 0x393643)
    }

    // Silver railing and gold openwork inserts on the OUTSIDE only.
    // Original, simplified weave, no image or reproduction of the art.
    const x = side * 7.26
    for (let i = -16; i <= 16; i++) box(x, 28.89, i * 2.67, 0.068, 1.78, 0.084, 0xdedcd5)
    for (const h of [28.17, 28.49, 28.8, 29.11, 29.42, 29.75])
      box(x, h, 0, 0.063, h === 29.75 ? 0.074 : 0.036, 85.45, 0xe0dbcf)
    for (const t of [-32, -16, 0, 16, 32]) {
      function band(l: number, y: number, w: number, h: number, raised: boolean) {
        const u = x + side * (raised ? 0.126 : 0.086)
        quad(
          [u, y, t + l],
          [u, y + h, t + l],
          [u, y + h, t + l + w],
          [u, y, t + l + w],
          raised ? 0xe2be70 : 0xc39955,
        )
      }
      for (let k = 0; k < 6; k++) band(k * 0.39 - 1.063, 28.04, 0.176, 1.87, false)
      for (let k = 0; k < 5; k++) {
        const y = 28.05 + k * 0.43
        band(-1.1, y, k % 2 ? 1.38 : 2.2, 0.13, true)
        if (k % 2) band(0.6, y, 0.5, 0.13, true)
      }
    }
  }
  // Raised letters documented on the southwest face in VTA's 2025
  // Capitol and Branham study p.150. Use the existing station atlas.
  label(-7.215, 26.98, -2, 3.76, 0.79, -Math.PI / 2, 'MILPITAS', '#878087', '#123e78')
}

// The glazed gable ends and pale frames are visible over the outer rails.
// Local shelter lengths and positions match the existing roof footprints.
function shelters({ box, bar, quad }: StationKit, lit: boolean) {
  for (const t of [-14.29, 12.83]) {
    box(0, 33.11, t, 0.13, 0.17, 17.72, 0xf4f1e9)
    // Extend each existing centre post and tie its two braces to the steeper eaves.
    for (const r of [-7.95, -4, 0, 4, 7.95]) {
      box(0, 32.59, t + r, 0.112, 0.99, 0.112, 0xd7dce0)
      box(0, 31.8, t + r, 3.33, 0.16, 0.11, 0xdde1e0)
    }
    for (const d of [-1, 1]) {
      const end = t + d * 8.78
      box(0, 31.71, end, 3.65, 0.18, 0.135, 0xe2e1de)
      box(0, 32.39, end, 0.08, 1.4, 0.085, 0xf3eee4)
      for (const s of [-1, 1]) {
        bar([0, 33.09, end], [1.77 * s, 31.75, end], 0.13, 0xf6f0e6)
        bar([0, 31.76, end], [0.82 * s, 32.45, end], 0.08, 0xffffff)
      }
    }
    for (const s of [-1, 1]) {
      const p = (i: number, y: number): V => [1.57 * s, y, t + i]
      quad(p(-8.64, 31.55), p(8.64, 31.55), p(8.64, 31.63), p(-8.64, 31.63), lit ? 0xffedbb : 0xb6bbba)
      for (let i = -8; i <= 8; i++) {
        bar([0, 33.12, t + i], [1.75 * s, 31.78, t + i], 0.041, 0x81888f)
      }
    }
  }
}

// This is the separate transfer walk over East Capitol. Barrel roof
// following the skew of the existing truss, with projecting steelwork.
function transfer({ box, bar, quad }: StationKit, lit: boolean) {
  const axis = (x: number) => -58.43 - 0.058 * x
  const p = (x: number, y: number, d: number): V => [x, y, axis(x) + d]
  const arch = (x: number, d: number, lift = 0) => p(x, 26.43 - 0.075 * d * d + lift, d)
  const shades = [0x79a89d, 0x8ab6a9, 0x96c0b4, 0xa4cbbf, 0xafd6c7, 0xb4dac9, 0xa7cec4, 0x98bdb4]
  for (let i = 0; i < 8; i++) {
    const u = (i - 4) * 0.66,
      v = u + 0.66
    quad(arch(12, u), arch(88, u), arch(88, v), arch(12, v), shades[i])
    for (const end of [12, 88]) {
      quad(arch(end, u), arch(end, v), p(end, 25.75, v), p(end, 25.75, u), 0x939b9e)
    }
    for (let x = 12; x < 88; x += 4)
      quad(
        arch(x, u, 0.025),
        arch(x + 0.057, u, 0.025),
        arch(x + 0.057, v, 0.025),
        arch(x, v, 0.025),
        0x769c96,
      )
  }
  for (const s of [-1, 1]) {
    const along = (d: number, y: number, size: number, color: number) =>
      bar(p(12, y, d * s), p(88, y, d * s), size, color)
    along(2.56, 25.84, 0.24, 0xd7d5cb)
    along(2.28, 25.48, 0.23, 0xe2e0da)
    along(2.28, 22.53, 0.26, 0xe7e5da)
    along(2.27, 24.25, 0.057, 0x656471)
    along(2.25, 21.79, 0.34, 0xa3a4a6)
    for (let i = 3; i < 22; i++) {
      const x = i * 4,
        d = 2.29 * s
      bar(p(x, i % 2 ? 22.54 : 25.46, d), p(x + 4, i % 2 ? 25.46 : 22.54, d), 0.19, 0xe6e2da)
      const a = x + 0.24,
        b = x + 3.76
      quad(p(a, 25.29, d), p(b, 25.29, d), p(b, 25.36, d), p(a, 25.36, d), lit ? 0xffedc4 : 0xbabdb7)
    }
    // Shadow reveals below the walk carry the rhythm into the underpass.
    quad(
      p(0, 21.638, s * 1.99),
      p(88, 21.638, s * 1.99),
      p(88, 21.638, s * 1.64),
      p(0, 21.638, s * 1.64),
      0x555261,
    )
  }
  for (let x = 2; x < 88; x += 4) box(x, 21.585, axis(x), 0.19, 0.23, 4.43, 0x868591, 0.058)
}

export function capitolApproach(k: StationKit) {
  const lit = !location.search.includes('daylight')
  guideway(k)
  shelters(k, lit)
  transfer(k, lit)
}
