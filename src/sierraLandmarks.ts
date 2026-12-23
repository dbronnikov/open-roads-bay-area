// Sierra Road / Sierra Vista.
// The two driveways and bays share their footprint with the parking layer.
import { angle, lot, occupied, pavement, rows, type Pair } from './sierraParking.ts'
import type { Flat } from './ground.ts'
import { parkedCar } from './parkingProps.ts'
import type { Batches } from './batch.ts'
import { bucket, type Terrain } from './map.ts'

const c = Math.cos(angle), s = Math.sin(angle)
const summitCell = bucket(7361, 2928),
  westCell = bucket(7237, 2928)
const benches: Pair[] = [
  [7326.65, 2950.36],
  [7329.25, 2951.28],
  [7366.94, 2961.39],
  [7369.71, 2961.89],
]
const enclosure: Pair[] = [
  [7236.52, 2927.65],
  [7240.1, 2955.31],
  [7261.12, 2952.61],
  [7257.55, 2924.95],
]
// OSM gate node, location, angle perpendicular to the intersecting way.
// No geometry for the side roads is included. Omit gates within 7 m of the
// road center. Width, hardware style and finish are illustrative.
const gates = [
  [926024542, 8893.84, 2536.74, -2.64936],
  [1485421928, 8877.17, 2535.26, 2.34003],
  [6979693983, 5680.19, 2504.02, -2.84459],
  [7128451115, 9265.69, 2098.59, -3.00442],
  [7742235024, 6490.6, 322.36, 1.78356],
  [7742235033, 6458.15, 314.81, 0.08494],
  [7759770891, 8046.86, 741.91, -3.01169],
  [7933861221, 5759.61, -268.37, -1.36478],
  [8416954811, 9239.45, 2407.84, -2.7557],
  [8898153152, 6325.08, 236.95, -1.75442],
]
const gateCells = new Set(gates.map(([, x, z]) => bucket(x, z)))
const railRuns = [
  [0, 8],
  [9, 41],
  [42, 51],
  [53, 60],
  [66, 72],
]
export function sierraClear(x: number, z: number, radius = 0) {
  if (x < 5660 - radius || x > 9290 + radius) return false
  if (z > 2670 - radius && z < 3010 + radius) {
    if (x > 7189 - radius && x < 7265 + radius && z > 2893 - radius && z < 2959 + radius) return true
    if (Math.abs(x - 6687) < 13 + radius && Math.abs(z - 2713) < 13 + radius) return true
    const u = (x - 7324.09) * c + (z - 2947.42) * s,
      v = -(x - 7324.09) * s + (z - 2947.42) * c
    if (u > -20 - radius && u < 82 + radius && v > -31 - radius && v < 7 + radius) return true
    if (u > 24 - radius && u < 47 + radius && v > -53 - radius && v < -29 + radius) return true
    if (u > 65 - radius && u < 103 + radius && v > 3 - radius && v < 27 + radius) return true
  }
  for (let i = 0; i < gates.length; i++) {
    const gate = gates[i]
    if (Math.abs(x - gate[1]) < 3 + radius && Math.abs(z - gate[2]) < 3 + radius) return true
  }
  return false
}

