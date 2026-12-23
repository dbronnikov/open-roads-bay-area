import type { Batches } from './batch'
import type { Lot } from './map'

type XY = [number, number]
const wood = '#523934',
  cream = '#efdfbf',
  shadow = '#342d37',
  brass = '#d6ad6e'
const green = '#27615a',
  aluminum = '#b7b1a3'

// City historical inventory 50 and 52. Keep the surveyed roof and wall
// contacts. Fall back to normal infill if the footprint or suite changes.
export function serraSite(lot: Lot) {
  const id = lot.osmId
  if (id !== 345175223 && id !== 1151394960) return
  const ring = lot.plan ?? lot.ring
  if (lot.omitted || lot.custom || !lot.roof || ring.length !== 4 || lot.suites?.length !== 1) return
  const near = (i: number, x: number, z: number) => Math.hypot(ring[i][0] - x, ring[i][1] - z) < 0.15
  if (id === 345175223 && near(1, -1967.95, 722.18) && near(2, -1962.34, 748.11)) return 'store'
  if (id === 1151394960 && near(0, -1950.12, 807.54) && near(1, -1946.32, 824.09) && near(3, -1973.15, 811.33))
    return 'corner'
}

// Positive depth faces the street. Use only the existing unlettered glass,
// box and beam instances, including the sloped cloth and timber brackets.
function face(batch: Batches, y: number, [x, z]: XY, [a, b]: XY) {
  const w = Math.hypot(a - x, b - z),
    yaw = Math.atan2(z - b, a - x)
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  const at = (u: number, v: number): XY => [x + c * u + s * v, z - s * u + c * v]
  const add = batch.frame(x, y, z, yaw)
  function box(u: number, h: number, v: number, l: number, r: number, d: number, color: string, lit = false) {
    add('box', u, h, v, l, r, d, color, 0, lit)
  }
  function window(u: number, h: number, v: number, l: number, r: number, part: number) {
    const [px, pz] = at(u, v)
    box(u, h, v - 0.045, l + 0.14, r + 0.14, 0.08, shadow)
    batch.shape('display' + part, px, y + h, pz, l, r, 1, '#fff', yaw)
  }
  function beam(u: number, h: number, v: number, t: number, k: number, q: number, d: number, color: string) {
    const [ax, az] = at(u, v),
      [bx, bz] = at(t, q)
    batch.beam([ax, y + h, az], [bx, y + k, bz], d, color, 'box')
  }
  return { w, at, box, beam, window, yaw }
}

