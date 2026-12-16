import { segDist, type Point, type Road, type Segment, type Terrain } from './map'

type Section = { x: number; z: number; nx: number; nz: number; station: number; shift: number }
type Stripe = { rows: Section[]; left: number[]; right: number[] }
type Ink = CanvasRenderingContext2D

// Build once per map. The canvas detail patch and the distant ground tiles
// use the same metre positions and stripe phase, even across OSM way splits.
const plans = new WeakMap<Terrain, Map<Road, Stripe>>()
function survey(map: Terrain) {
  const roads = new Map<Road, Segment[]>(),
    incoming = new Map<Point, Segment>(),
    outgoing = new Map<Point, Segment>()
  for (const s of map.segments) {
    if (!s.road.freeway) continue
    if (!roads.has(s.road)) roads.set(s.road, [])
    roads.get(s.road)!.push(s)
    if (!incoming.has(s.b) || s.road.freeway === 'main') incoming.set(s.b, s)
    if (!outgoing.has(s.a) || s.road.freeway === 'main') outgoing.set(s.a, s)
  }
  // Pin a continuous carriageway to the left edge through a lane gain
  // or drop. The centre of the through lanes eases over roughly 50 m.
  function section(s: Segment, p: Point, station: number) {
    const compatible = (n?: Segment) => n && n.road.freeway === s.road.freeway && n.road.ref === s.road.ref
    const prev = incoming.get(p),
      next = outgoing.get(p)
    const a = prev && compatible(prev) ? prev : s,
      b = next && compatible(next) ? next : s
    const scale = 1 / Math.max(1.5, 1 + (a.dx * b.dx + a.dz * b.dz) / (a.l * b.l))
    const nx = (-a.dz / a.l - b.dz / b.l) * scale,
      nz = (a.dx / a.l + b.dx / b.l) * scale
    let shift = 0
    if (s.road.freeway === 'main') {
      for (const dir of [-1, 1]) {
        let n = dir < 0 ? prev : next,
          d = 0
        while (n && d < 28 && compatible(n)) {
          if (n.road.lanes !== s.road.lanes) {
            shift += (s.road.lanes - n.road.lanes) * 0.9 * (1 - d / 28)
            break
          }
          d += n.l
          n = dir < 0 ? incoming.get(n.a) : outgoing.get(n.b)
        }
      }
    }
    return { x: p[0], z: p[1], nx, nz, station, shift }
  }
  const result = new Map<Road, Stripe>()
  for (const [road, segments] of roads) {
    if (road.deck) continue
    const main = road.freeway === 'main'
    const start = road.station ?? 0,
      last = segments.at(-1)!
    const rows = segments.map((s) => section(s, s.a, start + s.at))
    rows.push(section(last, last.b, start + last.at + last.l))
    // Distance to an adjoining carriageway at the edge of each travel lane.
    // This opens paint through merges and keeps a ramp stripe off the freeway.
    function edge(side: number) {
      return segments.map((s) => {
        const u = side * road.lanes * 1.8
        const x = s.a[0] + s.dx / 2 - (u * s.dz) / s.l,
          z = s.a[1] + s.dz / 2 + (u * s.dx) / s.l
        let clear = 20
        for (const n of map.near(x, z)) {
          if (n.road.deck || n.road === road || n.road.parking) continue
          if (!n.road.freeway) {
            if (!main) clear = Math.min(clear, segDist(n, x, z) - n.road.width / 2)
            continue
          }
          if (n.dx * s.dx + n.dz * s.dz < 0.4 * n.l * s.l) continue
          if (
            n.road.freeway === road.freeway &&
            (main || n.road.way === road.way || n.a === last.b || n.b === segments[0].a)
          )
            continue
          clear = Math.min(clear, segDist(n, x, z) - 1.8 * n.road.lanes)
        }
        return clear
      })
    }
    result.set(road, { rows, left: edge(-1), right: edge(1) })
  }
  plans.set(map, result)
  return result
}

