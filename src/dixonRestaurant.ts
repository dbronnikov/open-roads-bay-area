import * as T from 'three'
import type { Batches } from './batch'
import type { Flat } from './ground'
import type { Lots, Terrain } from './map'
import type { Block } from './storefronts'
import { footprint } from './businessEvidence'
import { modeledSuites } from './districtLoader'

const x = -2357.13,
  z = -2425.85,
  yaw = 0.40297
const c = Math.cos(yaw),
  s = Math.sin(yaw)
const at = (u: number, v: number): [number, number] => [x + c * u + s * v, z - s * u + c * v]
const plaster = '#dfc49e',
  limestone = '#f2dfbf',
  shadow = '#493941',
  oxide = '#9a4836'
const steel = '#49454b',
  glass = '#456073',
  trim = '#b39b79'

// 2020 USGS roof sections, measured perpendicular to Dixon. Two unequal
// gables straddle a flat equipment well with a 7.6 m screen. Keep a real
// opening at the top. Narrow folded edges shade each course of clay tiles.
function roof(batch: Batches, y: number) {
  const p: number[] = [],
    rgb: number[] = []
  const color = new T.Color()
  const add = batch.frame(x, y, z, yaw)
  function plane(a: number, b: number, v: number, h: number, V: number, H: number, tint: string) {
    color.set(tint)
    p.push(a, h, v, b, h, v, b, H, V, a, h, v, b, H, V, a, H, V)
    for (let j = 0; j < 6; j++) rgb.push(color.r, color.g, color.b)
  }
  for (const [a, b, top, front, back] of [
    [-17.03, -11.92, 6.84, 7.45, -6.68],
    [4.43, 17.03, 6.84, 7.45, -6.68],
    [-11.92, 4.43, 5.62, 9.66, -9.24],
  ]) {
    const u = (a + b) * 0.5,
      w = b - a
    const middle = a === -11.92
    if (!middle) add('gable', u, 2.92, 0.385, w - 0.12, 3.85, 14.02, plaster)
    for (const side of [-1, 1]) {
      const start = side > 0 ? front : back,
        end = middle ? side * 4.82 : 0.385
      const count = middle ? 13 : 20
      const low = middle ? 3.12 : 2.92
      const tile = ['#b46947', '#ba704d', '#ad6044', '#b96445', '#c17857']
      for (let i = 0; i < count; i++) {
        const v = start + ((end - start) * i) / count,
          h = low + ((top - low) * i) / count
        plane(a, b, v, h, v, h + 0.048, '#793d34')
        plane(a, b, v, h + 0.048, v + (end - start) / count, h + (top - low) / count, tile[i % tile.length])
      }
      add('box', u, low - 0.092, start, w, 0.19, 0.17, oxide)
      add('box', u, low - 0.21, start, w, 0.075, 0.11, limestone)
      add('box', u, low - 0.19, (start + side * 6.65) / 2, w, 0.11, Math.abs(start - side * 6.65), shadow)
      if (middle) {
        add('box', u, 6.52, end, w, 2.12, 0.26, plaster)
        add('box', u, 7.57, end, w + 0.06, 0.105, 0.36, limestone)
        for (let i = 1; i < 8; i++)
          add('box', a + (i * w) / 8, 6.56, end + side * 0.14, 0.055, 1.85, 0.048, trim)
        for (const edge of [a, b]) {
          // Stucco returns where the raised eave steps out past each wing.
          const points = [edge, 2.93, side * 6.65, edge, 5.62, end, edge, 3.12, start]
          p.push(...points, edge, 2.93, side * 6.65, edge, 5.62, end, edge, 2.93, end)
          color.set(plaster)
          for (let j = 0; j < 6; j++) rgb.push(color.r, color.g, color.b)
        }
      }
    }
    if (!middle) add('box', u, 6.84, 0.385, w + 0.05, 0.16, 0.23, oxide)
  }
  add('box', -3.745, 5.27, 0, 16.35, 0.61, 9.75, '#80777a')
  for (const edge of [-11.92, 4.43]) {
    add('box', edge, 6.19, 0, 0.27, 2.81, 9.75, plaster)
    add('box', edge, 7.57, 0, 0.39, 0.105, 9.98, limestone)
  }
  for (const [u, v, w, d, h] of [
    [-9, -2.4, 2.8, 2.1, 1.08],
    [-8.6, 2.25, 2.45, 2.93, 1.19],
    [-1.8, 2.51, 3.23, 2.45, 2.03],
    [2.7, 0.4, 1.76, 4.3, 1.17],
  ]) {
    add('box', u, 5.54 + h / 2, v, w, h, d, '#938c84')
    add('box', u, 5.54 + h, v, w + 0.08, 0.085, d + 0.08, '#c2bbb3')
    add('cylinder', u, 5.61 + h, v, 1.17, 0.075, 1.17, steel)
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  geo.computeVertexNormals()
  const mesh = new T.Mesh(geo, new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true }))
  mesh.position.set(x, y, z)
  mesh.rotation.y = yaw
  batch.attach(mesh)
}

