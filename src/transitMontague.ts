import type { StationKit } from './railStation'

// Montague Expressway pedestrian overcrossing. In the station's metre
// frame, +v runs from the north lift to the garage. No drivable geometry.
// VTA completion photos, BKF span breakdown and Artik's 186-fin description.
// The profile, finishes and illumination are reconstructed from installed views.
type Point = [number, number, number]
// Artik describes 186 fins in 21 colors, keyed to elevations along the
// Mission Peak skyline. Estimated heights in thousandths of the stem,
// north lift to garage. The two sides follow the same physical landmarks.
// Photos of the installed span show the red valley near the north end,
// a broken purple crest and a second yellow saddle towards the garage.
// prettier-ignore
const ridge = [
  453, 461, 449, 436, 427, 388, 366, 333, 305, 274,
  263, 277, 299, 321, 333, 343, 354, 338, 371, 380,
  389, 424, 431, 418, 461, 497, 542, 588, 602, 638,
  667, 641, 685, 719, 764, 782, 758, 731, 726, 754,
  732, 763, 775, 769, 745, 766, 758, 774, 781, 793,
  823, 789, 834, 785, 773, 746, 754, 736, 712, 691,
  654, 624, 608, 636, 577, 544, 521, 512, 535, 484,
  469, 496, 481, 503, 443, 489, 529, 582, 507, 476,
  456, 471, 512, 566, 621, 596, 551, 617, 632, 589,
  562, 602, 614,
]
// Approximate paint changes by height, including repeated colors on
// opposite slopes. No measured paint specifications or fin shop schedule.
// prettier-ignore
const paint: [number, number][] = [
  [810, 0xb62668], [790, 0x8e3378], [770, 0x743c91], [750, 0x674ab0],
  [735, 0x40439d], [708, 0x185ab4], [675, 0x0083ac], [650, 0x009f9d],
  [610, 0x00ad71], [580, 0x39bb55], [550, 0x7dcf3f], [515, 0xb6d935],
  [485, 0xe3db20], [440, 0xffdb19], [410, 0xffbd13], [370, 0xff991b],
  [350, 0xff8323], [314, 0xf75e1f], [287, 0xef3522], [270, 0xd4162f],
  [0, 0xa40f38],
]
const span = 69.9,
  azimuth = -0.043
const c = Math.cos(azimuth),
  s = Math.sin(azimuth)
const silver = 0xced0ce,
  frame = 0xe3e5df,
  steel = 0x858999,
  shadow = 0x414855
const deck = 23.29 // meet the inherited raised parking deck, above both carriageways

