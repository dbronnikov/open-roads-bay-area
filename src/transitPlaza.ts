import type { StationKit } from './railStation'

type Point = [number, number, number]
const mint = 0x91beb1,
  zinc = 0xb5bcc3,
  iron = 0x515961,
  concrete = 0xc2bdb4

// Completed garage viewed from Montague and the station forecourt. Keep
// the v15 deck elevations and footprint, no changes to the parking graph.
export function garageFront({ box, bar, quad }: StationKit) {
  const lit = !location.search.includes('daylight')
  for (const north of [true, false]) {
    const point = (u: number, h: number, inset: number): Point =>
      north ? [95.4 + u, h, -91.1 + inset] : [57.24 + inset, h, -53.3 + u]
    for (let i = 0; i < 5; i++) {
      const y = 16.33 + 3.48 * i
      // The bands float off the concrete at the slab edges. Warm LEDs
      // reflected under the slabs, no light objects or reflection passes.
      for (const level of [1.16, 1.64, 2.12]) {
        if (north && (i === 2 || i === 3)) {
          bar(point(-38, y + level, -0.35), point(-31, y + level, -0.35), 0.083, zinc)
          bar(point(-25.8, y + level, -0.35), point(38, y + level, -0.35), 0.083, zinc)
        } else bar(point(-38, y + level, -0.35), point(38, y + level, -0.35), 0.083, zinc)
      }
      for (let j = 0; j < 10; j++) {
        const u = -34.2 + j * 7.6,
          a = u - 3.42,
          b = u + 3.42
        const top = lit ? (j % 3 === 0 ? 0xc3ae89 : 0xe6c590) : 0x64646b
        const base = lit ? 0x493e41 : 0x393744
        const face = (x: number, h: number) => point(x, y + h, 4.81)
        quad(face(a, 0.54), face(b, 0.54), face(b, 3.23), face(a, 3.23), [base, base, top, top], 1)
        quad(
          face(u - 1.19, 2.85),
          face(u + 1.19, 2.85),
          face(u + 1.19, 2.97),
          face(u - 1.19, 2.97),
          lit ? 0xffeac2 : 0xc9c6bd,
        )
        const sill = point(a, y + 0.88, -0.28)
        box(...sill, 0.095, 1.22, 0.09, zinc)
      }
    }
    for (let j = 0; j < 11; j++) {
      const u = -37.3 + j * 7.46
      box(...point(u, 25.42, 0.23), north ? 0.6 : 0.55, 18.5, north ? 0.55 : 0.6, concrete)
    }
    // Tall shopfront bays behind narrow projecting green sunshades.
    const bay = (u: number, h: number) => point(u, h, -0.23)
    for (let i = -15; i < 15; i++) {
      const a = i * 2.47,
        b = a + 2.47
      if (!north && i > -2 && i < 2) continue
      quad(
        bay(a, 16.33),
        bay(b, 16.33),
        bay(b, 19.45),
        bay(a, 19.45),
        [0x222d34, 0x334040, 0x55717c, 0x364557],
      )
      bar(bay(a, 16.36), bay(a, 19.42), 0.094, zinc)
      bar(bay(a, 18.76), bay(b, 18.76), 0.08, zinc)
    }
    bar(point(-37.5, 19.45, -1.05), point(37.5, 19.45, -1.05), 0.13, mint)
    for (let j = -5; j < 5; j++) {
      const a = j * 7.5,
        b = a + 7.5
      quad(point(a, 19.45, -1.08), point(b, 19.45, -1.08), point(b, 19.45, 0), point(a, 19.45, 0), mint)
    }
  }
  // The completed south face uses horizontal blades over the top
  // floors. The earlier master-plan rendering had a wavy screen here.
  for (let i = 0; i < 5; i++) {
    const y = 17.72 + i * 3.48
    for (let j = 0; j < 3; j++) {
      if (i < 3 && j > 0) continue
      box(95.4, y + j * 0.53, -15.08, 76.1, 0.175, 0.223, j === 0 ? 0xa1adb6 : 0xc9d1d3)
    }
  }
  box(95.4, 19.48, -14.5, 75.82, 0.19, 1.97, mint)
  for (let i = 0; i < 20; i++) {
    const x = 57.52 + i * 3.78
    const p = (dx: number, y: number): Point => [x + dx, y, -15.23]
    quad(p(0, 16.33), p(3.78, 16.33), p(3.78, 19.37), p(0, 19.37), [0x30383e, 0x334048, 0x50737a, 0x3b5157])
    bar(p(0, 16.29), p(0, 19.41), 0.12, zinc)
    bar(p(0, 18.71), p(3.78, 18.71), 0.08, zinc)
  }
  // West lift shaft. Each reflection is shaded from the dark sill toward
  // the top lights. A curved pale green hood rises over the penthouse.
  for (const [x, z, w] of [
    [54.31, -51.68, 6.6],
    [61.61, -90, 9.34],
  ]) {
    for (let i = 0; i < 6; i++) {
      const a = 16.38 + i * 3.76,
        b = a + 3.73
      for (let j = 0; j < 4; j++) {
        const u = z + w * (j / 4 - 0.5),
          v = u + w / 4
        const p = (t: number, h: number): Point => [x, h, t]
        const sky = lit && i % 2 ? 0xffdd99 : 0x80a1b2
        quad(p(u, a), p(v, a), p(v, b), p(u, b), [0x253850, 0x354756, sky, 0x434e64])
      }
      box(x - 0.1, b, z, 0.22, 0.18, w + 0.14, zinc)
    }
    for (let j = 0; j <= 4; j++) box(x - 0.11, 27.7, z + w * (j / 4 - 0.5), 0.18, 22.82, 0.126, zinc)
    for (let j = -3; j < 3; j++) {
      const p = (offset: number, t: number): Point => [
        x + offset,
        40.11 - 0.075 * t * t,
        z + (t * (w + 1.1)) / 6,
      ]
      quad(p(-0.64, j), p(5.89, j), p(5.89, j + 1), p(-0.64, j + 1), mint)
      bar(p(-0.64, j), p(-0.64, j + 1), 0.16, mint)
    }
  }
  // Glazed emergency stair facing the crossing. No invented tenant text.
  for (const x of [64, 125]) {
    for (let i = 0; i < 6; i++) {
      const y = 16.4 + 3.74 * i
      const pane = (u: number, h: number): Point => [x + u, y + h, -94.79]
      quad(
        pane(-2.16, 0),
        pane(2.16, 0),
        pane(2.16, 3.74),
        pane(-2.16, 3.74),
        [0x475e61, 0x3d575b, 0x92afa5, 0x668b87],
      )
      const d = i % 2 ? 1 : -1
      bar(pane(1.94 * d, 0.21), pane(-1.94 * d, 3.47), 0.13, mint)
      box(x, y, -94.86, 4.44, 0.21, 0.23, zinc)
    }
    for (const d of [-1, 0, 1]) box(x + d * 2.17, 27.59, -94.88, 0.105, 22.6, 0.134, mint)
  }
}

