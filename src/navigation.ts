import { distance, type Road, type Point, type Terrain, type Hit } from './map.ts'

export type Place = {
  poi?: import('./commerce.ts').Destination
  x: number
  z: number
  road: Road
  label?: string
  yaw?: number
}
export type Path = { points: Point[]; length: number; names: string[]; roads: Road[] }
type Link = { to: number; cost: number; road: Road }
export const streetLabel = (name: string) =>
  name
    .replace(/^North /, 'N ')
    .replace(/^South /, 'S ')
    .replace(/^East /, 'E ')
    .replace(/^West /, 'W ')
    .replace(/ Boulevard$/, ' Blvd')
    .replace(/ Drive$/, ' Dr')
    .replace(/ Avenue$/, ' Ave')
    .replace(/ Road$/, ' Rd')
    .replace(/ Street$/, ' St')
    .replace(/ Court$/, ' Ct')
    .replace(/ Parkway$/, ' Pkwy')
    .replace(/ Expressway$/, ' Expy')
export const atHit = (hit: Hit): Place => ({ road: hit.seg.road, x: hit.x, z: hit.z })
export const lengthText = (d: number) => (d >= 1000 ? (d / 1000).toFixed(1) + ' km' : Math.round(d) + ' m')
// Use the posted direction of the carriageway even when the car is turning
// or the highway bends. The two interstates run N/S and CA-237 runs E/W.
export function highwayLabel(map: Terrain, road: Road) {
  if (road.freeway === 'ramp') {
    const exit = road.exit && 'Exit ' + road.exit
    const refs = road.destRef?.split(';').map((r) => r.replace(/^(I|CA) /, '$1-'))
    const destination = refs?.length === 1 ? refs[0] : road.destination?.split(';')[0]
    return [exit, destination].filter(Boolean).join(' · ') || road.name
  }
  if (!road.ref || !road.freeway) return road.name
  const a = map.data.points[road.chain[0]],
    b = map.data.points[road.chain.at(-1)!]
  const direction = road.ref.startsWith('CA')
    ? b[0] > a[0]
      ? 'East'
      : 'West'
    : b[1] < a[1]
      ? 'North'
      : 'South'
  return road.ref.replace(' ', '-') + ' ' + direction
}
export class RoadIndex {
  map: Terrain
  links = new Map<number, Link[]>()
  named = new Map<string, Road[]>()
  names: string[]
  lengths = new Map<string, number>()
  streets: Road[] = []
  private searchPriority = new Map<Road, number>()
  constructor(map: Terrain) {
    this.map = map
    const incoming = new Map<number, number[]>()
    for (const r of map.data.profiles) {
      if (!r.parking) this.streets.push(r)
      const a = r.chain[0],
        b = r.chain.at(-1)!,
        cost = distance(map.data.points[a], map.data.points[b])
      const add = (from: number, to: number) => {
        if (!this.links.has(from)) this.links.set(from, [])
        this.links.get(from)!.push({ to, road: r, cost })
        if (!incoming.has(to)) incoming.set(to, [])
        incoming.get(to)!.push(from)
      }
      add(a, b)
      if (!r.dir) add(b, a)
      if (!r.unnamed) {
        if (!this.named.has(r.name)) this.named.set(r.name, [])
        this.named.get(r.name)!.push(r)
        this.lengths.set(r.name, (this.lengths.get(r.name) ?? 0) + cost)
      }
    }
    this.names = Array.from(this.named.keys()).sort((a, b) => a.localeCompare(b))
    // Near the city limits a divided street can lose its next U-turn.
    // Traverse the directed graph both ways once, before the first search.
    const spawn = map.data.routes.start[0]
    const outbound = new Set([spawn]),
      returning = new Set([spawn])
    for (const i of outbound) for (const link of this.links.get(i) ?? []) outbound.add(link.to)
    for (const i of returning) for (const j of incoming.get(i) ?? []) returning.add(j)
    for (const roads of this.named.values())
      for (const r of roads) {
        // For a two-way street both ends have identical reachability. For a
        // one-way street the midpoint must be entered at a and exited at b.
        const a = r.chain[0],
          b = r.chain.at(-1)!
        this.searchPriority.set(r, !outbound.has(a) ? 2 : returning.has(b) ? 0 : 1)
      }
  }
  endpoints(r: Road) {
    return [this.map.data.points[r.chain[0]], this.map.data.points[r.chain.at(-1)!]]
  }
  // Prefer a round trip, then an outbound route, then a direct start.
  // Within each group choose a long segment near the street's spatial center.
  find(name: string) {
    const roads = this.named.get(name)!
    let x = 0,
      z = 0,
      total = 0
    for (const r of roads) {
      const [a, b] = this.endpoints(r),
        l = distance(a, b)
      x += (l * (a[0] + b[0])) / 2
      z += (l * (a[1] + b[1])) / 2
      total += l
    }
    let chosen!: Place,
      best = Infinity,
      priority = Infinity
    for (const r of roads) {
      const rank = this.searchPriority.get(r)!
      if (rank > priority) continue
      const [a, b] = this.endpoints(r),
        cx = (a[0] + b[0]) / 2,
        cz = (a[1] + b[1]) / 2
      const score = Math.hypot(cx - x / total, cz - z / total) - Math.min(100, distance(a, b)) * 1.45
      if (rank < priority || score < best) {
        chosen = { x: cx, z: cz, road: r }
        best = score
        priority = rank
      }
    }
    return chosen
  }
  pick(x: number, z: number, pool = this.map.data.profiles) {
    let best = Infinity,
      chosen: Place | undefined
    for (const r of pool) {
      // The crest of a sweeping connector can sit outside the chord
      // between two mapped nodes. Pick its actual drivable curve.
      const stride = r.freeway === 'ramp' ? 1 : r.chain.length - 1
      for (let i = stride; i < r.chain.length; i += stride) {
        const a = this.map.data.points[r.chain[i - stride]],
          b = this.map.data.points[r.chain[i]]
        const dx = b[0] - a[0],
          dz = b[1] - a[1]
        const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)))
        const u = a[0] + t * dx,
          v = a[1] + t * dz,
          d = (u - x) ** 2 + (v - z) ** 2
        if (d < best) {
          best = d
          chosen = { road: r, x: u, z: v }
        }
      }
    }
    return chosen!
  }
  pose(p: Place) {
    if (p.poi?.arrival) return p.poi.arrival
    const [a, b] = this.endpoints(p.road)
    let yaw = Math.atan2(b[0] - a[0], a[1] - b[1])
    if (
      !p.road.dir &&
      (p.yaw != null ? Math.cos(p.yaw - yaw) < 0 : this.links.get(p.road.chain.at(-1)!)?.length === 1)
    )
      yaw += Math.PI
    // The carriageway axis lies on the stripe between the two middle lanes
    // for even lane counts. Put the car in the lane just to its right.
    const offset = p.road.freeway
      ? p.road.lanes % 2
        ? 0
        : 1.8
      : p.road.dir || p.road.parking
        ? 0
        : Math.min(2, p.road.width * 0.2)
    return { x: p.x + offset * Math.cos(yaw), z: p.z + offset * Math.sin(yaw), yaw }
  }
  // Freeway exits often peel away by only a couple of degrees. Compare
  // outgoing bearings at the OSM fork to show the actual side of the split.
  maneuver({ roads, points }: Path, i: number) {
    const from = roads[i - 1],
      to = roads[i]
    const a = points[i - 1],
      b = points[i],
      c = points[i + 1]
    const bearing = (p: Point, q: Point) => Math.atan2(q[0] - p[0], p[1] - q[1])
    const delta = bearing(b, c) - bearing(a, b)
    const turn = Math.sin(delta) > 0 ? 1 : -1
    if (to.freeway === 'ramp') {
      const branch = this.links.get(to.chain[0])?.find((link) => link.road !== to && link.road.freeway)
      if (from.freeway === 'ramp' && !branch) return
      if (!from.freeway && !branch && Math.cos(delta) > 0.98)
        return { turn: 0, fork: false, name: highwayLabel(this.map, to) }
      const fork = !!from.freeway || Math.cos(delta) > 0.77
      const side = branch ? Math.sin(bearing(b, c) - bearing(b, this.map.data.points[branch.to])) : 0
      return { turn: side ? Math.sign(side) : turn, fork, name: highwayLabel(this.map, to) }
    }
    if (from.freeway === 'ramp' && to.freeway === 'main')
      return { turn: 0, fork: false, name: 'Merge · ' + highwayLabel(this.map, to) }
    if (to.freeway === 'main' && this.links.get(to.chain[0])?.some((link) => link.road.freeway === 'ramp'))
      return { turn: 0, fork: false, name: 'Stay on ' + highwayLabel(this.map, to) }
    if (Math.cos(delta) < 0.77 && distance(a, b) > 0.2 && distance(b, c) > 0.2)
      return { turn, fork: false, name: to.name }
  }
  // Dijkstra with a binary heap. Only true OSM endpoints can transfer
  // between roads. Mid-edge start and goal respect the one-way flags.
  route(from: Place, to: Place): Path | null {
    const points = this.map.data.points
    const start: Point = [from.x, from.z, 0],
      goal: Point = [to.x, to.z, 0]
    const first = from.road.chain,
      last = to.road.chain
    // Keep cross-town routing on public streets. For journeys to/from
    // parking, prefer through roads over traversing unrelated car parks.
    const useLots = from.road.parking || to.road.parking
    const heap: [number, number][] = []
    const costs = new Map<number, number>(),
      prev = new Map<number, [number, Road]>()
    function offer(i: number, cost: number, parent: number, road: Road) {
      if (cost >= (costs.get(i) ?? Infinity)) return
      costs.set(i, cost)
      prev.set(i, [parent, road])
      let p = heap.length
      while (p > 0) {
        const j = (p - 1) >> 1
        if (heap[j][0] <= cost) break
        heap[p] = heap[j]
        p = j
      }
      heap[p] = [cost, i]
    }
    const ends = (chain: number[]) => [chain[0], chain.at(-1)!]
    const [a, b] = ends(first),
      [c, d] = ends(last)
    if (from.road === to.road && (!from.road.dir || distance(start, points[b]) >= distance(goal, points[b])))
      return {
        points: [start, goal],
        length: distance(start, goal),
        names: [from.road.name],
        roads: [from.road],
      }
    offer(b, distance(start, points[b]), -1, from.road)
    if (!from.road.dir || distance(start, points[a]) < 0.01)
      offer(a, distance(start, points[a]), -1, from.road)
    while (heap.length) {
      const [cost, i] = heap[0],
        end = heap.pop()!
      if (heap.length) {
        let p = 0
        while (2 * p + 1 < heap.length) {
          let k = 2 * p + 1
          if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k++
          if (heap[k][0] >= end[0]) break
          heap[p] = heap[k]
          p = k
        }
        heap[p] = end
      }
      if (cost !== costs.get(i)) continue
      if (i === -2) {
        const route: Point[] = [goal],
          roads: Road[] = []
        let node = i
        while (node !== -1) {
          const [parent, road] = prev.get(node)!
          roads.push(road)
          route.push(parent === -1 ? start : points[parent])
          node = parent
        }
        const length = route.slice(1).reduce((total, p, i) => total + distance(route[i], p), 0)
        roads.reverse()
        return { length, points: route.reverse(), names: roads.map((r) => r.name), roads }
      }
      if (i === c || (i === d && (!to.road.dir || distance(goal, points[d]) < 0.01)))
        offer(-2, cost + distance(goal, points[i]), i, to.road)
      for (const e of this.links.get(i) ?? []) {
        if (e.road.parking && !useLots) continue
        // Otherwise the chord lengths through Exit 8's curved collectors
        // can save a few metres on a through trip. Never penalize a loop
        // movement that stays on the collector or change reported metres.
        offer(
          e.to,
          cost +
            e.cost * (e.road.parking ? 2.2 : 1) +
            (e.road.way === 93631297 || e.road.way === 93631330 ? 35 : 0),
          i,
          e.road,
        )
      }
    }
    return null
  }
}
