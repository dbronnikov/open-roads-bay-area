import type { Point, Terrain } from './map'

type Ink = CanvasRenderingContext2D
type Turn = 'left' | 'right' | 'leftThrough' | 'throughRight' | null

// East Calaveras Blvd × Park Victoria Dr. One crossing footway connects
// two carriageways. IDs, lane order and evidence limits are documented in
// public/data/street-markings.manifest.json. No inference from signal type.
type Leg = {
  footway: number
  incoming: number
  outgoing: number
  from: number
  opposite: number
  turns: Turn[]
  solid: number[] // one-based separator numbers from the driver's left
}
const legs: Leg[] = [
  {
    footway: 899339471, incoming: 552402359, outgoing: 416991794, from: 8356250176, opposite: 8356250175,
    turns: ['left', null, null, 'right'], solid: [1, 3],
  },
  {
    footway: 899339472, incoming: 416991754, outgoing: 4336096, from: 8356250178, opposite: 8356250177,
    turns: ['left', 'left', null, null, 'right'], solid: [2, 4],
  },
  {
    footway: 899339473, incoming: 416991877, outgoing: 552402358, from: 8356250181, opposite: 8356250180,
    turns: ['left', 'leftThrough', 'throughRight'], solid: [1],
  },
  {
    footway: 899339475, incoming: 1072948910, outgoing: 899339470, from: 8356250174, opposite: 8356250179,
    turns: ['left', null, 'throughRight'], solid: [1],
  },
]
type Span = { center: Point; yaw: number; half: number; length: number; lanes: number; skew: number }
type Walk = { leg: Leg; inbound: Span; outbound: Span }
const plans = new WeakMap<Terrain, Walk[]>()

export function parkVictoriaWalks(map: Terrain) {
  const cached = plans.get(map)
  if (cached) return cached
  const result: Walk[] = []
  const roads = map.roadsNear(0, 0, 65)
  const { points } = map.data
  // Both span frames face the junction. Positive local y is upstream.
  // Reject a changed bake instead of stamping a stale position on a deck.
  function span(way: number, id: number, inbound: boolean) {
    const road = roads.find((r) => r.way === way && points[r.chain.at(inbound ? -1 : 0)!][3] === id)
    if (!road?.dir || road.deck || road.freeway || road.parking || road.tunnel || road.bridge) return
    const center = points[road.chain.at(inbound ? -1 : 0)!]
    const end = points[road.chain.at(inbound ? 0 : -1)!]
    const dx = center[0] - end[0], dz = center[1] - end[1]
    const length = Math.hypot(dx, dz)
    if (length < (inbound ? 27 : 3) || Math.hypot(center[0], center[1]) > 32) return
    return { center, half: road.width / 2, yaw: Math.atan2(dx, -dz), length, lanes: road.lanes, skew: 0 }
  }
  for (const leg of legs) {
    const a = span(leg.incoming, leg.from, true)
    const b = span(leg.outgoing, leg.opposite, false)
    if (!a || !b || a.lanes !== leg.turns.length) continue
    // Follow the skew of the actual footway, even where the two roads
    // differ slightly in heading. Keep paint off the median and curb.
    const dx = a.center[0] - b.center[0], dz = a.center[1] - b.center[1]
    for (const p of [a, b]) {
      const c = Math.cos(p.yaw), s = Math.sin(p.yaw)
      p.skew = (dz * c - dx * s) / (dx * c + dz * s)
    }
    if (Math.max(Math.abs(a.skew), Math.abs(b.skew)) < 0.15) result.push({ leg, inbound: a, outbound: b })
  }
  plans.set(map, result)
  return result
}

// Original elongated pavement stencils. Only the movement is documented.
// The shared-lane arrows fork off a common stem.
function stencil(g: Ink, turn: NonNullable<Turn>) {
  if (turn === 'left' || turn === 'leftThrough') g.scale(-1, 1)
  const shared = turn === 'leftThrough' || turn === 'throughRight'
  if (shared) {
    g.translate(-0.35, 0)
    g.beginPath()
    g.moveTo(-0.19, 2.55)
    g.lineTo(-0.19, -0.76)
    g.lineTo(-0.69, -0.55)
    g.lineTo(0, -2.75)
    g.lineTo(0.69, -0.55)
    g.lineTo(0.19, -0.76)
    g.lineTo(0.19, 2.55)
    g.fill()
    g.translate(0, 1.59)
    g.scale(0.92, 0.69)
  } else {
    g.translate(-0.48, 0)
  }
  g.beginPath()
  g.moveTo(-0.19, shared ? 0.8 : 2.55)
  g.lineTo(-0.19, 0.02)
  g.quadraticCurveTo(-0.19, -1.28, 0.71, -1.68)
  g.lineTo(0.55, -2.57)
  g.lineTo(1.7, -1.84)
  g.lineTo(1.03, -0.16)
  g.lineTo(0.87, -1.04)
  g.quadraticCurveTo(0.19, -0.78, 0.19, 0.16)
  g.lineTo(0.19, shared ? 0.8 : 2.55)
  g.fill()
}

