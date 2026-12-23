import type { Batches } from './batch'
import type { Flat } from './ground'
import type { Terrain } from './map'
import type { Block } from './storefronts'
import { models, vehicle, finishes } from './parkingProps'
import { libraryXZ, libraryYaw, libraryBase } from './librarySite'

type Point = [number, number]

// The street bake splits Winsor at the garage. Preserve those endpoints
// and allow free driving on just the two OSM building passages and the
// Main Street driveway. These surface polygons also paint the atlas.
function access(map: Terrain) {
  function pave(local: Point[]) {
    const ring = local.map(([x, z]) => libraryXZ(x, z))
    const xs = ring.map((p) => p[0]),
      zs = ring.map((p) => p[1])
    map.parking?.surfaces.add([ring], Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs))
  }
  // 551512007, Winsor. Approximate width from the adjoining 6.2 m road.
  pave([
    [19, -66.65],
    [88, -66.55],
    [88, -59.85],
    [19, -59.95],
  ])
  // 551512008, flared at the T under the deck.
  pave([
    [70.73, -27],
    [73, -58],
    [71.4, -61],
    [71.4, -63.25],
    [82, -63.25],
    [82, -61],
    [80, -58],
    [77.72, -27],
  ])
  // The concrete shoulder is part of the drive. Previously a short car
  // could leave the lane polygon and trigger off-road recovery before its
  // nose reached the piers. Stay inside both rows of posts and follow the
  // return wall at the driveway end. No access behind the walls or deck.
  pave([
    [69.9, -58],
    [80.68, -58],
    [80.68, -36.1],
    [78.85, -36.1],
    [78.85, -29.2],
    [69.9, -29.2],
  ])
  // 1552451930. The existing one-way bay 881468593 is already paved.
  pave([
    [70.7, -27.6],
    [71.16, -11.72],
    [78.1, 9.4],
    [78.26, 14.9],
    [89, 14.9],
    [85.18, 7.55],
    [78.25, -12.83],
    [77.68, -27.6],
  ])
}

