import { corridor } from './berryessaPlan.ts'
import { libraryFront } from './librarySite.ts'
import { STRIDE, segDist, type Lot, type Lots, type Terrain } from './map.ts'
import { survey } from './survey.ts'
import poles from './streetscape/poles.json' with { type: 'json' }

type Ring = Lot['ring']
type Obstacle = { left: number; top: number; right: number; bottom: number } & (
  { ring: Ring; wall: boolean } | { radius: number }
)
const cell = (v: number) => Math.floor(v / 64)

// In the apron frame each edge must overlap both box axes and its own
// normal. Also count a rectangle wholly inside a concave ring.
function crosses(ring: Ring, x: number, z: number, s: number, c: number, w: number, d: number) {
  let inside = false
  const last = ring[ring.length - 1]
  let u = (last[0] - x) * c - (last[1] - z) * s
  let v = (last[0] - x) * s + (last[1] - z) * c
  for (const [a, b] of ring) {
    const p = (a - x) * c - (b - z) * s
    const q = (a - x) * s + (b - z) * c
    if (
      Math.min(u, p) <= w &&
      Math.max(u, p) >= -w &&
      Math.min(v, q) <= d &&
      Math.max(v, q) >= -d &&
      Math.abs(u * q - v * p) <= w * Math.abs(q - v) + d * Math.abs(p - u)
    )
      return true
    if (v > 0 !== q > 0 && u + (v * (p - u)) / (v - q) > 0) inside = !inside
    u = p
    v = q
  }
  return inside
}

// Static source geometry, independent of the order in which districts stream.
export class DrivewayExclusions {
  private bins = new Map<number, Obstacle[]>()

  constructor(map: Terrain, lots: Lots) {
    const add = (o: Obstacle) => {
      for (let j = cell(o.top); j <= cell(o.bottom); j++)
        for (let i = cell(o.left); i <= cell(o.right); i++) {
          const k = i + j * STRIDE
          let list = this.bins.get(k)
          if (!list) this.bins.set(k, (list = []))
          list.push(o)
        }
    }
    const polygon = (ring: Ring, wall: boolean) => {
      if (ring.length < 3) return
      let left = Infinity,
        top = Infinity,
        right = -Infinity,
        bottom = -Infinity
      for (const [x, z] of ring) {
        left = Math.min(left, x)
        right = Math.max(right, x)
        top = Math.min(top, z)
        bottom = Math.max(bottom, z)
      }
      add({ left, top, right, bottom, ring, wall })
    }
    for (const b of lots.buildings) if (!b.omitted) polygon(b.plan ?? b.ring, true)
    for (const g of lots.grounds) if (g.type !== 'parking') polygon(g.ring, false)

    // Only free-standing hardware has a base in the tire path. Keep measured
    // fixtures in place, including Canton's replacements for generic lamps.
    const post = (x: number, z: number, radius: number) =>
      add({ left: x, top: z, right: x, bottom: z, radius })
    for (const { heads, faces, lights } of survey(map).values()) {
      for (const h of heads) if (h.asset && h.kind === 'signal') post(h.x, h.z, 0.255)
      for (const f of faces) if (!f.shared && f.mount !== 'arm' && f.mount !== 'mast') post(f.x, f.z, 0.06)
      for (const [, x, z] of lights) {
        if (
          libraryFront(x, z) ||
          corridor(x, z) ||
          map.rail?.occupied(x, z, 1.4) ||
          map.parking?.contains(x, z) ||
          map.closest(x, z).margin < 0.72
        )
          continue
        if (map.near(x, z).some((t) => t.road.deck && segDist(t, x, z) < t.road.width / 2 + 4.5)) continue
        if (x >= 45 && x <= 1210 && z >= 30 && z <= 275) {
          const h = map.closest(x, z, 0)
          if (
            (h.seg.road.way === 8963189 && h.d <= 12) ||
            poles.lamps.some(([a, b]) => (Number(a) - x) ** 2 + (Number(b) - z) ** 2 < 36)
          )
            continue
        }
        post(x, z, 0.155)
      }
    }
    for (const [x, z, , , type] of poles.lamps) if (type === 'steel') post(Number(x), Number(z), 0.235)
    for (const run of poles.runs) for (const [x, z] of run) post(x, z, 0.174)
  }

  blocked(x: number, z: number, s: number, c: number, width: number, depth: number) {
    if (width <= 0 || depth <= 0.25) return true
    const d = depth / 2,
      w = width / 2
    x += s * d
    z += c * d
    const dx = Math.abs(s) * d + Math.abs(c) * w
    const dz = Math.abs(c) * d + Math.abs(s) * w
    for (let j = cell(z - dz); j <= cell(z + dz); j++)
      for (let i = cell(x - dx); i <= cell(x + dx); i++) {
        const bin = this.bins.get(i + j * STRIDE)
        if (!bin) continue
        for (const o of bin) {
          if (o.left > x + dx || o.right < x - dx || o.top > z + dz || o.bottom < z - dz) continue
          if ('ring' in o) {
            // Start 25 cm beyond the door for buildings, without exempting
            // projecting wings of this same house. Grounds use the full pad.
            const shift = o.wall ? 0.125 : 0
            if (crosses(o.ring, x + s * shift, z + c * shift, s, c, w, d - shift)) return true
          } else {
            // An off-centre pole can remain beside a usable parking space.
            const a = o.left - x,
              b = o.top - z
            if (Math.abs(a * s + b * c) <= d && Math.abs(a * c - b * s) < Math.min(w, 1.04 + o.radius))
              return true
          }
        }
      }
    return false
  }
}
