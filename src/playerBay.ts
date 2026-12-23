import type { Terrain } from './map.ts'
import type { Pose } from './drive.ts'

// Game-only addition on an open edge of Murphy Park. No real garage, home,
// private access road or OSM graph node is represented by this geometry.
// +u follows the southbound lane. +v points through the open doorway.
export const bayHeading = 2.8732774133565924
export const bayYaw = Math.PI / 2 - bayHeading
const c = Math.cos(bayYaw),
  s = Math.sin(bayYaw)
const x0 = 884.21 + 18 * s,
  z0 = 1118.29 + 18 * c
export const bayBase = 30.68
export const bayFloor = bayBase + 0.02
export const bayName = 'Player Garage'
export const bayPoint = (u: number, v: number): [number, number] => [x0 + c * u + s * v, z0 - s * u + c * v]
export const bayLocal = (x: number, z: number): [number, number] => [
  (x - x0) * c - (z - z0) * s,
  (x - x0) * s + (z - z0) * c,
]
const [x, z] = bayPoint(-20, -18)
export const bayApproach = {
  name: bayName,
  x,
  z,
  way: 8951619,
  aliases: 'Home Garage Workshop Parking Bay Game Garage',
}
const apron = [
  [-8, -14.6],
  [9.3, -14.6],
  [8.4, -8],
  [8.4, 0],
  [3, 0],
  [3, 10],
  [-3, 10],
  [-3, 0],
  [-4.6, 0],
  [-4.6, -8],
]
export const pavement = apron.map(([u, v]) => bayPoint(u, v))
export const bayOutline = [bayPoint(-3.4, 0), bayPoint(7.8, 0), bayPoint(7.8, 10.4), bayPoint(-3.4, 10.4)]
export function nearBay(x: number, z: number) {
  return Math.abs(x - x0) < 30 && Math.abs(z - z0) < 30
}
export function onApron(x: number, z: number) {
  if (!nearBay(x, z)) return false
  const [u, v] = bayLocal(x, z)
  return v >= -13 && v <= 10.4 && u >= -4.6 && u <= 8.4
}

// Grade the actual two-metre mesh below the slab. Render, tire and camera
// heights use the same samples. Blend over the apron, leaving the street intact.
export function prepareBay(map: Terrain) {
  const { x, z, step } = map.data.bounds
  const sample = Math.round((bayFloor + map.data.heightOffset) / 0.02)
  for (let j = Math.floor((z0 - z - 20) / step); j <= (z0 - z + 20) / step; j++) {
    for (let i = Math.floor((x0 - x - 20) / step); i <= (x0 - x + 20) / step; i++) {
      const [u, v] = bayLocal(x + i * step, z + j * step)
      const weight = Math.min(1, (7 - Math.max(-3.4 - u, u - 7.8, -v, v - 10.4)) / 4)
      if (weight <= 0) continue
      const k = i + j * map.width
      map.grid[k] = Math.round(map.grid[k] + (sample - map.grid[k]) * weight)
    }
  }
  const xs = pavement.map((p) => p[0]),
    zs = pavement.map((p) => p[1])
  map.parking?.surfaces.add([pavement], Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs))
}

