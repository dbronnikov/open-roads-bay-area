import * as T from 'three'
import { plant, type Props } from './props'

type Point = (u: number, v: number) => [number, number]
type Vertex = [number, number, number]

// East-facing shops of 550367729. The flat fitted roof ends at 4.76 m.
// Keep all its existing glazing, doors and collisions. Add the missing
// upper silhouette from the higher returns along the front of the strip.
export function crescentFront(p: Props, point: Point, yaw: number) {
  const { batch, decor } = p
  const base = 9.3, stucco = '#d3af89', sand = '#f3d7ac', shadow = '#795550'
  function frame(u: number, v: number, ground = base) {
    const [x, z] = point(u, v)
    return batch.frame(x, ground, z, yaw)
  }
  const pts: number[] = [], colors: number[] = []
  const color = new T.Color()
  function quad(a: Vertex, b: Vertex, c: Vertex, d: Vertex, tint: number) {
    color.setHex(tint)
    for (const v of [a, b, c, a, c, d]) {
      pts.push(...v)
      colors.push(color.r, color.g, color.b)
    }
  }

  // A continuous cornice with inset stucco panels ties the individual
  // suites together. Valances and undersides stay above the display glass.
  for (let i = 0; i < 16; i++) {
    const v = 15.69 + i * 9.74
    const add = frame(-53.91 - i * 0.015, v)
    const h = [5.96, 6.38, 6.05, 6.22][i % 4]
    add('box', 0.25, (h + 3.2) / 2, 0, 0.68, h - 3.2, 9.74, stucco)
    add('box', 0.26, h - 0.19, 0, 0.93, 0.23, 9.75, sand)
    add('box', 0.24, h, 0, 1.08, 0.17, 9.77, shadow)
    add('box', 0.64, 4.73, -4.79, 0.28, 2.65, 0.52, sand)
    add('box', 0.92, 3.35, 0, 1.26, 0.13, 9.65, shadow)
    if (i !== 0 && i !== 15) {
      add('box', 1.73, 3.21, 0, 0.21, 0.42, 8.87, '#35313b')
      add('box', 1.86, 3.04, 0, 0.08, 0.05, 8.87, '#b39a80')
    }
  }

  // Hipped ends of the deeper restaurant pavilion and the two towers.
  // Individual eave courses step down toward the street.
  function hip(u: number, v: number, w: number, d: number, low: number, high: number, inset: number) {
    const edge = (t: number, i: number): Vertex => [
      u + (w / 2 - inset * t) * (i === 0 || i === 3 ? -1 : 1),
      low + (high - low) * t,
      v + (d / 2 - Math.min(w, d) * 0.5 * t) * (i < 2 ? -1 : 1),
    ]
    for (let j = 0; j < 4; j++) {
      const k = (j + 1) % 4
      for (let i = 0; i < 8; i++) {
        const a = i / 8, b = (i + 1) / 8
        quad(edge(a, j), edge(a, k), edge(b, k), edge(b, j), i % 2 ? 0x9d6251 : 0xa66c53)
      }
    }
  }
  for (const [u, v, w, d, h, rise, inset] of [
    [-57.52, 13.97, 8.6, 8.5, 6.78, 1.49, 4.24],
    [-58.91, 68.94, 17.46, 15.62, 6.19, 3.03, 7.76],
    [-55.5, 88.93, 9.64, 9.46, 8.31, 1.83, 0.03],
    [-54.6, 100, 7.4, 12.3, 6.15, 1.38, 3.7],
  ]) {
    const add = frame(u, v)
    // Lift the projecting bays clear of the shop-side access aisle.
    const sill = u + w / 2 > -51.5 ? 4.24 : 3.2
    add('box', 0, (h + sill) / 2, 0, w - 1.04, h - sill, d - 0.83, stucco)
    add('box', 0, sill + 0.09, 0, w - 0.73, 0.17, d - 0.52, shadow)
    add('box', 0, h - 0.38, 0, w - 0.62, 0.21, d - 0.49, sand)
    add('box', 0, h - 0.09, 0, w, 0.21, d, shadow)
    for (const sign of [-1, 1]) {
      add('box', w / 2 - 0.46, (h + sill) / 2, sign * (d / 2 - 0.76), 0.42, h - sill - 0.19, 0.49, sand)
      add('box', w / 2 - 0.88, sill - 0.02, sign * d * 0.27, 0.28, 0.055, 0.88, '#ffd6a0', 0, true)
    }
    decor.lights.push([...point(u + w / 2, v), 5.5])
    hip(u, v, w, d, h, h + rise, inset)
  }

  // The circular cap at the Sunnyhills end is visible over the parking
  // rows. Model the drum and conical pitches separately from its fascia.
  const u = -57.54, v = 162.42
  const radial = (r: number, h: number, j: number): Vertex => [
    u + r * Math.cos(j * Math.PI / 16), h, v + r * Math.sin(j * Math.PI / 16),
  ]
  const rings = [[5.1, 3.37, 0x865952], [5.1, 3.57, 0xd3ae8b], [5.1, 6.44, 0xf3d3a2],
    [5.12, 6.57, 0xb58668], [5.12, 6.93, 0x6d4841], [5.55, 7.09, 0xc08767],
    [5.56, 7.23, 0xb57257], [0.15, 9.18, 0xb57257]]
  for (let j = 0; j < 32; j++) {
    for (let i = 1; i < rings.length; i++) {
      const [r, h, tint] = rings[i - 1], [a, b] = rings[i]
      quad(radial(r, h, j), radial(r, h, j + 1), radial(a, b, j + 1), radial(a, b, j),
        i === 7 && j % 2 ? 0xad664e : tint)
    }
  }
  frame(u, v)('cylinder', 0, 9.17, 0, 0.39, 0.18, 0.39, shadow)

  // City Square outparcels 315255691 and 315255692. The fitted west
  // slopes are already in the game. Wrap the visible faces with tile
  // courses and the pale stucco return below the eave.
  for (const [x, start, end, y, roof] of [[21.35, 135.28, 162.31, 10.11, 4.22],
    [30.84, 43.38, 63.65, 10.49, 4.28]]) {
    const add = frame(x, (start + end) / 2, y)
    // The north building fronts an aisle that reaches the footprint.
    if (start > 100) {
      add('box', -0.14, 3.58, 0, 0.48, 1.24, end - start, '#d7c7b0')
      add('box', -0.23, 3.05, 0, 0.64, 0.16, end - start, '#fff1cc')
    }
    add('box', -0.38, roof - 0.12, 0, 0.88, 0.28, end - start + 1.26, '#915c48')
    const slope = (i: number, side: number): Vertex => [x - 0.81 + i * 0.492,
      y - base + roof + i * 0.238, side < 0 ? start - 0.64 + i * 0.41 : end + 0.64 - i * 0.41]
    for (let i = 0; i < 10; i++)
      quad(slope(i, -1), slope(i + 1, -1), slope(i + 1, 1), slope(i, 1), i % 2 ? 0xb17250 : 0xa96b50)
  }

  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pts, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.computeVertexNormals()
  const mesh = new T.Mesh(geo, batch.parts.get('oak0')!.mat)
  const [x, z] = point(0, 0)
  mesh.position.set(x, base, z)
  mesh.rotation.y = yaw
  batch.attach(mesh)

  // Keep the palms on the building side of the existing parking rows.
  for (const [a, b, h] of [[-42.1, 9.2, 15.1], [-39.65, 9.1, 14.7],
    [-42.05, 86.8, 15.4], [-39.36, 86.9, 16]]) {
    plant(p, [...point(a, b), h, 3.95, 'queen'])
    const [x, z] = point(a, b)
    const add = frame(a, b, p.map.height(x, z))
    add('box', 0, -0.07, 0, 1.59, 0.38, 1.69, '#b7aa95')
    add('box', 0, 0.12, 0, 1.34, 0.036, 1.43, '#655042')
  }
}