// Green tile base, three recessed glass entries, canvas valances, screened
// upper windows and a low north annex. The pitched lidar roof takes priority
// over the historical description of a flat roof.
function store(batch: Batches, y: number, ring: XY[]) {
  const { box, window, at, yaw, w } = face(batch, y, ring[2], ring[1])
  const high = 16.92
  box(high / 2, 5.74, 0.055, high, 5.62, 0.17, '#e6d1ad')
  for (const h of [3.79, 4.02, 7.05, 7.28, 8.35]) box(high / 2, h, 0.153, high, 0.062, 0.057, '#ad8564')
  box(high / 2, 8.49, 0.17, high + 0.12, 0.15, 0.38, cream)
  for (let i = 0; i < 5; i++) {
    const u = 1.72 + 3.37 * i
    box(u, 5.59, 0.17, 2.15, 2.36, 0.1, '#f5e5c6')
    box(u, 5.59, 0.24, 1.91, 2.11, 0.09, shadow)
    box(u, 5.58, 0.3, 1.75, 1.93, 0.04, i % 3 ? '#534955' : '#bf9163', true)
    for (let j = -3; j <= 3; j++) box(u + j * 0.233, 5.58, 0.34, 0.044, 1.99, 0.05, brass)
    box(u, 5.61, 0.35, 1.83, 0.055, 0.06, brass)
    box(u, 4.47, 0.34, 2.23, 0.12, 0.43, '#be9972')
  }
  box(high / 2, 7.79, 0.18, 3.3, 0.71, 0.1, shadow)
  for (let i = 0; i < 5; i++) box(high / 2, 7.55 + 0.114 * i, 0.25, 3.22, 0.05, 0.12, brass)
  box((w + high) / 2, 3.48, 0.18, w - high, 0.97, 0.43, '#dcc194')
  box((w + high) / 2, 3.97, 0.24, w - high, 0.12, 0.68, cream)
  for (const [left, right] of [
    [0, 8.35],
    [8.35, high],
    [high, w],
  ]) {
    const center = (left + right) / 2,
      span = right - left
    box(center, 3.09, 0.31, span, 0.47, 0.66, shadow)
    box(center, 0.03, 0.34, span, 0.25, 0.67, '#aa9688')
    window(center, 1.52, 0.085, 1.81, 2.66, 3)
    for (const side of [-1, 1]) {
      const width = span / 2 - 1.07,
        u = center + side * (1.01 + width / 2)
      box(u, 1.58, 0.31, width, 3.04, 0.6, aluminum)
      box(u, 0.42, 0.65, width, 0.62, 0.13, green)
      box(u, 0.77, 0.69, width, 0.1, 0.19, '#448076')
      for (let j = 1; j < width / 0.27; j++)
        box(u - width / 2 + 0.27 * j, 0.43, 0.72, 0.018, 0.57, 0.024, '#6d9989')
      box(u, 0.46, 0.72, width, 0.018, 0.022, '#6d9989')
      window(u, 1.86, 0.65, width - 0.16, 2.06, 6)
      box(u, 2.54, 0.72, width, 0.063, 0.114, aluminum)
      box(u, 1.86, 0.72, 0.065, 2.1, 0.114, aluminum)
      box(center + side * 0.982, 1.5, 0.34, 0.13, 3.02, 0.71, cream)
      box(center + side * (span / 2 - 0.085), 1.51, 0.33, 0.16, 3.16, 0.78, cream)
    }
    const [x, z] = at(center, 1.02)
    batch.obj.position.set(x, y + 3.29, z)
    batch.obj.rotation.set(0.487, yaw, 0, 'YXZ')
    batch.obj.scale.set(span - 0.12, 0.085, 1.78)
    batch.put('box', green)
    batch.obj.rotation.set(0, 0, 0, 'XYZ')
    box(center, 2.78, 1.8, span - 0.12, 0.23, 0.09, '#174949')
    box(center, 2.69, 1.81, span - 0.12, 0.043, 0.11, cream)
    box(center, 2.88, 0.97, 1.41, 0.04, 0.18, '#ffde9f', true)
  }
}