function draw(ctx: Ink, road: Road, stripe: Stripe, detail: boolean, pass: number) {
  const { rows, left, right } = stripe
  const main = road.freeway === 'main',
    half = road.lanes * 1.8
  const place = (p: Section, u: number) => [p.x + p.nx * (u + p.shift), p.z + p.nz * (u + p.shift)] as const
  function line(u: number, width: number, color: string, dash?: number[], mask?: number[], min = 0) {
    ctx.lineWidth = width
    ctx.strokeStyle = color
    if (dash) ctx.setLineDash(dash)
    let drawing = false
    for (let i = 0; i < rows.length - 1; i++) {
      if (mask && mask[i] < min) {
        if (drawing) ctx.stroke()
        drawing = false
        continue
      }
      if (!drawing) {
        ctx.beginPath()
        ctx.moveTo(...place(rows[i], u))
        ctx.lineDashOffset = rows[i].station
        drawing = true
      }
      ctx.lineTo(...place(rows[i + 1], u))
    }
    if (drawing) ctx.stroke()
    if (dash) ctx.setLineDash([])
  }
  if (pass < 3) {
    ctx.lineCap = 'round'
    // Finish a whole layer across adjacent segments before the next.
    // Otherwise every curve exposes the round end of the shoulder fill.
    const widths = [1.45, 0.22, 0],
      colors = ['#575058', '#302e42', '#414357']
    line(0, road.width + widths[pass], colors[pass])
    return
  }
  ctx.lineCap = 'butt'
  // Cooler concrete with longitudinal paving seams and paired tire paths.
  line(0, 2 * half + 0.32, main ? '#56586b' : '#4d5066')
  for (let lane = 0; lane < road.lanes; lane++) {
    const u = -half + 1.8 + lane * 3.6
    if (lane % 2) line(u, 3.57, '#16132f0c')
    if (detail) {
      for (const wheel of [-0.84, 0.84]) {
        line(u + wheel, 0.78, '#201c360d')
        line(u + wheel, 0.39, '#14162b0b')
      }
    }
    if (lane) {
      const mask = main ? undefined : left.map((v, i) => Math.min(v, right[i]))
      line(u - 1.8, 0.058, '#29263e73')
      line(u - 1.8, 0.16, '#dedcd7', [3.05, 9.14], mask, -1)
      if (detail) line(u - 1.8, 0.13, '#fff8d7', [0.19, 12], mask, -1)
    }
  }
  for (const side of [-1, 1]) {
    const mask = side < 0 ? left : right
    const u = half * side
    line(u, 0.19, side < 0 ? '#ffc461' : '#e6e3db', undefined, mask, 0.52)
    if (!detail) continue
    line(u + side * 0.38, 0.22, '#25283e77', [0.16, 0.24], mask, 1.1)
    line(u + side * 0.035, 0.115, side < 0 ? '#ffdf7a' : '#fffbe4', [0.2, 5.895], mask, 0.52)
    // The two edge stripes become a hatched gore as the lanes separate.
    if (main) continue
    for (let i = 0; i < mask.length; i++) {
      const space = mask[i]
      if (space < 1.1 || space > 5.4) continue
      const a = rows[i],
        b = rows[i + 1]
      for (let d = Math.ceil(a.station / 3) * 3; d < b.station; d += 3) {
        const t = (d - a.station) / (b.station - a.station)
        const x = a.x + (b.x - a.x) * t,
          z = a.z + (b.z - a.z) * t
        ctx.beginPath()
        ctx.moveTo(x + a.nx * u, z + a.nz * u)
        const w = Math.min(space * 0.82, 2.2)
        ctx.lineTo(x + a.nx * (u + side * w) + a.nz * w, z + a.nz * (u + side * w) - a.nx * w)
        ctx.strokeStyle = '#dad8d0'
        ctx.lineWidth = 0.24
        ctx.stroke()
      }
    }
  }
  if (!main || !detail) return
  // Slab joints, sealant patches and periodic HOV diamonds at metric stations.
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1],
      b = rows[i]
    for (let k = Math.ceil(a.station / 6.095); k * 6.095 < b.station; k++) {
      const t = (k * 6.095 - a.station) / (b.station - a.station)
      ctx.save()
      ctx.translate(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)
      ctx.rotate(Math.atan2(a.nz, a.nx))
      ctx.translate(a.shift, 0)
      ctx.fillStyle = '#1f1d3457'
      ctx.fillRect(-half, -0.018, 2 * half, 0.036)
      ctx.fillStyle = '#f5dcce20'
      ctx.fillRect(-half, 0.018, 2 * half, 0.027)
      if (k % 13 === 5) {
        ctx.fillStyle = '#221f392e'
        ctx.fillRect(-half + (Math.abs(k * 5) % road.lanes) * 3.6 + 0.22, -0.63, 1.03, 0.61)
      }
      if (road.hov && k % 24 === 11) {
        ctx.translate(-half + 1.8, 0)
        ctx.beginPath()
        ctx.moveTo(0, -2.65)
        ctx.lineTo(0.78, 0)
        ctx.lineTo(0, 2.65)
        ctx.lineTo(-0.78, 0)
        ctx.closePath()
        ctx.strokeStyle = '#e5e2df'
        ctx.lineWidth = 0.19
        ctx.stroke()
      }
      ctx.restore()
    }
  }
}

export function freewayPaint(ctx: Ink, map: Terrain, parts: Road[], resolution: number) {
  const roads = parts.filter((r) => r.freeway)
  if (!roads.length) return
  const plan = plans.get(map) ?? survey(map)
  ctx.save()
  for (let i = 0; i < 3; i++) for (const r of roads) draw(ctx, r, plan.get(r)!, false, i)
  for (const kind of ['ramp', 'main'])
    for (const r of roads) if (r.freeway === kind) draw(ctx, r, plan.get(r)!, resolution >= 2, 3)
  ctx.restore()
}
