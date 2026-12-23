import * as T from 'three'
import type { Face } from './face'
import type { Palette } from './finish'
import { mix, smooth } from './shape'
import { patch, rail, steps } from './surface'

type Sample = (u: number, v: number) => T.Vector3
type Side = (s: number, z: number, t: number, d?: number) => T.Vector3

// Original P7E lens artwork in one shared 1024 x 512 sheet. The transparent
// strips on the rear lenses reveal the game's existing moving stop lights.
export function crownOptics(f: Face, b: Face, m: Palette, side: Side) {
  const sheet = document.createElement('canvas')
  sheet.width = 1024
  sheet.height = 512
  const g = sheet.getContext('2d')!
  const grade = (y: number, h: number, ...colors: string[]) => {
    const ramp = g.createLinearGradient(0, y, 0, y + h)
    colors.forEach((c, i) => ramp.addColorStop(i / (colors.length - 1), c))
    return ramp
  }
  const fill = (x: number, y: number, w: number, h: number, c: string | CanvasGradient) => {
    g.fillStyle = c
    g.fillRect(x, y, w, h)
  }
  const flutes = (x: number, y: number, w: number, h: number, pitch: number) => {
    for (let u = x; u < x + w; u += pitch) {
      fill(u, y, 2, h, '#0911344d')
      fill(u + 3, y, 2, h, '#ffffff99')
    }
  }
  const metal = (y: number, h: number) =>
    grade(y, h, '#3b465e', '#e3f5ff', '#788192', '#f1f7ff', '#faffff', '#9cabbc', '#464457')
  fill(0, 0, 1024, 210, metal(0, 210))
  // Rectangular reflector bowls, the inner high-flash and the amber return.
  for (const [x, w] of [
    [95, 72],
    [335, 155],
  ]) {
    g.save()
    g.beginPath()
    g.roundRect(x - w, 14, w * 2, 181, 33)
    g.clip()
    for (let i = 0; i < 12; i++) {
      const x0 = x - w + (i * w) / 6
      fill(x0, 13, w / 6 + 1, 183, metal(10 + 14 * Math.sin(i * 1.07), 188))
    }
    const pool = g.createRadialGradient(x, 105, 8, x, 105, w * 0.77)
    pool.addColorStop(0, '#fff')
    pool.addColorStop(0.28, '#fffcefe8')
    pool.addColorStop(1, '#ebf6ff00')
    fill(x - w, 8, w * 2, 200, pool)
    g.restore()
    fill(x - w, 142, w * 2, 5, '#ffffffcc')
  }
  fill(174, 6, 7, 199, '#35445897')
  for (const x of [200, 232, 434, 466]) {
    fill(x, 12, 3, 176, '#35445890')
    fill(x + 4, 12, 5, 176, '#ffffffce')
  }
  flutes(12, 17, 145, 175, 14)
  fill(526, 0, 499, 210, metal(0, 210))
  flutes(526, 0, 492, 210, 9)
  g.save()
  g.beginPath()
  g.roundRect(682, 27, 313, 153, 25)
  g.clip()
  fill(678, 26, 318, 156, grade(26, 151, '#612409', '#ff8e17', '#ffae13', '#ffc54d', '#ff8325', '#833306'))
  flutes(690, 30, 293, 147, 8)
  for (const y of [69, 110, 152]) fill(672, y, 340, 7, '#ffde85')
  g.restore()
  // Three horizontal divisions below the deep ruby upper shoulder.
  fill(0, 222, 512, 290, grade(222, 290, '#4f1328', '#ca3145', '#a0142b', '#b40b1d', '#980322', '#430d22'))
  for (const [y, h] of [
    [231, 75],
    [313, 63],
    [384, 61],
    [452, 47],
  ]) {
    fill(8, y, 497, 3, '#ef7d83')
    fill(8, y + 4, 497, h - 4, grade(y, h, '#ff495435', '#d4112730', '#3901149b'))
    if (y === 313 || y === 384) {
      g.save()
      g.globalCompositeOperation = 'destination-out'
      const glow = g.createRadialGradient(196, y + 32, 10, 196, y + 32, 151)
      glow.addColorStop(0, '#fffffff0')
      glow.addColorStop(1, '#ffffff28')
      fill(10, y + 6, 488, h - 8, glow)
      g.restore()
    }
    for (let i = 0; i < 60; i++) fill(15 + i * 8, y + 7, 2, h - 9, '#ffb1c912')
  }
  fill(525, 228, 192, 282, metal(225, 288))
  for (let y = 230; y < 498; y += 34) {
    fill(525, y, 192, 4, '#ffffffcc')
    flutes(526, y + 5, 183, 28, 8)
  }
  // Hand-drawn emblem lettering at both ends, scaled on the actual panel.
  g.save()
  g.translate(879, 298)
  g.scale(1.1, 1.1)
  g.fillStyle = grade(-56, 112, '#153e8c', '#071f48', '#00122d')
  g.fillRect(-125, -59, 250, 118)
  g.strokeStyle = '#eef5ff'
  g.lineWidth = 2
  g.beginPath()
  g.ellipse(0, 0, 111, 47, 0, 0, Math.PI * 2)
  g.stroke()
  g.lineCap = 'round'
  g.lineWidth = 5
  g.stroke(
    new Path2D(
      'M-78 -13 C-83 -38 -42 -22 -14 -26 Q-4 -29 -10 -24 M-23 -23 C-42 -22 -46 32 -70 24 Q-83 14 -65 9 M-57 0 L-33 -5 M-12 -3 C-35 -8 -44 37 -20 21 Q1 -5 -12 -3 Q-8 12 7 -4 L-7 23 Q11 -10 21 -3 Q15 10 29 5 M53 0 C29 -12 15 45 43 19 L76 -26 Q31 38 67 17 L80 7',
    ),
  )
  g.restore()
  const map = new T.CanvasTexture(sheet)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const ink = new T.MeshBasicMaterial({ map, side: T.DoubleSide, transparent: true, forceSinglePass: true })
  const { chrome, black, trim } = m,
    body = f.body
  function lens(sample: Sample, x: number, y: number, w: number, h: number, n = 18, r = 10) {
    const geom = patch(body, ink, n, r, sample).geometry
    const uv = []
    for (const v of steps(r)) for (const u of steps(n)) uv.push((x + w * u) / 1024, 1 - (y + h * v) / 512)
    geom.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  }
  function surround(fn: Sample, r: number, finish: T.Material) {
    for (const t of [0, 1]) {
      rail(
        body,
        steps(20).map((u) => fn(u, t)),
        r,
        finish,
      )
      rail(
        body,
        steps(9).map((v) => fn(t, v)),
        r,
        finish,
      )
    }
  }
  for (const s of [-1, 1]) {
    const head: Sample = (u, v) =>
      f.at(
        s * mix(0.461 - 0.023 * v, 0.821 - 0.032 * v, u),
        0.725 + 0.017 * u - 0.173 * v - 0.029 * (1 - smooth(0, 0.16, u)) * (1 - v) ** 5,
        0.014,
      )
    lens(head, 5, 4, 502, 202)
    surround(head, 0.005, black)
    // Follow the nose around the corner and on to the fender. X changes
    // quickly at the front, Z dominates the return near the wheel.
    const marker: Sample = (u, v) => {
      const y = 0.742 - 0.022 * u - v * (0.173 - 0.025 * u) - 0.069 * u ** 14 * (1 - v) ** 2
      if (u <= 0.75) return f.at(s * mix(0.821 - 0.032 * v, 0.97, 1 - (1 - u / 0.75) ** 1.55), y, 0.014)
      const z = -f.L + (0.238 * (u - 0.75)) / 0.25
      const low = side(s, z, 0),
        high = side(s, z, 1)
      const p = side(s, z, (y - low.y) / (high.y - low.y), 0.003)
      p.z -= (0.014 * (1 - u)) / 0.25
      return p
    }
    lens(marker, 530, 5, 490, 199, 24)
    surround(marker, 0.0055, black)
    const lamp = (u: number, v: number, depth = 0.023) =>
      b.at(
        s * mix(0.687 - 0.121 * v, 0.97, u),
        0.897 - 0.372 * v - (0.076 * u ** 6 + 0.006 * u) * (1 - v),
        depth,
      )
    patch(body, m.tail, 28, 10, (u, v) => lamp(u, v, 0.018))
    lens(lamp, 4, 227, 503, 279, 28)
    surround(lamp, 0.005, black)
    const clear: Sample = (u, v) =>
      b.at(
        s * mix(0.198, 0.379 - 0.112 * v - 0.028 * v ** 5, u),
        0.742 - 0.212 * v + 0.018 * u * v ** 4,
        0.022,
      )
    lens(clear, 528, 234, 185, 266)
    surround(clear, 0.005, chrome)
    f.line(
      [
        [0.278 * s, 0.481],
        [0.732 * s, 0.48],
        [0.97 * s, 0.463],
      ],
      0.005,
      chrome,
      0.008,
    )
    f.line(
      [
        [0, 0.402],
        [0.687 * s, 0.402],
        [0.97 * s, 0.387],
      ],
      0.0035,
      trim,
      0.006,
    )
    f.poly(
      [
        [0.052 * s, 0.282],
        [0.713 * s, 0.284],
        [0.751 * s, 0.246],
        [0.733 * s, 0.223],
        [0.052 * s, 0.22],
      ],
      black,
    )
    for (const x of [0.13, 0.263, 0.399, 0.532, 0.665])
      f.line(
        [
          [s * x, 0.22],
          [s * x, 0.285],
        ],
        0.006,
        trim,
        0.009,
      )
  }
  // Four broad horizontal blades across a crown-shaped inset.
  const grille: Sample = (u, v) =>
    f.at(
      (2 * u - 1) * (0.458 - 0.047 * v - 0.018 * (2 * v - 1) ** 8),
      0.758 - 0.239 * v - 0.009 * (2 * u - 1) ** 4,
      0.013,
    )
  patch(body, black, 26, 12, grille)
  surround(grille, 0.015, chrome)
  for (const u of [0.12, 0.36, 0.64, 0.88])
    rail(
      body,
      steps(8).map((v) => grille(u, v)),
      0.008,
      trim,
    )
  for (const v of [0.18, 0.392, 0.604, 0.816]) {
    patch(body, chrome, 24, [0, 0.1, 0.28, 0.76, 0.9, 1], (u, t) => {
      const p = grille(u, v + 0.114 * (t - 0.5))
      p.z -= 0.002 + 0.018 * Math.sin(t * Math.PI) ** 0.55
      return p
    })
  }
  for (const [face, s, y, w, h, depth] of [
    [f, -1, 0.638, 0.073, 0.032, 0.036],
    [b, 1, 0.81, 0.061, 0.027, 0.006],
  ] as const) {
    const oval: Sample = (u, v) =>
      face.at(s * (2 * u - 1) * w, y + (1 - 2 * v) * h * Math.sqrt(1 - (2 * u - 1) ** 2), depth)
    lens(oval, 748, 241, 262, 114, 26, 5)
    rail(
      body,
      steps(32, 0, Math.PI * 2).map((a) => face.at(w * Math.cos(a), y + h * Math.sin(a), depth)),
      0.004,
      chrome,
    )
  }
}