// Use the same canvas for all terrain LODs and the 40 m detail patch. Road
// paint goes on top, including at the two mouths of OSM way 309845049.
export function paintSierraLandmarks(g: CanvasRenderingContext2D, x: number, z: number, size: number) {
  if (x > 7432 || x + size < 6668 || z > 3007 || z + size < 2696) return
  const near = (x1: number, z1: number, x2: number, z2: number) =>
    x < x2 && z < z2 && x + size > x1 && z + size > z1
  g.save()
  g.lineJoin = 'round'
  g.lineCap = 'round'
  if (near(6668, 2696, 6705, 2730)) {
    // Forward (SE) side of passing place 13339712691. No parking markings.
    g.beginPath()
    g.moveTo(6677.75, 2708)
    g.bezierCurveTo(6680.58, 2715.39, 6685, 2719.45, 6695.35, 2724.32)
    g.lineTo(6687.25, 2712.32)
    g.fillStyle = '#817163'
    g.fill()
  }
  if (near(7190, 2890, 7236, 2935)) {
    // Unstriped fan of compacted ground visible west of the enclosure.
    g.beginPath()
    g.moveTo(7191, 2906)
    g.bezierCurveTo(7195, 2918, 7206, 2930, 7229, 2928)
    g.lineTo(7229, 2899)
    g.quadraticCurveTo(7205, 2901, 7191, 2906)
    g.fillStyle = '#91816c'
    g.fill()
    g.strokeStyle = '#89765f'
    g.lineWidth = 1.2
    g.stroke()
  }
  if (near(7300, 2890, 7432, 3007)) {
    const path = (pts: Pair[], width: number, color: string) => {
      g.beginPath()
      for (const p of pts) g.lineTo(...p)
      g.lineWidth = width
      g.strokeStyle = color
      g.stroke()
    }
    // Footpath tips are truncated. No vehicle connection into the preserve.
    path(
      [
        [7363, 2925],
        [7364.84, 2921.36],
        [7366.01, 2918.59],
        [7369.66, 2914.73],
        [7377.49, 2908.52],
      ],
      2.25,
      '#867866',
    )
    path(
      [
        [7387.11, 2974.72],
        [7390.23, 2979.39],
        [7413.28, 2993.09],
        [7424.02, 2999.74],
      ],
      1.7,
      '#91785e',
    )
    path(
      [
        [7403, 2946.7],
        [7398.57, 2954.41],
        [7401.2, 2959.75],
        [7400.15, 2964.18],
        [7387.11, 2974.72],
      ],
      1.8,
      '#887962',
    )
    g.translate(7324.09, 2947.42)
    g.rotate(angle)
    path(
      [
        [-1, 1.7],
        [71.2, 1.7],
        [74, -1],
        [77, -4],
      ],
      4.1,
      '#857a71',
    )
    path(
      [
        [-0.1, 3.8],
        [71.4, 3.8],
      ],
      0.22,
      '#665548',
    )
    g.beginPath()
    g.moveTo(...pavement[0])
    for (let j = 1; j < pavement.length; j++) g.lineTo(...pavement[j])
    g.closePath()
    g.strokeStyle = '#6a625c'
    g.lineWidth = 0.72
    g.stroke()
    g.fillStyle = '#585965'
    g.fill()
    for (const { first, edge, count, pitch, side } of rows) {
      for (let i = 0; i <= count; i++) {
        const u = first + i * pitch
        path(
          [
            [u, edge],
            [u - 3, edge - side * 5.2],
          ],
          0.128,
          '#d1c8b8',
        )
        if (i < count)
          path(
            [
              [u + 0.51, edge - side * 0.49],
              [u + 2.14, edge - side * 1.43],
            ],
            0.25,
            '#393b49',
          )
      }
    }
    path(
      [
        [0, 0.08],
        [72, 0.08],
      ],
      0.21,
      '#aaa194',
    )
    for (const [a, b] of railRuns)
      path(
        [
          [a, 4.1],
          [b, 4.1],
        ],
        0.38,
        '#63594c',
      )
  }
  g.restore()
}