// Two recessed porches meet at the diagonal door on the northeast corner.
// Use separate frames for the slightly skew walls and the cross gables.
function corner(batch: Batches, y: number, ring: XY[]) {
  const east = face(batch, y, ring[1], ring[0]),
    north = face(batch, y, ring[0], ring[3])
  for (const wall of [east, north]) {
    const { box, beam, window, w } = wall,
      main = wall === east
    const peak = main ? 7.92 : 6.73,
      top = main ? 7.11 : 6.84
    const start = main ? 0 : 2.94,
      span = w - 2.94
    box(start + span / 2, 1.39, -1.44, span, 3.54, 0.22, '#a98264')
    box(w / 2, main ? 0.04 : 0.049, -0.57, w, 0.32, main ? 1.72 : 2.4, '#aa9280')
    box(w / 2, main ? 3.01 : 3.024, -0.55, w, 0.21, 2.26, '#926549')
    box(w / 2, 3.23, 0.21, w + 0.18, 0.48, 0.63, wood)
    box(w / 2, 3.27, 0.54, w + 0.21, 0.185, 0.075, '#c48852')
    box(w / 2, 3.51, 0.23, w + 0.16, 0.105, 0.81, cream)
    const count = main ? 4 : 6
    for (let k = 0; k <= count; k++) {
      const p = 0.32 + ((w - 0.64) * k) / count
      if (!main && !k) continue
      box(p, 1.68, 0.055, 0.44, 2.99, 0.47, '#ba9b79')
      box(p, 0.59, 0.055, 0.61, 1.24, 0.61, '#776561')
      for (const h of [0.35, 0.62, 0.89]) box(p, h, 0.055, 0.625, 0.034, 0.63, '#a4907c')
      box(p, 1.21, 0.055, 0.69, 0.138, 0.695, cream)
      box(p, 2.89, 0.055, 0.66, 0.18, 0.66, wood)
      if (k > 0) beam(p, 2.26, 0.2, p - 0.72, 3.03, 0.2, 0.126, wood)
      if (k < count) beam(p, 2.26, 0.2, p + 0.72, 3.03, 0.2, 0.126, wood)
    }
    for (let i = 0; i < count; i++) {
      const width = span / count,
        u = start + width * (i + 0.5)
      window(u, 1.58, -1.29, width - 0.37, 1.94, i % 2 ? 8 : 10)
      box(u, 2.15, -1.2, width - 0.31, 0.08, 0.12, wood)
      box(u, 0.55, -1.22, width - 0.15, 0.12, 0.29, cream)
      for (let j = -1; j <= 1; j++) box(u + 0.22 * j * width, 2.36, -1.19, 0.051, 0.41, 0.08, wood)
      box(u, 2.85, -0.68, 0.42, 0.14, 0.44, '#ffcb81', true)
    }
    // Roof rake, wood truss and a small divided attic light with shutters.
    for (const side of [-1, 1]) {
      // The west end of the Serra roof levels off for its last 5.5 m.
      const end = side < 0 ? 0 : main ? 15.38 : 17.86
      const eave = main ? (end ? 3.86 : 3.58) : end ? 3.01 : 3.9
      beam(peak, top, 0.11, end, eave, 0.11, 0.22, wood)
      if (main && side > 0) beam(end, eave, 0.11, w, 3.89, 0.11, 0.22, wood)
      beam(peak, top - 0.17, 0.19, peak + side * 3.65, 3.55, 0.19, 0.16, wood)
      box(peak + side * 1.52, 4.86, 0.17, 0.72, 1.38, 0.12, wood)
      for (let i = 0; i < 8; i++) box(peak + side * 1.52, 4.34 + 0.15 * i, 0.27, 0.69, 0.066, 0.098, '#ad7655')
    }
    box(peak, 5.15, 0.09, 0.15, 3.18, 0.18, wood)
    box(peak, 4.86, 0.21, 2.29, 1.57, 0.18, cream)
    box(peak, 4.86, 0.33, 2.09, 1.38, 0.11, '#49383a')
    for (let i = -1; i <= 1; i++)
      for (const h of [4.56, 5.16]) box(peak + 0.65 * i, h, 0.4, 0.57, 0.51, 0.05, i ? '#b38a62' : '#efbe7f', true)
    box(peak, 4.04, 0.27, 2.63, 0.14, 0.64, wood)
  }
  const door = face(batch, y, east.at(east.w - 2.98, -1.34), north.at(2.98, -1.34))
  const { box, window, w } = door
  box(w / 2, 1.4, -0.1, w + 0.29, 3.35, 0.24, wood)
  window(w / 2, 1.49, 0.058, w - 0.23, 2.48, 3)
  box(w / 2, 2.35, 0.12, w, 0.11, 0.14, wood)
  box(w / 2, 1.27, 0.12, 0.11, 2.16, 0.14, wood)
  box(w / 2, 0.27, 0.12, w, 0.19, 0.14, wood)
}

export function serraFront(batch: Batches, lot: Lot) {
  const site = serraSite(lot)
  if (!site) return false
  const ring = lot.plan ?? lot.ring
  if (site === 'store') store(batch, lot.base!, ring)
  else corner(batch, lot.base!, ring)
  return true
}