// Slightly lower contrast in the two tire paths of each lane. The terrain
// shader supplies the same fine aggregate and headlight falloff as the road.
function worn(g: Ink, p: Span, paint: string, wear: string) {
  const gradient = g.createLinearGradient(-p.half, 0, p.half, 0)
  for (let i = 0; i < p.lanes; i++) {
    for (const t of [0.26, 0.74]) {
      const x = (i + t) / p.lanes
      gradient.addColorStop(x - 0.13 / p.lanes, paint)
      gradient.addColorStop(x, wear)
      gradient.addColorStop(x + 0.13 / p.lanes, paint)
    }
  }
  return gradient
}

export function paintStreetMarkings(g: Ink, walks: Walk[], asphalt: string) {
  function stripe(x: number, y: number, u: number, v: number, width: number, color: string | CanvasGradient) {
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(u, v)
    g.lineWidth = width
    g.strokeStyle = color
    g.stroke()
  }
  for (const { leg, inbound, outbound } of walks) {
    for (const p of [inbound, outbound]) {
      const { center, half, yaw, skew } = p
      g.save()
      g.translate(center[0], center[1])
      g.rotate(yaw)
      g.lineCap = 'butt'
      // Knock out only the generic stripes on this piece of asphalt.
      // Every pass uses the same metres, including the 40 m detail texture.
      const h = half - 0.12
      // Match the phase of the original 3 m / 5.5 m dashes at the join.
      const end = p === inbound ? p.length - Math.ceil((p.length - 27) / 8.5) * 8.5 : 2.65
      g.fillStyle = asphalt
      g.fillRect(-h, -2.65, 2 * h, end + 2.65)
      const edge = half - 0.32
      const paint = worn(g, p, '#ffe6a6', '#d6bf91')
      for (const v of [-1.72, 1.72]) {
        stripe(-edge, v - edge * skew, edge, v + edge * skew, 0.36, paint)
      }
      if (p === inbound) {
        // The existing control placement is independent of this estimated
        // limit line. Run it parallel to the crossing on the inbound half only.
        const bar = 3.1
        const white = worn(g, p, '#efece3', '#cecbc5')
        stripe(-edge, bar - edge * skew, edge, bar + edge * skew, 0.52, white)
        const count = leg.turns.length, lane = (2 * half) / count
        for (let i = 0; i <= count; i++) {
          const u = -half + lane * i
          const outer = !i || i === count
          const x = outer ? Math.sign(u) * edge : u
          const start = bar + x * skew + 0.29
          const dashed = !outer && !leg.solid.includes(i)
          if (dashed) g.setLineDash([3, 5.5])
          stripe(x, end, x, start, dashed ? 0.17 : 0.2, i ? '#d3d1cb' : '#f7bc57')
          g.setLineDash([])
          const turn = leg.turns[i]
          if (turn) {
            g.save()
            g.translate(u + lane / 2, 10.8)
            g.fillStyle = '#e8e5db'
            stencil(g, turn)
            g.restore()
          }
        }
      }
      g.restore()
    }
  }
}

// The atlas draws every arterial as a 9 m ribbon. Use that width here
// so the crossing symbols stay inside the ribbons even on a five-lane road.
export function mapCrossings(
  g: Ink,
  map: Terrain,
  scale: number,
  coord: (x: number, z: number) => readonly [number, number],
  taken: number[][],
) {
  if (scale < 1.6) return
  for (const { inbound, outbound } of parkVictoriaWalks(map)) {
    for (const p of [inbound, outbound]) {
      const [x, y] = coord(p.center[0], p.center[1])
      taken.push([x, y, 4.5 * scale, 4.5 * scale])
      g.save()
      g.translate(x, y)
      g.scale(scale, scale)
      g.rotate(p.yaw)
      g.transform(1, p.skew, 0, 1, 0, 0)
      g.fillStyle = '#29243e'
      g.fillRect(-4.35, -1.72, 8.7, 3.44)
      g.fillStyle = '#ffedb9'
      for (let i = -2; i <= 2; i++) g.fillRect(i * 1.57 - 0.4, -1.31, 0.8, 2.62)
      g.restore()
    }
  }
}