export function montagueCrossing({ box, bar, quad }: StationKit) {
  const dusk = !location.search.includes('daylight')
  const at = (u: number, h: number, v: number): Point => [
    69.8 + c * u + s * v,
    deck + h,
    -161.8 - s * u + c * v,
  ]
  const beam = (u: number, h: number, v: number, w: number, a: number, d: number, color: number) =>
    box(...at(u, h, v), w, a, d, color, azimuth)

  // Exposed transverse floor beams, stringers and X bracing read from below.
  beam(0, -0.14, span / 2, 4.17, 0.28, span, 0x9c9da2)
  // Posts at five-fin intervals meet the southern support at 60.15 m.
  const first = 0.31,
    spacing = (span - 9.75 - first) / 80
  const bays = Math.ceil(ridge.length / 5)
  const joint = (i: number) => (i === 0 ? 0 : Math.min(span, first + i * 5 * spacing))
  for (let i = 0; i <= bays; i++) {
    const v = joint(i),
      end = joint(i + 1)
    beam(0, -0.48, v, 4.54, 0.45, 0.27, silver)
    beam(0, 4.33, v, 4.62, 0.28, 0.23, frame)
    if (i === bays) break
    for (const sign of [-1, 1]) {
      bar(at(sign * 1.94, -0.54, v), at(-sign * 1.94, -0.54, end), 0.102, steel)
      bar(at(sign * 1.87, 4.35, v), at(-sign * 1.87, 4.35, end), 0.083, steel)
    }
  }
  for (const u of [-1.28, -0.44, 0.44, 1.28]) beam(u, -0.39, span / 2, 0.16, 0.3, span, silver)

  // Shallow barrel roof with rolled zinc edge and a darker lining.
  function roof(start: number, end: number, half: number, h: number) {
    const p = (i: number, v: number, offset = 0) =>
      at((half * i) / 4, h + 0.36 * (1 - (i * i) / 16) + offset, v)
    for (let i = -4; i < 4; i++) {
      quad(p(i, start), p(i + 1, start), p(i + 1, end), p(i, end), i < 0 ? 0xb4babd : 0xd3d5cc)
      quad(
        p(i, start, -0.12),
        p(i + 1, start, -0.12),
        p(i + 1, end, -0.12),
        p(i, end, -0.12),
        dusk ? 0xc4b696 : 0x8d8d91,
      )
      for (const v of [start, end]) bar(p(i, v), p(i + 1, v), 0.17, silver)
    }
    for (const side of [-1, 1]) beam(side * half, h - 0.07, (start + end) / 2, 0.12, 0.23, end - start, frame)
  }
  roof(-0.16, span + 0.09, 2.83, 4.58)
  for (const side of [-1, 1]) {
    const u = side * 2.08
    beam(u, -0.34, span / 2, 0.38, 0.64, span, frame)
    beam(u, 4.19, span / 2, 0.34, 0.39, span, silver)
    beam(u - side * 0.21, 1.14, span / 2, 0.061, 0.062, span, silver)
    // A low pale sill, recessed eave and continuous shadow beneath the roof.
    beam(u, 0.21, span / 2, 0.23, 0.21, span, frame)
    beam(u, 3.88, span / 2, 0.2, 0.13, span, shadow)
    const rail = (h: number, t: number) => at(side * 2.275, h, t)
    quad(
      rail(-0.64, 0),
      rail(-0.055, 0),
      rail(-0.055, span),
      rail(-0.64, span),
      dusk ? [0x676879, 0xa9a29c, 0xa9a29c, 0x676879] : [0xc7bfbc, 0xede5dc, 0xede5dc, 0xc7bfbc],
    )
    for (let i = 0; i <= bays; i++) {
      const v = joint(i),
        end = joint(i + 1)
      beam(u, 2.05, v, 0.32, 4.19, 0.24, frame)
      if (i === bays) break
      bar(at(u, i % 2 ? 4.18 : 0, v), at(u, i % 2 ? 0 : 4.18, end), 0.28, frame)
      const q = (h: number, t: number) => at(u - side * 0.16, h, t)
      quad(
        q(0.12, v),
        q(3.99, v),
        q(3.99, end),
        q(0.12, end),
        dusk ? [0x655b5c, 0xedd8b9, 0xedd8b9, 0x655b5c] : [0x778083, 0x454a51, 0x454a51, 0x778083],
        1,
      )
      const light = (h: number, t: number) => at(u - side * 0.3, h, t)
      quad(
        light(3.88, v + 0.3),
        light(3.97, v + 0.3),
        light(3.97, end - 0.3),
        light(3.88, end - 0.3),
        dusk ? 0xffe8af : 0xd6d6d4,
      )
    }
    // The perforated vanes are perpendicular to the walkway. Looking
    // squarely at a stem, its panel should almost disappear. The viewer
    // then sees the projecting chevrons fan out either side of that stem.
    ridge.forEach((level, i) => {
      const v = first + i * spacing
      const tip = -0.44 + (4.72 * level) / 1000
      const color = paint.find(([min]) => level >= min)![1]
      const shade = (k: number) => {
        const f = k * (dusk ? 0.92 : 1)
        return (((color >> 16) * f) << 16) | ((((color >> 8) & 255) * f) << 8) | (((color & 255) * f) | 0)
      }
      const p = (x: number, h: number, z = 0) => at(side * (2.37 + x), h, v + z)
      const sun = shade(1),
        edge = shade(0.8),
        dark = shade(0.54)
      const d = 0.97,
        r = 0.045,
        bottom = 0.22,
        top = 3.68
      // Mounts extend down across the lower chord and into the eave shadow.
      quad(p(0, -0.44, -r), p(0, 3.72, -r), p(0, 3.72, r), p(0, -0.44, r), [edge, sun, sun, edge])
      quad(p(0, 3.72, -r), p(0, 4.28, -r), p(0, 4.28, r), p(0, 3.72, r), [
        dark,
        shade(0.31),
        shade(0.31),
        dark,
      ])
      for (const z of [-r, r]) {
        quad(p(-0.13, -0.44, z), p(0, -0.44, z), p(0, 4.28, z), p(-0.13, 4.28, z), [edge, sun, dark, dark])
      }

      // A silver fastening at the foot. The two faces of the painted
      // screen share the existing transparent batch. At 48% per face
      // they pass ~27% of the background, without aliasing tiny holes.
      quad(
        p(0.004, -0.405, -0.04),
        p(0.004, -0.328, -0.04),
        p(0.004, -0.328, 0.04),
        p(0.004, -0.405, 0.04),
        dusk ? 0x8f8d92 : 0xd8d5ce,
      )
      for (const z of [-0.006, 0.006]) {
        quad(
          p(d, tip, z),
          p(0, bottom, z),
          p(0, tip, z),
          p(0, top, z),
          [sun, edge, shade(0.92), shade(0.73)],
          1,
        )
      }
      for (const h of [bottom, top]) {
        const lip = h === bottom ? edge : sun
        quad(p(0, h, -r), p(d, tip, -r), p(d, tip, r), p(0, h, r), lip)
        for (const z of [-r, r]) {
          quad(p(0, h, z), p(d, tip, z), p(d - 0.055, tip, z), p(-0.055, h, z), [edge, sun, edge, dark])
        }
      }
      // A small round boss marks each elevation, visible head-on.
      const cap = (h: number, z: number) => p(d, tip + h, z)
      const a = 0.077,
        b = 0.033
      quad(cap(-b, -a), cap(b, -a), cap(b, a), cap(-b, a), sun)
      quad(cap(b, -a), cap(a, -b), cap(a, b), cap(b, a), sun)
      quad(cap(-b, a), cap(-a, b), cap(-a, -b), cap(-b, -a), [sun, dark, dark, sun])
    })
  }

  // Elevated pads beyond both edges of Montague. No median pier.
  for (const v of [0, span - 9.75]) {
    beam(0, -4.67, v, 2.26, 8.28, 1.47, 0xb4aba3)
    beam(0, -1.09, v, 4.76, 0.68, 1.93, 0xcac2b9)
    beam(0, -1.58, v, 3.6, 0.37, 1.65, 0xa19f9d)
    for (const side of [-1, 1]) beam(1.68 * side, -0.71, v, 0.66, 0.15, 0.85, shadow)
  }
  // North glass lift, the landing return, exterior stairs on either bank.
  beam(0, -0.24, span + 0.55, 4.32, 0.48, 1.27, silver)
  beam(0, -0.38, -2.43, 4.52, 0.7, 5.1, silver)
  roof(-4.98, -0.28, 2.68, 4.61)
  const center = -6.1
  beam(0, -1.48, center, 3.66, 14.34, 3.74, 0x3d5669)
  beam(0, 5.8, center, 4.47, 0.32, 4.43, frame)
  for (const side of [-1, 1]) {
    beam(side * 2.03, 2.01, -3.7, 0.21, 4.89, 0.21, silver)
    for (const d of [-1, 0, 1]) {
      beam(side * 1.92, -1.41, center + d * 1.9, 0.14, 14.25, 0.14, silver)
      beam(d * 1.9, -1.41, center + side * 1.93, 0.15, 14.25, 0.15, silver)
    }
    for (let i = 0; i < 7; i++) {
      const y = -8.52 + 2.01 * i
      const glass = (u: number, h: number, v: number) => at(side * u, y + h, center + v)
      quad(
        glass(1.84, 0.08, -1.85),
        glass(1.84, 1.97, -1.85),
        glass(1.84, 1.97, 1.85),
        glass(1.84, 0.08, 1.85),
        [0x35475a, 0x536779, 0x657885, 0x94acb4, 0x839fab, 0x62849e, 0x587c9a][i],
      )
      beam(side * 1.92, y, center, 0.16, i % 2 ? 0.23 : 0.115, 3.98, silver)
      beam(0, y, center + side * 1.93, 3.98, 0.13, 0.16, silver)
    }
  }
  // Short switchbacks parallel to Montague fit within the two setbacks.
  for (const north of [true, false]) {
    const v = north ? -2.22 : span - 6.8,
      hand = north ? -1 : 1
    const rise = north ? 8.45 : 7.42
    for (const edge of [-2.1, 2.1]) beam(edge, 0.63, v - 1.14, 0.098, 1.26, 0.098, silver)
    for (const flight of [0, 1]) {
      const a = flight ? 9.18 : 2,
        b = flight ? 2 : 9.18
      const base = (-flight * rise) / 2,
        z = v + flight * 2.28
      for (let i = 0; i < 23; i++) {
        const t = (i + 0.5) / 23
        beam(hand * (a + (b - a) * t), base - (rise / 2) * t - 0.09, z, 0.326, 0.21, 2.18, 0xbdb8b3)
      }
      for (const edge of [-1.06, 1.06]) {
        const p = (h: number, t: number) => at(hand * (a + (b - a) * t), base - (rise / 2) * t + h, z + edge)
        for (const h of [-0.21, 1.05]) bar(p(h, 0), p(h, 1), h < 0 ? 0.32 : 0.102, silver)
        for (let j = 0; j <= 6; j++) bar(p(0, j / 6), p(1.05, j / 6), 0.06, steel)
      }
    }
    for (const t of [v - 1.06, v + 3.34]) {
      beam(hand * 10.16, 1.05 - rise / 2, t, 1.99, 0.088, 0.088, silver)
      beam(hand * 11.06, 0.52 - rise / 2, t, 0.09, 1.11, 0.09, steel)
    }
    beam(hand * 11.06, 1.05 - rise / 2, v + 1.14, 0.088, 0.088, 4.44, silver)
    beam(hand * 10.06, -rise / 2 - 0.22, v + 1.14, 1.95, 0.44, 4.55, 0xc4bab1)
    beam(hand * 10.06, -rise * 0.78 - 0.28, v + 1.14, 1.03, rise * 0.57, 2.02, 0xb2ada9)
  }
}