// B-SG18-0066 gives sign quantities only. Leave each wall unlettered pending face evidence.
export function dixonRestaurant(batch: Batches, map: Terrain, lots: Lots, decor: Flat, block: Block) {
  const matches = lots.buildings.filter((b) => b.osmId === 315255690)
  const lot = matches[0]
  if (matches.length !== 1 || lot.custom || lot.omitted || !lot.base || footprint(lot.ring) !== 891305105)
    return
  const tenants = lots.directory!.businesses.filter((m) => m.building === lot.osmId || m.id === 'n6959335351')
  const tenant = tenants[0]
  if (
    tenants.length !== 1 ||
    tenant.approx ||
    tenant.id !== 'n6959335351' ||
    tenant.name !== "McDonald's" ||
    tenant.address !== '1854 North Milpitas Boulevard' ||
    tenant.building !== lot.osmId ||
    tenant.center !== 'w550367730' ||
    tenant.x !== -2357.15 ||
    tenant.z !== -2425.38 ||
    JSON.stringify(tenant.front) !== '[-2354.62,-2419.46,0.40297,27.88]'
  )
    return
  lot.custom = true
  modeledSuites.add(tenant)
  const y = lot.base,
    add = batch.frame(x, y, z, yaw)
  add('box', 0, 0.94, 0, 34.08, 3.98, 13.68, plaster)
  add('box', -3.75, 3.68, 0, 16.3, 3.67, 9.54, plaster)
  add('box', -3.75, 3.62, 0, 16.3, 1.67, 13.49, plaster)
  roof(batch, y)
  // The south entrance opens to parking. The north wall is a collection
  // of smaller service windows under the broad eaves along the queue.
  function bay(u: number, v: number, turn: number, w: number, door = false, service = false) {
    const [X, Z] = at(u, v),
      a = yaw + turn
    const wall = batch.frame(X, y, Z, a)
    const base = door ? -0.08 : service ? 0.99 : 0.47,
      top = service ? 2.28 : 2.65
    const mid = (base + top) * 0.5
    wall('box', 0, mid, 0.03, w + 0.16, top - base + 0.16, 0.094, steel)
    batch.shape(
      door ? 'display3' : service ? 'display8' : u > 0 ? 'diner1' : 'diner0',
      X + 0.096 * Math.sin(a),
      y + mid,
      Z + 0.096 * Math.cos(a),
      w,
      top - base,
      1,
      door ? '#d9d7cd' : '#aca3a1',
      a,
    )
    wall('box', 0, mid, 0.115, 0.075, top - base, 0.076, steel)
    wall('box', 0, top - 0.38, 0.121, w, 0.061, 0.072, steel)
    if (!door) wall('box', 0, base - 0.087, 0.108, w + 0.26, 0.16, 0.245, limestone)
    else for (const k of [-1, 1]) wall('box', k * 0.14, 1.13, 0.214, 0.043, 0.63, 0.084, limestone)
    if (service || door) {
      wall('box', 0, top + 0.24, 0.43, w + 0.56, 0.21, 0.95, oxide)
      wall('box', 0, top + 0.119, 0.67, w + 0.35, 0.035, 0.19, '#ffde99', 0, true)
    }
  }
  for (const u of [-14.35, -9.7, -6.47, -3.24, 0.12, 3.4, 6.8, 10.13, 13.57])
    bay(u, 6.84, 0, 2.86, u === 3.4 || u === -9.7)
  for (const u of [-8.37, 2.29]) bay(u, -6.84, Math.PI, 2.21, false, true)
  for (const u of [-14.17, 8.86, 12.01, 15.16]) bay(u, -6.84, Math.PI, 2.62)
  for (const side of [-1, 1]) {
    const [X, Z] = at(side * 17.04, 0)
    const wall = batch.frame(X, y, Z, yaw + (side * Math.PI) / 2)
    wall('box', -side * 0.385, 3.25, -0.32, 5.81, 8.51, 0.92, '#ad7452')
    wall('box', -side * 0.385, 7.51, -0.32, 5.97, 0.16, 1.04, limestone)
    for (let i = 0; i < 9; i++)
      wall('box', -side * 0.385, 3.32 + i * 0.42, 0.15, 5.77, 0.024, 0.036, '#865440')
    for (const sign of [-1, 1]) {
      const t = -side * 0.385 + 2.71 * sign
      wall('box', t, 3.17, 0.118, 0.27, 8.44, 0.123, trim)
      wall('box', t, 3.14, 0.188, 0.104, 8.5, 0.077, limestone)
      bay(side * 17.04, 0.38 + sign * 4.49, (side * Math.PI) / 2, 2.47)
    }
    if (side === 1) {
      // The tall glazed end bay is separate from the low strip windows.
      for (const k of [-1, 1]) {
        wall('box', k * 1.196 - 0.385, 1.48, 0.152, 2.29, 2.8, 0.088, glass)
        for (let j = 0; j < 3; j++)
          wall('box', k * 1.196 - 0.385, 0.36 + j * 0.88, 0.221, 2.31, 0.054, 0.07, steel)
      }
    } else bay(-17.18, 0.38, -Math.PI / 2, 3.66)
    wall('box', -side * 0.385, 2.91, 0.335, 5.07, 0.195, 0.76, oxide)
    wall('box', -side * 0.385, 2.78, 0.553, 4.55, 0.048, 0.14, '#ffdda5', 0, true)
    for (const u of [-11.76, 4.29]) {
      add('box', u, 1.18, side * 6.895, 0.49, 4.08, 0.34, limestone)
      add('box', u, 0.23, side * 6.91, 0.57, 1.35, 0.405, '#9c785e')
    }
  }
  // Low stone base and pale railing between the walk and the queue.
  // Run the two sides only as far as the open entry and exit throats.
  for (const [u, v, du, dv, n] of [
    [-18.72, -14.06, 35.86, 0, 18],
    [-25.13, -6.49, 0, 12.44, 7],
    [-25.13, -6.49, 6.41, -7.57, 5],
  ]) {
    const angle = yaw - Math.atan2(dv, du),
      length = Math.hypot(du, dv)
    block(...at(u + du / 2, v + dv / 2), length, 0.24, angle)
    const pt = (i: number, h: number) => {
      const [X, Z] = at(u + (du * i) / n, v + (dv * i) / n)
      return [X, map.height(X, Z) + h, Z]
    }
    for (let i = 0; i < n; i++) {
      batch.beam(pt(i, 0.11), pt(i + 1, 0.11), 0.257, '#a98b71', 'box')
      batch.beam(pt(i, 0.28), pt(i + 1, 0.28), 0.115, limestone, 'box')
      batch.beam(pt(i, 0.29), pt(i, 0.887), 0.073, limestone, 'box')
      for (const h of [0.566, 0.866]) batch.beam(pt(i, h), pt(i + 1, h), 0.069, limestone, 'box')
      if (i === n - 1) batch.beam(pt(i + 1, 0.29), pt(i + 1, 0.887), 0.073, limestone, 'box')
    }
  }
  // Low hedge follows the Dixon side. Keep the windows and end signs visible.
  for (let i = 0; i < 16; i++) {
    const [X, Z] = at(-17.95 + 2.21 * i, -15.17)
    batch.shape(
      'shrub0',
      X,
      map.height(X, Z) - 0.03,
      Z,
      1.72,
      0.67 + 0.075 * Math.sin(i * 2),
      1.16,
      '#dbdca1',
      yaw,
    )
    decor.shadows.push([X, Z, 1.03])
  }
  // Surface decoration only. The existing aisle, parking stripes and
  // perimeter collision remain the authority for driving and routing.
  for (const [u, v, w, d, color] of [
    [0, 0, 37.3, 16.33, '#b5a699'],
    [0, -10.97, 44, 5.63, '#665f62'],
    [-20.76, -1.29, 5.43, 20.22, '#665f62'],
    [20.76, 0.22, 5.44, 20.4, '#665f62'],
    [21.42, 13.4, 5.2, 7.4, '#665f62'],
    [0.91, 10.13, 34.7, 4.29, '#ae9e91'],
  ] as const) {
    const [X, Z] = at(u, v)
    decor.paving.push({ x: X, z: Z, w, d, yaw: -yaw, color })
  }
  decor.shadows.push([x, z, 8.78, -yaw, 17.91])
  for (const u of [-8.37, 2.29]) decor.lights.push([...at(u, -8.2), 3.6])
  for (const [u, v] of [
    [-23.8, 0.15],
    [-12.86, 7.69],
    [5.48, 7.84],
  ]) {
    const [X, Z] = at(u, v),
      h = map.height(X, Z)
    batch.shape(
      batch.parts.has('townPalm') ? 'townPalm' : 'palm0',
      X,
      h - 0.12,
      Z,
      8.28,
      9.4,
      8.28,
      '#eedcc4',
      u,
    )
    block(X, Z, 0.31, 0.31)
    decor.shadows.push([X - 0.85, Z, 1.92])
  }
}
