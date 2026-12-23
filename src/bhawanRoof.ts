import type { Front, Model } from './campusGeometry'

// Jain Bhawan, 722 S Main. The five peaks in the April 2020 USGS survey
// form two rounded outer domes and three tapering, stepped shikhars.
// Profile coordinates below are [height, radius] in metres, relative to
// the street entrance datum. Bodies share the one opaque campus mesh.
type Profile = [number, number][]
const cream = '#f9ffff',
  ash = '#a6988b',
  bronze = '#ba7939',
  sun = '#ffce67'
const turn = 2 * Math.PI

function crown(m: Model, f: Front, u: number, v: number, kind: 'dome' | 'small' | 'main', evening: boolean) {
  const dome = kind === 'dome'
  const h = dome ? 7.96 : 9.18
  const width = kind === 'small' ? 0.599 : 1
  const rise = kind === 'small' ? 0.643 : 1
  const at = (a: number, r: number, y: number) =>
    f.pt(u + width * r * Math.cos(a), h + rise * y, v + width * r * Math.sin(a))
  function bands(profile: Profile, color: string, n: number, flute = 0) {
    for (let k = 0; k < n; k++) {
      const p = (j: number, [y, r]: Profile[number]) => at((turn * j) / n, r * (1 + (j % 2) * flute), y)
      for (let i = 1; i < profile.length; i++) {
        const a = profile[i - 1],
          b = profile[i]
        const tint = b[1] > a[1] + 0.07 ? ash : color
        m.shell.quad(p(k, a), p(k + 1, a), p(k + 1, b), p(k, b), tint, color)
      }
    }
  }
  if (dome) {
    bands(
      [
        [-0.11, 2.17],
        [0.46, 2.17],
        [0.53, 2.25],
        [0.63, 2.25],
        [0.74, 2.08],
        [1.32, 2.01],
        [1.78, 1.86],
        [2.23, 1.6],
        [2.61, 1.28],
        [2.92, 0.89],
        [3.12, 0.51],
        [3.15, 0.54],
        [3.23, 0.47],
        [3.32, 0.16],
      ],
      cream,
      24,
      -0.018,
    )
  } else {
    bands(
      [
        [-0.1, 1.95],
        [0.47, 1.95],
        [0.53, 1.87],
        [1.94, 1.76],
        [3.35, 1.52],
        [4.32, 1.21],
        [5.18, 0.88],
        [5.23, 0.76],
        [5.34, 0.71],
        [5.42, 0.54],
        [5.53, 0.54],
        [5.63, 0.73],
        [5.77, 0.66],
        [5.83, 0.22],
      ],
      cream,
      16,
      0.024,
    )
    // Projecting vertical ribs with a small nested inset on each face.
    for (let j = 0; j < 4; j++) {
      const a = (j * Math.PI) / 2
      for (const [b, r, y, w] of [
        [a, 1.98, 3.66, 1.22],
        [a + Math.PI / 4, 1.91, 2.56, 0.74],
      ]) {
        const face = m.frame(
          ...f.at(u + width * (r - 0.17) * Math.sin(b), v + width * (r - 0.17) * Math.cos(b)),
          -1.37332 + b,
          8.03 + h,
        )
        face.box(0, y * rise * 0.5, -0.31 * width, w * width, y * rise, 0.71 * width, '#e3d9c9')
        face.box(0, y * rise * 0.5, 0.061 * width, w * width * 0.78, y * rise, 0.18 * width, cream)
        for (let i = 0; i < 3; i++)
          face.box(
            0,
            (y + i * 0.113) * rise,
            -0.143 * width,
            (w + 0.09 - i * 0.29) * width,
            0.134 * rise,
            0.71 * width,
            i ? cream : '#bdae9c',
          )
        face.box(0, (y + 0.37) * rise, 0, 0.128 * width, 0.245 * rise, 0.13 * width, bronze)
        for (const sign of [-1, 1])
          face.box(
            sign * w * width * 0.34,
            y * rise * 0.5,
            0.162 * width,
            0.107 * width,
            y * rise,
            0.126 * width,
            '#f0ece2',
          )
      }
    }
  }
  const top = dome ? 3.27 : 5.77
  const tip: Profile = [
    [0, 0.24],
    [0.11, 0.24],
    [0.16, 0.13],
    [0.3, 0.21],
    [0.44, 0.135],
    [0.5, 0.074],
    [0.83, 0.015],
  ]
  bands(
    tip.map(([y, r]) => [top + y, r]),
    evening ? sun : '#f0ad47',
    9,
  )
  // Three staffs were added in 2024. No inferred banner or painted device.
  if (!dome) {
    const y = h + rise * (top + 0.65)
    m.batch.shape('cylinder', ...f.pt(u, y + 0.77, v), 0.058, 1.86, 0.058, bronze)
    f.box(u, y + 1.7, v, 0.094, 0.121, 0.094, sun, evening)
  }
}

export function bhawanRoof(m: Model, f: Front, evening: boolean) {
  for (const u of [-10.7, 11.55]) crown(m, f, u, -8.38, 'dome', evening)
  for (const u of [-4, 4.85]) crown(m, f, u, -7.85, 'small', evening)
  crown(m, f, 0.4, -7.85, 'main', evening)
  // The south arcade has its own much smaller dome, behind the entry eave.
  const v = -10.15
  for (let i = 0; i < 16; i++) {
    const p = (j: number, k: number) => {
      const a = (turn * j) / 16,
        r = 1.58 * Math.cos((k * Math.PI) / 14)
      return f.pt(24.85 + r * Math.cos(a), 3.76 + 2.12 * Math.sin((k * Math.PI) / 14), v + r * Math.sin(a))
    }
    for (let k = 0; k < 6; k++) m.shell.quad(p(i, k), p(i + 1, k), p(i + 1, k + 1), p(i, k + 1), cream)
    for (const point of [p(i, 6), p(i + 1, 6), p(i, 7)]) m.shell.vertex(point, cream)
  }
  f.box(24.85, 6, v, 0.13, 0.43, 0.13, bronze)
}
