import { Color, ShapeUtils, Vector2 } from 'three'
import type { Batches } from './batch'
import type { Flat } from './ground'
import type { Lot, Terrain } from './map'
import type { Vertex } from './roof'

type Surface = {
  tri(a: Vertex, b: Vertex, c: Vertex, color: Color): void
  quad(a: Vertex, b: Vertex, c: Vertex, d: Vertex, color: Color, top?: Color): void
}
type Point = [number, number]

// 777 Bellew. OSM w41949312, 2020 USGS Santa Clara 14759775.
// u follows the long back wall, v points out to the Bellew access.
// Heights relative to the game's ground datum. The 42 m return is
// on the plant room, not on the angled two-storey wing.
export function bellewHotel(
  batch: Batches,
  map: Terrain,
  lot: Lot,
  shell: Surface,
  glass: Surface,
  decor: Flat,
  foot: number,
) {
  const angle = 0.4399,
    c = Math.cos(angle),
    s = Math.sin(angle)
  const [x, z] = lot.ring[0],
    base = lot.base!
  const pos = (u: number, v: number): Point => [x + u * c + v * s, z - u * s + v * c]
  const at = (u: number, v: number, h: number): Vertex => [x + u * c + v * s, base + h, z - u * s + v * c]
  const add = batch.frame(x, base, z, angle)
  const concrete = new Color('#dbcbb9'),
    wall = new Color('#ad998b'),
    toe = new Color('#645760')
  const bronze = new Color('#494351'),
    coping = new Color('#f5e3c8')
  const grey = new Color(lot.rgb)
  const tower: Point[] = [
    [0, 0],
    [65.62, 0],
    [70.14, 4.83],
    [70.03, 10.88],
    [65.58, 10.94],
    [65.52, 18.08],
    [0, 18.08],
    [-4.61, 13.6],
    [-5.1, 7.68],
    [0, 7.63],
  ]
  const wing: Point[] = [
    [18.41, 18.08],
    [65.52, 18.08],
    [65.4, 32.95],
    [61.95, 36.83],
    [37.29, 36.94],
  ]
  // Fold the continuous glazing around the clipped tower corners. Light
  // and blinds are an artistic treatment. The repeated solid returns on
  // the south wall have a measured vertical pitch of about 2.59 m.
  const dusk = ['#687e91', '#758da3', '#8699ae', '#52687b', '#637b95'].map((k) => new Color(k))
  const sky = new Color('#345471'),
    horizon = new Color('#c49889')
  const lamp = new Color('#fbd39b'),
    amber = new Color('#bd825e')
  function volume(ring: Point[], high: boolean) {
    const roof = high ? 36.5 : 10.26,
      parapet = high ? 39.28 : 11.33
    for (const [a, b, d] of ShapeUtils.triangulateShape(
      ring.map(([u, v]) => new Vector2(u, v)),
      [],
    )) {
      shell.tri(at(...ring[d], roof), at(...ring[b], roof), at(...ring[a], roof), grey)
    }
    ring.forEach(([u, v], i) => {
      if (!high && i === 0) return
      const [q, r] = ring[(i + 1) % ring.length]
      const w = Math.hypot(q - u, r - v),
        dx = (q - u) / w,
        dz = (r - v) / w
      const point = (l: number, h: number, out: number) => at(u + l * dx + out * dz, v + l * dz - out * dx, h)
      function panel(
        target: Surface,
        l: number,
        end: number,
        bottom: number,
        top: number,
        out: number,
        color: Color,
        tint = color,
      ) {
        target.quad(
          point(end, bottom, out),
          point(l, bottom, out),
          point(l, top, out),
          point(end, top, out),
          color,
          tint,
        )
      }
      const front = high && i === 5
      const crown = !high && i === 4 ? 12.1 : parapet
      panel(shell, 0, w, foot - base, crown, 0, toe, concrete)
      panel(shell, 0, w, roof, crown, -0.28, wall)
      shell.quad(point(0, crown, 0), point(w, crown, 0), point(w, crown, -0.28), point(0, crown, -0.28), coping)
      panel(shell, 0, w, crown - 0.19, crown, 0.035, coping)
      panel(shell, 0, w, crown - 0.29, crown - 0.19, 0.03, bronze)
      if (!high) {
        panel(shell, 0, w, 6.09, 6.38, 0.08, concrete)
        panel(shell, 0, w, 9.72, 10.05, 0.09, coping)
      }
      // Preserve the separate v18 shopfront on the east end.
      const band = (l: number, end: number, low: number, top: number, row: number) => {
        const n = Math.max(2, Math.round((end - l) / 1.7))
        const pitch = (end - l) / n
        panel(shell, l, end, low - 0.08, top + 0.08, 0.045, bronze)
        panel(shell, l, end, low - 0.14, low - 0.08, 0.085, coping)
        for (let j = 0; j < n; j++) {
          const k = Math.floor(j / 2)
          const key = (k * 53 + row * 29 + k * row * 7 + i * 61) % 97
          const lit = key < 14 || (row < 2 && key < 40)
          const left = l + j * pitch + 0.032,
            right = l + (j + 1) * pitch - 0.032
          const tint = dusk[(k + i + row) % 5]
          const shade = lit ? amber : tint.clone().lerp(horizon, Math.max(0, 0.42 - 0.05 * row))
          panel(glass, left, right, low, top, 0.076, shade, lit ? lamp : sky)
          if (key % 7 === 1) panel(glass, left, right, top - 0.38, top, 0.095, lit ? lamp : tint)
          if (!high) {
            panel(shell, left, right, top - 0.68, top - 0.6, 0.11, bronze)
            panel(shell, left, right, low + 0.31, low + 0.37, 0.11, bronze)
          }
        }
      }
      if (high) {
        for (let row = 0; row < 10; row++) {
          const sill = 10.49 + row * 2.59
          band(0.08, w - 0.08, sill, sill + 1.94, row + 2)
        }
        if (front) {
          band(w - 18.3, w - 0.16, 4.5, 7.14, 1)
          band(w - 18.3, w - 0.16, 7.98, 9.67, 2)
        } else if (w > 5) {
          band(0.18, w - 0.18, 1.03, 3.54, 0)
          band(0.18, w - 0.18, 4.56, 7.28, 1)
          band(0.18, w - 0.18, 7.97, 9.67, 2)
        }
      } else if (i >= 3) {
        band(0.34, w - 0.34, 0.63, 4.38, 0)
        band(0.34, w - 0.34, 6.59, 9.46, 1)
        const bays = Math.round(w / 5.4)
        for (let j = 0; j <= bays; j++) {
          const dist = 0.37 + ((w - 0.74) * j) / bays
          add('box', u + dx * dist, 4.79, v + dz * dist, 0.54, 10.18, 0.65, '#ddcbb6', -Math.atan2(dz, dx))
        }
      }
    })
  }
  volume(tower, true)
  volume(wing, false)
  // Raised L-shaped plant room and solid vertical interruption in the ribbons.
  add('box', 37.42, 38.92, 13.67, 20.52, 5.18, 6.49, '#b4a497')
  add('box', 43.56, 38.95, 6.83, 7.94, 5.26, 7.34, '#a08f8b')
  add('box', 30.8, 26.05, 18.17, 7.84, 32.44, 1.26, '#dac7b0')
  for (const u of [27.19, 34.41]) add('box', u, 25.79, 18.82, 0.24, 32, 0.31, '#f3dcc4')
  add('box', 30.8, 42.09, 18.23, 8.12, 0.31, 1.53, '#fae4c9')
  add('box', 54.18, 38.36, 13.29, 8.62, 3.87, 3.58, '#958783')

  // Low glazed frontage at the head of the existing access. Its precise
  // divisions, soffit projection and warm interior are estimates.
  const edge = (u: number, h: number) => at(u, 18.25, h)
  const reflections = [sky, horizon, amber, wall, bronze, lamp, lamp, bronze, wall, amber, horizon, sky]
  add('box', 9.19, 1.68, 18.11, 18.38, 4.27, 0.21, '#302f3a')
  for (let j = 0; j < 12; j++) {
    const left = 0.25 + j * 1.5,
      right = left + 1.42
    const door = j === 5 || j === 6
    const lo = door ? -0.09 : 0.32
    glass.quad(
      edge(left, lo),
      edge(right, lo),
      edge(right, 3.66),
      edge(left, 3.66),
      door ? sky : bronze,
      reflections[j],
    )
    add('box', left - 0.04, 1.86, 18.31, 0.075, 3.69, 0.13, '#54454a')
    add('box', left + 0.71, 2.81, 18.31, 1.46, 0.093, 0.12, '#372f39')
    if (door) {
      add('box', j === 5 ? 8.98 : 9.45, 1.2, 18.42, 0.072, 0.89, 0.08, '#dfb885')
      add('box', left + 0.71, 0.09, 18.32, 1.44, 0.22, 0.09, '#817476')
    } else {
      add('box', left + 0.71, 3.23, 18.29, 0.97, 0.06, 0.05, '#ffe1a1', 0, true)
      add('box', left + 0.71, 0.1, 18.28, 1.53, 0.52, 0.27, '#7b6b62')
      add('box', left + 0.71, 0.36, 18.38, 1.53, 0.083, 0.24, '#bdaca2')
    }
  }
  add('box', 9.21, 2.78, 18.39, 3.32, 0.26, 0.29, '#4e4141')
  add('box', 9.21, 2.72, 18.54, 3.06, 0.043, 0.05, '#e0c198', 0, true)
  for (const u of [0.15, 4.71, 13.71, 18.18]) {
    add('box', u, 1.78, 18.18, 0.52, 4.52, 0.94, '#deccb6')
    add('box', u, 0.3, 18.23, 0.62, 1.16, 1.02, '#826d69')
    add('box', u, 2.13, 18.7, 0.19, 0.68, 0.14, '#ffdfa3', 0, true)
    decor.lights.push([...pos(u, 18.84), 2.9])
  }
  add('box', 9.18, 3.81, 18.65, 18.61, 0.23, 1.5, '#534b4e')
  add('box', 9.18, 4.07, 19.31, 18.65, 0.43, 0.35, '#dfc9ad')
  add('box', 9.18, 3.82, 19.49, 18.68, 0.09, 0.08, '#f4b66f', 0, true)
  driveway()

  function driveway() {
    // Follow the grade through the flared approach. Keep the cross aisle
    // open and the two v18 rows on either side of it intact.
    const ground = (u: number, v: number, lift: number): Vertex => {
      const [x, z] = pos(u, v)
      return [x, map.height(x, z) + lift, z]
    }
    const joint = new Color('#807378'),
      slab = new Color('#a59791')
    function strip(
      l: number,
      r: number,
      endL: number,
      endR: number,
      v: number,
      end: number,
      level: number,
      tint: Color,
    ) {
      const rows = Math.ceil((end - v) / 1.35),
        cols = Math.ceil((r - l) / 1.4)
      function p(i: number, j: number) {
        const left = l + ((endL - l) * j) / rows,
          right = r + ((endR - r) * j) / rows
        return ground(left + ((right - left) * i) / cols, v + ((end - v) * j) / rows, level)
      }
      // Close the exposed edges down to grade. The inset bands and
      // expansion joints lie on top of their base and need no skirt.
      function skirt(a: Vertex, b: Vertex) {
        const down = ([x, y, z]: Vertex): Vertex => [x, y - level - 0.08, z]
        shell.quad(down(a), down(b), b, a, toe, tint)
      }
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < cols; i++) {
          const a = p(i, j),
            b = p(i, j + 1),
            d = p(i + 1, j + 1),
            e = p(i + 1, j)
          const top = tint === slab && v < 20 && j === 0 ? wall : tint
          shell.quad(a, b, d, e, top)
          if (tint !== slab && tint !== concrete) continue
          if (i === 0) skirt(a, b)
          if (i === cols - 1) skirt(d, e)
          if (j === 0 && v !== 36.4) skirt(e, a)
          if (j === rows - 1 && end !== 36.4) skirt(b, d)
        }
    }
    strip(2.35, 16.91, 2.35, 20.24, 18.15, 36.4, 0.045, slab)
    strip(2.35, 20.24, 6.11, 13.31, 36.4, 40.26, 0.045, slab)
    strip(7.31, 11.06, 7.31, 11.06, 18.36, 19.66, 0.079, bronze)
    for (const v of [21.4, 24.7, 28, 31.3, 34.6]) {
      const end = 16.86 + (3.33 * (v - 18.15)) / (36.4 - 18.15)
      strip(2.4, end, 2.4, end, v, v + 0.072, 0.064, joint)
    }
    strip(3.08, 3.32, 3.08, 3.32, 18.8, 36.4, 0.064, wall)
    strip(16.19, 16.43, 19.4, 19.64, 18.8, 36.4, 0.064, wall)
    // Trimmed beds and foliage at the two shoulders of the curb cut.
    // Nothing here registers a driveway, changes a stall, or adds a block.
    function bed(u: number, start: number, count: number, scale: number) {
      const end = start + count * 1.38
      strip(u - 1.13, u + 1.13, u - 1.13, u + 1.13, start, end, 0.069, concrete)
      strip(u - 0.92, u + 0.92, u - 0.92, u + 0.92, start + 0.15, end - 0.15, 0.11, toe)
      for (let i = 0; i < count; i++) {
        const v = start + 0.69 + i * 1.38
        const [px, py, pz] = ground(u, v, 0.08)
        batch.shape(
          i % 2 ? 'shrub1' : 'shrub0',
          px,
          py,
          pz,
          2.08,
          scale * (1 + 0.09 * Math.sin(i * 1.7)),
          2.09,
          i % 3 ? '#c5d389' : '#eef293',
          angle + i,
        )
        decor.shadows.push([px, pz, 1.33])
      }
    }
    bed(1.16, 19.76, 13, 1.39)
    bed(21.45, 26.18, 8, 1.63)
    bed(2.1, 59.2, 5, 1.15)
    bed(17.3, 59.2, 5, 1.23)
  }
}