export function sierraLandmarks(
  batch: Batches,
  map: Terrain,
  key: number,
  decor: Flat,
  block: (x: number, z: number, w: number, d: number, yaw: number) => void = () => {},
) {
  if (key !== summitCell && key !== westCell && !gateCells.has(key)) return
  const here = (p: Pair, h: number) => [p[0], map.height(...p) + h, p[1]]
  const post = (p: Pair, h: number, w: number, color: string, round = false) =>
    batch.shape(
      round ? 'cylinder' : 'box',
      p[0],
      map.height(...p) + h / 2 - 0.12,
      p[1],
      w,
      h + 0.24,
      w,
      color,
      -angle,
    )
  const rail = (a: Pair, b: Pair, h: number, w: number, color: string) =>
    batch.beam(here(a, h), here(b, h), w, color, 'box')
  const relative =
    (x: number, z: number, r: number) =>
    (a: number, b: number = 0): Pair => [
      x + Math.cos(r) * a - Math.sin(r) * b,
      z + Math.sin(r) * a + Math.cos(r) * b,
    ]
  const green = '#305748',
    iron = '#43434a'
  function gate(x: number, z: number, r: number, half: number, color: string, open = false) {
    const at = relative(x, z, r)
    const a = at(-half),
      b = at(half),
      end = open ? at(-half, -2 * half) : b
    post(a, 1.36, 0.125, color, true)
    post(b, 1.34, 0.125, color, true)
    for (const h of [0.21, 0.48, 0.76, 1.04, 1.27]) rail(a, end, h, 0.053, color)
    if (open) post(end, 1.27, 0.062, color)
    else batch.beam(here(a, 0.21), here(end, 1.27), 0.046, color, 'box')
  }
  for (const [, x, z, r] of gates) if (key === bucket(x, z)) gate(x, z, r, 1.65, '#76665a')
  if (key === westCell) {
    // OSM 309845532. Fine mesh reads as thin silver strands at vehicle scale.
    for (let j = 0; j < 4; ++j) {
      const [x, z] = enclosure[j],
        [u, v] = enclosure[(j + 1) % 4]
      const n = Math.ceil(Math.hypot(u - x, v - z) / 2.85)
      const at = (t: number): Pair => [x + ((u - x) * t) / n, z + ((v - z) * t) / n]
      for (let i = 0; i < n; i++) {
        const a = at(i),
          b = at(i + 1)
        post(a, 1.56, 0.072, '#66716f')
        rail(a, b, 1.5, 0.048, '#929893')
        for (const h of [0.28, 0.65, 1.02]) rail(a, b, h, 0.019, '#787c74')
        batch.beam(here(a, 0.1), here(b, 1.45), 0.015, '#818880', 'box')
        batch.beam(here(b, 0.1), here(a, 1.45), 0.015, '#818880', 'box')
      }
    }
  }
  if (key !== summitCell) return
  // A few occupied bays as in the aerial. Paint, occupancy and vehicle
  // models are illustrative. The existing renderer also follows the grade.
  for (const [row, index, seed] of occupied) {
    const { first, edge, pitch, side } = rows[row]
    const [x, z] = lot(first + (index + 0.5) * pitch - 1.52, edge - side * 2.65)
    const yaw = angle + (side === 1 ? 5 : 1) * Math.PI / 6
    const model = parkedCar(batch, map, decor, x, z, yaw, seed)
    block(x, z, model.halfWidth * 2, model.end * 2, -yaw)
  }
  // Concrete wheel stops parallel to the bumpers of angled stalls.
  for (const { first, edge, count, pitch, side } of rows) {
    for (let i = 0; i < count; i++) {
      const u = first + i * pitch
      rail(lot(u + 0.45, edge - side * 0.52), lot(u + 2.09, edge - side * 1.46), 0.065, 0.16, '#c4bdb3')
    }
  }
  for (let i = 0; i < 24; i++) rail(lot(i * 3, 0), lot(i * 3 + 3, 0), 0.045, 0.16, '#999083')
  // The visible curb stops cars before the gravel overlook. A wheel stop
  // sits below the bumper, so it is not a wall across the parking bay.
  block(...lot(36, 0), 72, 0.16, -angle)
  // The documented low rail is behind the valley-side gravel walk.
  for (const [a, b] of railRuns) {
    block(...lot((a + b) / 2, 4.05), b - a, 0.19, -angle)
    const divisions = Math.ceil((b - a) / 2.9)
    let prev = lot(a, 4.05)
    post(prev, 0.74, 0.19, '#715344')
    for (let i = 1; i <= divisions; i++) {
      const p = lot(a + ((b - a) * i) / divisions, 4.05)
      post(p, 0.74, 0.19, '#715344')
      rail(prev, p, 0.52, 0.14, '#a57e5d')
      prev = p
    }
  }
  for (const [x, z] of benches) {
    block(x, z, 1.98, 0.56, -angle)
    const frame = batch.frame(x, map.height(x, z), z, -angle)
    for (const k of [-0.69, 0.69]) {
      frame('box', k, 0.17, 0, 0.1, 0.58, 0.36, iron)
      frame('box', k, 0.63, -0.19, 0.065, 0.59, 0.065, iron)
    }
    for (const d of [-0.16, 0, 0.16]) frame('box', 0, 0.47, d, 1.98, 0.085, 0.14, '#b78961')
    for (const h of [0.68, 0.86]) frame('box', 0, h, -0.245, 1.98, 0.145, 0.067, '#9c7152')
  }
  // Two waste streams and a freestanding information case. Flat colored
  // inserts replace all print, logos and map artwork.
  for (const [i, color] of [iron, '#265596'].entries()) {
    const [x, z] = lot(53 + i * 0.91, 3.25)
    block(x, z, 0.68, 0.68, -angle)
    const frame = batch.frame(x, map.height(x, z), z, -angle)
    frame('cylinder', 0, 0.42, 0, 0.68, 0.91, 0.68, color)
    frame('cylinder', 0, 0.9, 0, 0.72, 0.08, 0.72, color)
    frame('cylinder', 0, 0.937, 0, 0.38, 0.02, 0.38, '#252734')
    for (const p of [-0.17, 0.17]) frame('box', p, 1.02, 0, 0.025, 0.17, 0.025, color)
    frame('cylinder', 0, 1.12, 0, 0.52, 0.06, 0.52, color)
  }
  block(7384.6, 2966.26, 1.84, 0.22, -angle)
  const kiosk = batch.frame(7384.6, map.height(7384.6, 2966.26), 2966.26, -angle)
  for (const x of [-0.78, 0.78]) kiosk('box', x, 1, 0, 0.108, 2.42, 0.115, '#60493b')
  kiosk('box', 0, 1.57, 0, 1.84, 1.16, 0.1, '#59483f')
  kiosk('box', 0, 2.21, 0, 2.06, 0.115, 0.42, '#483732')
  kiosk('box', 0.1, 1.74, -0.06, 1.03, 0.68, 0.026, '#93ab9d')
  for (const x of [-0.64, -0.21, 0.21, 0.64]) kiosk('box', x, 1.225, -0.07, 0.36, 0.28, 0.028, '#d2c8b0')

  // Mapped trail gates and grate. The OSA survey shows the swing leaf open
  // during visiting hours. Neither gate is on the vehicle carriageway.
  gate(7364.84, 2921.36, 0.35, 0.88, green, true)
  gate(7413.28, 2993.09, -1.03, 0.95, green)
  const grid = relative(7369.66, 2914.73, 0.728)
  for (const t of [-1.21, 1.21]) {
    post(grid(t), 1.29, 0.094, green, true)
    batch.beam(here(grid(t), 1.12), here(grid(t * 1.45), 0), 0.058, green, 'box')
  }
  for (let i = -6; i <= 6; i++) rail(grid(-1, i * 0.145), grid(1, i * 0.145), 0.053, 0.087, '#8f5d42')
  for (const t of [-1, -0.32, 0.32, 1]) rail(grid(t, -0.91), grid(t, 0.91), 0.064, 0.069, iron)
  for (const t of [-0.21, -0.07, 0.07, 0.21]) rail(grid(t, -0.91), grid(t, 0.91), 0.071, 0.133, '#666765')
}
