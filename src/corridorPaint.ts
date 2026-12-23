import type { Point, Road, Terrain } from './map'

// Match the endpoints of both edge lines across OSM splits. Ease only the
// paint/asphalt join, within 23 cm of the digitized centerline. Never ease
// through a city junction. Terrain and GPS retain every original vertex.
type Bend = { prev: Point; a: Point; b: Point; next: Point }
const cache = new WeakMap<Terrain, Map<Road, Bend>>()
function bends(map: Terrain) {
  const turns = new Map<Road, Bend>()
  const chain = map.data.corridor!.loop
  const { points } = map.data
  const outgoing = new Map<number, Road>()
  for (const road of map.data.profiles) if (road.rural || road.name === 'Calaveras Road')
    outgoing.set(road.chain[0], road)
  for (let i = 1; i + 2 < chain.length; i++) {
    const r = outgoing.get(chain[i])
    if (!r || r.chain.at(-1) !== chain[i + 1]) continue
    turns.set(r, { prev: points[chain[i - 1]], a: points[chain[i]], b: points[chain[i + 1]], next: points[chain[i + 2]] })
  }
  cache.set(map, turns)
  return turns
}
function corner(p: Point, q: Point, r: Point, offset: number) {
  const l = Math.hypot(q[0] - p[0], q[1] - p[1]), m = Math.hypot(r[0] - q[0], r[1] - q[1])
  const dx = (q[0] - p[0]) / l, dz = (q[1] - p[1]) / l
  const ux = (r[0] - q[0]) / m, uz = (r[1] - q[1]) / m
  const cosine = dx * ux + dz * uz
  const t = Math.min(10, .39 * Math.min(l,m), .9 / Math.max(.001, Math.hypot(ux - dx, uz - dz)))
  const shift = offset / Math.max(1, 1 + cosine)
  const x = q[0] - shift * (dz + uz), z = q[1] + shift * (dx + ux)
  return {
    x: x + (ux - dx) * t / 4, z: z + (uz - dz) * t / 4,
    ax: x - dx * t, az: z - dz * t,
    bx: x + ux * t, bz: z + uz * t,
    left: x - dx * t / 2, up: z - dz * t / 2, right: x + ux * t / 2, down: z + uz * t / 2,
  }
}
export function curvePaint(g: CanvasRenderingContext2D, map: Terrain, road: Road, offset: number) {
  const bend = (cache.get(map) ?? bends(map)).get(road)
  if (!bend) return false
  const { prev, a, b, next } = bend
  const f = corner(prev, a, b, offset), l = corner(a, b, next, offset)
  g.moveTo(f.x, f.z)
  g.quadraticCurveTo(f.right, f.down, f.bx, f.bz)
  g.lineTo(l.ax, l.az)
  g.quadraticCurveTo(l.left, l.up, l.x, l.z)
  return true
}

// Join the two existing white offsets entirely on the wide side. Match the
// final rural quadratic and rejoin the straight stripe before the first apron.
export function lowerSierraEdge(g: CanvasRenderingContext2D, map: Terrain, parts: Road[], road: Road, offset: number) {
  const { points, corridor } = map.data
  const { chain } = road
  const a = points[chain[0]], b = points[chain.at(-1)!]
  if (corridor?.id !== 'sierra-loop' || a[3] !== 7241413496 || b[3] !== 12289414768 || chain.length !== 10) return false
  const rural = parts.find(r => r.way === 416196328 && r.chain.at(-1) === chain[0])
  if (!rural) return false
  const bend = (cache.get(map) ?? bends(map)).get(rural)
  if (!bend || bend.next !== b) return false

  const start = corner(bend.a, a, b, Math.sign(offset) * (rural.width / 2 - 0.64))
  const yaw = Math.atan2(b[0] - a[0], a[1] - b[1])
  const dx = offset * Math.cos(yaw), dz = offset * Math.sin(yaw)
  const end = points[chain[5]], next = points[chain[6]] // 18 m downhill
  const x = end[0] + dx, z = end[1] + dz
  const handle = Math.hypot(end[0] - a[0], end[1] - a[1]) / 3
  const u = start.x - start.left, v = start.z - start.up
  const p = next[0] - end[0], q = next[1] - end[1]
  const from = handle / Math.hypot(u, v), to = handle / Math.hypot(p, q)
  g.beginPath()
  g.moveTo(start.x, start.z)
  g.bezierCurveTo(start.x + u * from, start.z + v * from, x - p * to, z - q * to, x, z)
  for (let i = 6; i < chain.length; i++) {
    const point = points[chain[i]]
    g.lineTo(point[0] + dx, point[1] + dz)
  }
  return true
}