// Local x/z bounds and clearance above slab. The projecting trim, sealed
// second bay, rear bench and overhead door are separate from the open floor.
type Box = [number, number, number, number, number]
const walls: Box[] = [
  [-3.41, -3, -0.15, 10.4, 0],
  [3, 7.81, -0.15, 10.4, 0],
  [-3, 3, 9.82, 10.4, 0],
  [-3, 3, -0.16, 10, 3.43],
]
type Body = { length: number; width: number; height: number }
function extent(p: Pose, b: Body) {
  const a = p.yaw - bayHeading,
    f = Math.cos(a),
    g = Math.sin(a)
  const l = b.length / 2,
    w = b.width / 2
  return { f, g, l, w, du: Math.abs(f) * l + Math.abs(g) * w, dv: Math.abs(g) * l + Math.abs(f) * w }
}
// Separating axes of the footprint and the car. This catches even a front
// corner grazing a jamb. Roadside and neighboring buildings keep normal rules.
export function bayImpact(p: Pose, b: Body) {
  if (!nearBay(p.x, p.z)) return false
  const [u, v] = bayLocal(p.x, p.z)
  if (v < -4 || v > 15 || u < -8 || u > 12) return false
  const { f, g, l, w, du, dv } = extent(p, b)
  for (const [left, right, front, back, clearance] of walls) {
    if (b.height <= clearance || u + du <= left || u - du >= right || v + dv <= front || v - dv >= back)
      continue
    const x = u - (left + right) / 2,
      z = v - (front + back) / 2,
      a = (right - left) / 2,
      d = (back - front) / 2
    if (
      Math.abs(x * f + z * g) < l + a * Math.abs(f) + d * Math.abs(g) &&
      Math.abs(x * g - z * f) < w + a * Math.abs(g) + d * Math.abs(f)
    )
      return true
  }
  return false
}
export function inBay(p: Pose, b: Body) {
  if (!nearBay(p.x, p.z)) return false
  const [u, v] = bayLocal(p.x, p.z),
    { du, dv } = extent(p, b)
  return Math.abs(u) + du <= 3 && v - dv >= 0 && v + dv <= 9.82 && b.height <= 3.43
}

// Clip the chase boom against the closed bay and returns. Lower it before
// crossing the raised door, including when the car is backing out.
export function bayCamera(p: Pose, tx: number, tz: number, height: number) {
  const [u, v] = bayLocal(p.x, p.z),
    [a, b] = bayLocal(tx, tz)
  let t = 1
  for (const [left, right, front, rear, h] of walls) {
    if (h) continue
    const dx = a - u || 1e-9,
      dz = b - v || 1e-9
    const x1 = (left - 0.32 - u) / dx,
      x2 = (right + 0.32 - u) / dx
    const z1 = (front - 0.32 - v) / dz,
      z2 = (rear + 0.32 - v) / dz
    const enter = Math.max(0, Math.min(x1, x2), Math.min(z1, z2))
    if (enter <= Math.min(t, Math.max(x1, x2), Math.max(z1, z2))) t = enter
  }
  const outside = Math.max(
    0,
    -Math.max(v, b),
    Math.min(v, b) - 10.4,
    Math.min(a, u) - 7.8,
    -3.4 - Math.max(a, u),
  )
  return {
    x: p.x + t * (tx - p.x),
    z: p.z + t * (tz - p.z),
    y: Math.min(height, bayFloor + 2.99 + Math.max(0, outside - 1) * 0.21),
    t,
  }
}

export function paintBay(ctx: CanvasRenderingContext2D) {
  ctx.save()
  ctx.translate(x0, z0)
  ctx.rotate(-bayYaw)
  ctx.beginPath()
  for (const [u, v] of apron) ctx.lineTo(u, v)
  ctx.closePath()
  ctx.clip()
  ctx.fillStyle = '#898693'
  ctx.fillRect(-8, -13.45, 18, 14)
  ctx.fillStyle = '#aaa2a2'
  ctx.fillRect(-8, -13.45, 18, 3.05)
  ctx.fillStyle = '#5d5c70'
  for (const v of [-10.4, -7.1, -3.7]) ctx.fillRect(-8, v, 18, 0.085)
  for (const u of [-3.3, 3.15, 7.98]) ctx.fillRect(u, -13.4, 0.1, 13.4)
  ctx.strokeStyle = '#aeffeb'
  ctx.lineWidth = 0.21
  ctx.lineJoin = 'round'
  for (const v of [-8.5, -6.8]) {
    ctx.beginPath()
    ctx.moveTo(-1, v)
    ctx.lineTo(0, v + 0.75)
    ctx.lineTo(1, v)
    ctx.stroke()
  }
  ctx.restore()
}