// Two continuous barrel-vaulted shelters above the mapped passenger
// islands. A single sweep per island replaces five unrelated flat boxes.
export function islandRoof(
  { quad, bar, box }: StationKit,
  u: number,
  ground: (x: number, t: number) => number,
) {
  const start = -104.27,
    end = -23.27
  const h = ground(u, -62) + 3.37
  const lit = !location.search.includes('daylight')
  const arc = (i: number, t: number): Point => [u + i * 0.665, h + 0.38 - 0.028 * i * i, t]
  for (let i = -4; i < 4; i++) {
    quad(
      arc(i, start),
      arc(i, end),
      arc(i + 1, end),
      arc(i + 1, start),
      [0xb7bec0, 0xc6cdce, 0xe6e5e2, 0xccd1d0][i < 0 ? i + 4 : 3 - i],
    )
    for (const t of [start, end]) bar(arc(i, t), arc(i + 1, t), 0.13, zinc)
  }
  for (const d of [-1, 1]) {
    bar(arc(d * 4, start), arc(d * 4, end), 0.16, zinc)
    box(u + d * 1.45, h - 0.1, (start + end) * 0.5, 0.112, 0.135, end - start, iron)
    for (let i = 0; i < 10; i++) {
      const t = start + (i + 0.5) * (end - start) * 0.1
      const p = (x: number, z: number): Point => [u + d * 1.45 + x, h - 0.176, t + z]
      quad(p(-0.069, -2), p(0.069, -2), p(0.069, 2), p(-0.069, 2), lit ? 0xffedbd : 0xdbe0df)
      bar([u, h - 0.51, t], [u + d * 2.47, h - 0.064, t], 0.109, zinc)
    }
  }
}

// More closely spaced scoring, seat walls and pedestrian-scale lamps
// occupy the existing east plaza only, west of the one-way drop-off road.
export function eastPlaza({ quad, bar, box }: StationKit, ground: (x: number, t: number) => number) {
  const lit = !location.search.includes('daylight')
  for (let t = -94; t < 9; t += 3) {
    const p = (x: number, d: number): Point => [x, ground(x, t + d) + 0.147, t + d]
    const band = (a: number, b: number, c: number) => quad(p(a, 0), p(b, 0), p(b, 0.046), p(a, 0.046), c)
    band(23.9, 27.96, 0x978c86)
    for (const x of [24.63, 27.14]) quad(p(x, 0), p(x + 0.047, 0), p(x + 0.047, 3), p(x, 3), 0x9c918b)
  }
  for (const t of [-83, -67, -51, -6, 6]) {
    const h = ground(25.65, t)
    box(25.65, h + 0.29, t, 0.84, 0.43, 4.22, 0x93867a)
    box(25.65, h + 0.532, t, 0.96, 0.13, 4.39, 0xd5cabc)
    const z = t - 2.74
    box(25.65, h + 2.75, z, 0.109, 5.46, 0.11, iron)
    bar([25.65, h + 5.34, z], [26.56, h + 5.57, z], 0.103, zinc)
    box(26.76, h + 5.57, z, 0.86, 0.108, 0.37, iron)
    const p = (x: number, d: number): Point => [26.76 + x, h + 5.51, z + d]
    quad(p(-0.4, -0.17), p(0.4, -0.17), p(0.4, 0.17), p(-0.4, 0.17), lit ? 0xffe6ae : 0xe0e3df)
  }
}