// OSM building 51382973 is omitted by the ordinary mesh bake. The top
// deck, inset sloping surface and projecting lift head follow the 2020
// return heights. Supports, finishes and occupied stalls are illustrative.
export function libraryGarage(batch: Batches, map: Terrain, decor: Flat, block: Block) {
  access(map)
  const [u, v] = libraryXZ(0, 0)
  const add = batch.frame(u, libraryBase, v, libraryYaw)
  const cement = '#b1a696',
    coping = '#d8d0bc',
    reveal = '#686577',
    soffit = '#646473'
  const post = '#c5b8a3',
    glass = '#445666',
    clay = '#ae7757',
    metal = '#526172'
  const height = (x: number, z: number) => map.height(...libraryXZ(x, z)) - libraryBase
  function box(x: number, y: number, z: number, w: number, h: number, d: number, c: string, lit = false) {
    add('box', x, y, z, w, h, d, c, 0, lit)
  }
  function pitched(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: string,
    slope: number,
    grade = 0,
  ) {
    const [a, b] = libraryXZ(x, z),
      o = batch.obj
    o.position.set(a, libraryBase + y, b)
    o.rotation.set(-Math.atan(grade), libraryYaw, Math.atan(slope), 'YXZ')
    o.scale.set(w * Math.hypot(1, slope), h, d * Math.hypot(1, grade))
    batch.put('box', c)
  }
  function solid(x: number, z: number, w: number, d: number, top: number, c: string) {
    box(x, (top - 0.47) / 2, z, w, top + 0.47, d, c)
    block(...libraryXZ(x, z), w, d, libraryYaw)
  }
  // The terrain draws sidewalk bands after parking. Cut across just
  // those three bands with short paving sections fitted to the grade.
  function crossing(x: number, z: number, w: number, d: number) {
    const sx = (height(x + w / 2, z) - height(x - w / 2, z)) / w
    const sz = (height(x, z + d / 2) - height(x, z - d / 2)) / d
    pitched(x, height(x, z) - 0.035, z, w, 0.127, d, '#646379', sx, sz)
  }
  for (let i = 0; i < 4; i++) crossing(79.8 + 2.05 * i, 11.3, 2.06, 2.74)
  crossing(24.67, -63.25, 2.85, 6.41)
  crossing(82.84, -63.17, 2.85, 6.41)
  // Concrete shoulders under the deck. Only the paved paths above
  // change the driveable area.
  for (const [x, z, w, d] of [
    [53.7, -63.27, 64.56, 12.65],
    [75.4, -43.86, 13.7, 31.1],
    [74.6, -19.9, 10.1, 17.35],
  ]) {
    const [a, b] = libraryXZ(x, z)
    decor.paving.push({ x: a, z: b, w, d, yaw: -libraryYaw, color: '#696776' })
  }
  // Three small tree crowns in the planting strip beside the lantern.
  for (const [x, z, h] of [
    [71.72, -6.1, 6.14],
    [73.89, -0.91, 4.38],
    [71.66, 3.63, 5.34],
  ]) {
    const [a, b] = libraryXZ(x, z),
      width = Math.min(h * 0.76, 4.04)
    batch.shape('oak1', a, map.height(a, b) - 0.1, b, width, h, width, '#dfd9c5', z)
    decor.shadows.push([a - 0.28, b, width * 0.45])
    block(a, b, 0.32, 0.32, libraryYaw)
  }

  // Raise the lower edge above its measured ~4 m band for at least
  // 4.7 m of chase-camera clearance. Keep the surveyed roof elevation.
  const first = 5.22,
    second = 7.65,
    roof = 10.1
  // Keep the ground-level setback out of the drive-through. Only opaque
  // ground walls, curbs and concrete piers get matching collision solids.
  solid(45.3, -43.52, 47.4, 28.94, first - 0.1, '#575263')
  solid(83.63, -47.02, 5.3, 21.98, first - 0.1, '#676272')
  solid(52.16, -71.1, 51.3, 4.57, first - 0.1, '#514f5b')
  solid(81.41, -32.45, 4.73, 7.11, first - 0.1, cement)
  for (const z of [-57.78, -68.87]) {
    for (const x of [22, 29.91, 37.82, 45.73, 53.64, 61.55, 69.46, 85.42]) {
      if (z < -68 && (x < 26 || x > 78)) continue
      solid(x, z, 0.76, 0.84, first - 0.1, cement)
      box(x, 0.85, z, 0.805, 0.31, 0.9, '#d6ac59')
    }
  }
  for (const x of [69.38, 81.22]) {
    for (const z of [-52.91, -45.23, -37.56, -29.9]) {
      if (x > 80 && z > -36) continue
      solid(x, z, 0.86, 0.85, first - 0.1, cement)
      box(x, 0.85, z, 0.91, 0.31, 0.88, '#d6ac59')
    }
  }
  function light(x: number, z: number, across = false) {
    box(x, first - 0.278, z, across ? 1.95 : 0.24, 0.096, across ? 0.24 : 1.95, '#fff0c5', true)
    decor.lights.push([...libraryXZ(x, z), 5.6])
  }
  for (let i = 0; i < 8; i++) light(24.25 + 8.35 * i, -63.21)
  for (let i = 0; i < 4; i++) light(74.55 + 0.59 * i, -31.6 - 8.31 * i, true)
  // Short return over the drive, distinct from the higher library eave.
  box(76.63, first - 0.125, -27.58, 14.06, 0.25, 2.46, cement)
  box(76.55, first - 0.067, -22.39, 4.24, 0.28, 8.23, metal)
  for (const z of [-25.66, -18.76]) {
    solid(78.72, z, 0.35, 0.39, first, post)
    box(76.76, first - 0.217, z, 4.55, 0.11, 0.29, cement)
    box(76.08, first - 0.291, z, 1.96, 0.05, 0.19, '#fff0cd', true)
  }
  for (const x of [74.45, 78.64]) box(x, first + 0.09, -22.34, 0.1, 0.16, 8.34, coping)

  // Stepped outer outline. Leave both Winsor ends open beneath all
  // three spans. The inner roof dips from 10.1 m down to about 7 m.
  for (const top of [first, second, roof]) {
    const col = top === roof ? '#b4b1ae' : soffit
    function span(a: number, b: number, n: number, s: number) {
      box((a + b) / 2, top - 0.12, (n + s) / 2, b - a, 0.24, s - n, col)
    }
    span(21.54, 85.96, -69.64, -37.48)
    span(26.25, 77.91, -73.65, -69.64)
    span(83.9, 85.96, -37.48, -35.93)
    if (top !== first) {
      span(21.54, 39, -37.48, -28.72)
      span(69.6, 83.9, -37.48, -28.72)
      if (top !== roof) continue
      pitched(54.3, 8.42, -33.1, 30.6, 0.22, 8.76, '#968f8e', -3.06 / 30.6)
      box(69.56, 8.51, -33.12, 0.19, 3.01, 8.8, reveal)
      box(54.29, 10.46, -37.46, 30.75, 0.96, 0.22, cement)
      box(54.29, 11, -37.46, 30.75, 0.12, 0.31, coping)
    } else span(21.54, 83.9, -37.48, -28.72)
  }
  // Vertical breaks and edge beams. The upper levels are a shallow
  // facade, with shadow in the slots between the exposed concrete rails.
  function edge(x: number, z: number, w: number, yaw: number, n: number, closed = false) {
    const [a, b] = libraryXZ(x, z)
    const face = batch.frame(a, libraryBase, b, libraryYaw + yaw)
    if (closed) {
      face('box', 0, 5.35, -0.11, w, 11.69, 0.27, cement)
      block(a, b, w, 0.27, libraryYaw + yaw)
    } else {
      for (const h of [first, second]) {
        face('box', 0, h + 1.16, -1.48, w, 2.4, 0.18, '#38394a')
        for (let i = 0; i < n; i++) {
          const t = ((i + 0.5) * w) / n - w / 2
          face('box', t, h + 2.08, -1.29, 1.5, 0.07, 0.12, '#f1dcb1', 0, true)
        }
      }
    }
    for (const h of [first, second, roof]) {
      face('box', 0, h + 0.28, 0, w, 1.02, 0.26, cement)
      face('box', 0, h + 0.82, 0, w, 0.1, 0.37, coping)
      face('box', 0, h + 0.13, 0.14, w, 0.045, 0.022, reveal)
    }
    for (let i = 0; i <= n; i++) {
      const t = (i / n - 0.5) * (w - 0.64)
      face('box', t, 5.41, 0.055, 0.59, 11.43, 0.52, post)
      face('box', t, 11.13, 0.045, 0.81, 0.16, 0.74, coping)
      block(...libraryXZ(x + Math.cos(yaw) * t, z - Math.sin(yaw) * t), 0.59, 0.52, libraryYaw + yaw)
    }
  }
  edge(21.57, -43.42, 29.36, -Math.PI / 2, 4, true)
  edge(21.57, -63.85, 11.49, -Math.PI / 2, 1)
  edge(85.89, -47.13, 22.42, Math.PI / 2, 3)
  edge(85.89, -63.97, 11.26, Math.PI / 2, 1)
  edge(52.08, -73.6, 51.64, Math.PI, 7)
  edge(81.93, -69.58, 8.06, Math.PI, 1)
  edge(23.9, -69.58, 4.72, Math.PI, 1)
  edge(45.41, -28.76, 47.75, 0, 6, true)
  edge(76.56, -28.76, 14.71, 0, 1)
  edge(83.84, -32.39, 7.26, Math.PI / 2, 1, true)
  for (const x of [26.31, 77.86]) edge(x, -71.61, 4.04, x < 30 ? -Math.PI / 2 : Math.PI / 2, 1, true)

  // Elevator overrun and its canted cap, visible behind the lower wing.
  box(41.09, 12.22, -40.69, 8.36, 4.3, 6.35, clay)
  pitched(41.09, 14.49, -40.69, 8.39, 0.72, 6.36, metal, -0.086)
  pitched(41.09, 14.9, -40.69, 8.83, 0.14, 6.76, '#98a0a3', -0.086)
  for (const z of [-37.5, -43.88]) {
    box(41.09, 12.57, z, 7.65, 2.56, 0.08, glass)
    for (let j = -3; j <= 3; j++) box(41.09 + 1.27 * j, 12.57, z, 0.075, 2.62, 0.17, coping)
    box(41.09, 13.27, z, 7.72, 0.08, 0.18, coping)
  }
  for (const x of [36.68, 53.04, 69.4]) {
    add('cylinder', x, 12.51, -55.63, 0.136, 4.85, 0.136, metal)
    box(x, 14.92, -55.63, 1.28, 0.15, 0.48, metal)
    box(x, 14.84, -55.63, 1.16, 0.035, 0.4, '#ffe9bc', true)
  }
  // A few silhouettes on the exposed deck reuse the city's parked cars.
  const car = models[0]
  if (!batch.parts.has(car.name)) batch.parts.set(car.name, { geo: vehicle(car), mat: finishes })
  for (const [z, x, n] of [
    [-70.54, 27.24, 18],
    [-53.09, 24.54, 21],
    [-47.87, 24.54, 21],
  ]) {
    box(x + 1.35 * n, roof + 0.017, z + 2.52, n * 2.7, 0.025, 0.1, '#ded9c7')
    for (let i = 0; i <= n; i++) box(x + i * 2.7, roof + 0.018, z, 0.092, 0.024, 5.04, '#ded9c7')
  }
  for (const [i, z, col] of [
    [2, -53.09, '#c1cace'],
    [8, -47.87, '#524963'],
    [16, -53.09, '#803f3b'],
  ] as const) {
    const x = 24.54 + (i + 0.5) * 2.7,
      [a, b] = libraryXZ(x, z)
    box(x, roof + 0.011, z, 1.91, 0.015, 4.52, '#6f6970')
    batch.shape(car.name, a, libraryBase + roof + 0.01, b, 1, 1, 1, col, libraryYaw + (i === 8 ? Math.PI : 0))
  }
}
