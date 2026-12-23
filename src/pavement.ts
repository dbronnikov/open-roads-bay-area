import { jacklinFork } from './jacklinFork'
import { scottCreekPaint } from './scottCreekPaint'
import { segDist, type Point, type Road, type Segment, type Terrain } from './map'
import type { Section as Measured, Run } from './calaveras'

type Section = {
  x: number
  z: number
  nx: number
  nz: number
  station: number
  shift: number
  measured?: Measured
}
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
    const measured = s.clover?.[p === s.a ? 0 : 1]
    return {
      x: p[0],
      z: p[1],
      nx,
      nz,
      station: measured?.s ?? station,
      shift: shift + (measured?.shift ?? 0),
      measured,
    }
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
      return segments.map((s, i) => {
        const ax = rows[i],
          bx = rows[i + 1]
        const u =
          ax.measured && bx.measured
            ? (ax.shift + bx.shift) * 0.5 + side * road.lanes * (ax.measured.lane + bx.measured.lane) * 0.25
            : side * road.lanes * 1.8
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
          const distance = segDist(n, x, z)
          const face = n.clover?.[0]
          const across = (z - n.a[1]) * n.dx - (x - n.a[0]) * n.dz
          clear = Math.min(
            clear,
            distance -
              (face ? face.lane * 0.5 * n.road.lanes + Math.sign(across) * face.shift : 1.8 * n.road.lanes),
          )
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
  const local = rows[0].measured
  const coyote = main && road.ref === 'CA 237' && road.hov && road.lanes === 4 &&
    rows[0].x >= -4373 && rows[0].x <= -3588
  const place = (p: Section, u: number) => {
    const offset = (u * (p.measured?.lane ?? 3.6)) / 3.6 + p.shift
    return [p.x + p.nx * offset, p.z + p.nz * offset] as const
  }
  function ribbon(color: string, extra: number, travel: boolean) {
    ctx.beginPath()
    for (const side of [-1, 1]) {
      for (let i = 0; i < rows.length; i++) {
        const p = rows[side === -1 ? i : rows.length - 1 - i],
          section = p.measured!
        const u = travel
          ? p.shift + side * (road.lanes * section.lane * 0.5 + extra)
          : side * ((side < 0 ? section.left : section.right) + extra)
        ctx.lineTo(p.x + p.nx * u, p.z + p.nz * u)
      }
    }
    ctx.closePath()
    ctx.fillStyle = color
    ctx.fill()
  }
  function line(u: number, width: number, color: string, dash?: number[], mask?: number[], min = 0) {
    ctx.lineWidth = width
    ctx.strokeStyle = color
    if (dash) ctx.setLineDash(dash)
    // At Montague the aerial resolves a roughly 14.6 m lane cycle. Fit
    // Detail 12A to the v18 stations, leaving edge stripes, HOV and merges
    // alone. Use the same phase on both sides of any profile/tile split.
    const origin = road.way === 301865762 ? 6371.14 : road.way === 711834658 ? 548.15 : 0
    const divider = origin !== 0 && dash && !mask
    const marker = dash?.[0] === 0.19
    let montague = false
    let drawing = false
    for (let i = 0; i < rows.length - 1; i++) {
      if (mask && mask[i] < min) {
        if (drawing) ctx.stroke()
        drawing = false
        continue
      }
      if (divider) {
        const inside = Math.abs(rows[i].station - origin) < 88
        if (inside !== montague) {
          if (drawing) ctx.stroke()
          drawing = false
          montague = inside
          const length = marker ? 0.19 : 3.6576
          ctx.setLineDash(inside ? [length, 14.6304 - length] : dash)
        }
      }
      if (!drawing) {
        ctx.beginPath()
        ctx.moveTo(...place(rows[i], u))
        const phase = road.way === 301865762 ? -5.7 : -2.9
        ctx.lineDashOffset = rows[i].station - (montague ? origin + phase + (marker ? 7.22 : -1.8288) : 0)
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
    if (local) ribbon(colors[pass], widths[pass] * 0.5, false)
    else line(0, road.width + widths[pass], colors[pass])
    return
  }
  ctx.lineCap = 'butt'
  // Cooler concrete with longitudinal paving seams and paired tire paths.
  if (local) ribbon(main ? '#606173' : '#505263', 0.12, true)
  else line(0, 2 * half + 0.32, main ? '#56586b' : '#4d5066')
  // On the two mainline decks the joints cross the travel lanes at
  // a skew. Colour the existing surface before drawing seams and paint.
  if (coyote && rows.some((p) => p.x > -3840 && p.x < -3660)) {
    ctx.save()
    ctx.beginPath()
    for (const p of rows) ctx.lineTo(...place(p, -road.width / 2))
    for (let i = rows.length - 1; i >= 0; i--) ctx.lineTo(...place(rows[i], road.width / 2))
    ctx.clip()
    ctx.translate(-3782, 1440)
    ctx.transform(1, 0, -1.2, 1, 0, 0)
    ctx.fillStyle = '#84828a'
    ctx.fillRect(0, -60, 50, 100)
    for (const x of [0, 50]) {
      ctx.fillStyle = '#494856'
      ctx.fillRect(x - 0.12, -60, 0.24, 100)
      ctx.fillStyle = '#b4aca6'
      ctx.fillRect(x + 0.12, -60, 0.12, 100)
    }
    ctx.restore()
  }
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
      if (coyote && lane === 1) {
        // Zanker to the 237/880 connector. Two-foot buffer including both stripes.
        for (const d of [-0.203, 0.203]) {
          line(u - 1.8 + d, 0.203, '#f3efe6')
          if (detail) line(u - 1.8 + 1.9 * d, 0.115, '#fffbe4', [0.16, 5.935])
        }
        continue
      }
      if (local?.run === 'SB' && road.hov && lane === 1 && local.s < 1280) {
        for (const d of [-0.18, 0.18])
          line(
            u - 1.8 + d,
            0.15,
            '#f4eee4',
            undefined,
            rows.map((r) => (r.station < 1280 ? 1 : 0)),
            0.5,
          )
        line(
          u - 1.8,
          0.16,
          '#dedcd7',
          [3.05, 9.14],
          rows.map((r) => (r.station >= 1280 ? 1 : 0)),
          0.5,
        )
      } else line(u - 1.8, 0.16, '#dedcd7', [3.05, 9.14], mask, -1)
      if (detail) line(u - 1.8, 0.13, '#fff8d7', [0.19, 12], mask, -1)
    }
  }
  for (const side of [-1, 1]) {
    const mask = side < 0 ? left : right
    const u = half * side
    line(u, 0.19, side < 0 ? '#ffc461' : '#e6e3db', undefined, mask, 0.52)
    if (!detail) continue
    if (!local || main) line(u + side * 0.38, 0.22, '#25283e77', [0.16, 0.24], mask, 1.1)
    line(u + side * 0.035, 0.115, side < 0 ? '#ffdf7a' : '#fffbe4', [0.2, 5.895], mask, 0.52)
    // The two edge stripes become a hatched gore as the lanes separate.
    // At Scott Creek this heuristic also paints across the outside rail.
    if (road.way === 8924810 && rows[0].station < 142) continue
    if (main || local || (road.way === 6319271 && rows[0].station < 112)) continue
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
  // The 2026 ortho shows one paired legend on each approach. Anchor
  // each word by easting and use the existing left lane's centerline.
  if (coyote && (road.way === 125343990 || road.way === 23011287)) {
    const east = rows[0].x < rows[1].x
    for (const word of ['EXPRESS', 'LANE']) {
      const x = word === 'EXPRESS' ? (east ? -3919 : -3921) : (east ? -3901 : -3939)
      for (let i = 1; i < rows.length; i++) {
        const a = rows[i - 1], b = rows[i]
        const t = (x - a.x) / (b.x - a.x)
        if (t < 0 || t >= 1) continue
        const [ax, az] = place(a, -half + 1.8), [bx, bz] = place(b, -half + 1.8)
        ctx.save()
        ctx.translate(ax + t * (bx - ax), az + t * (bz - az))
        ctx.rotate(Math.atan2(a.nz, a.nx))
        ctx.font = 'bold 100px Arial, sans-serif'
        ctx.scale((word === 'EXPRESS' ? 2.68 : 2.1) / ctx.measureText(word).width, 0.035)
        ctx.fillStyle = '#eee9df'
        ctx.textAlign = 'center'
        ctx.fillText(word, 0, 36)
        ctx.restore()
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
      if (!coyote && road.hov && k % 24 === 11) {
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
  // Project the sign faces onto the pavement in the same direction as
  // the sun. Keep both shadows in the tile and close-up texture passes.
  if (roads.some((r) => r.way === 123592889 || r.way === 185252022) &&
    (location.search.includes('daylight') || !new URLSearchParams(location.search).has('night'))) {
    for (const [x, z, width, skew] of [[-4085.5, 1476.5, 18.53, 0.135], [-3734, 1439, 6.74, 0.116]]) {
      ctx.save()
      ctx.transform(skew, 0.99, -1.5, 0.33, x, z)
      ctx.fillStyle = '#10112727'
      for (const inset of [-0.27, 0, 0.27]) ctx.fillRect(inset, inset, width - 2 * inset, 2.5 - 2 * inset)
      ctx.restore()
    }
  }
  for (const r of roads) {
    const stripe = plan.get(r)!
    if (stripe.rows[0].measured) calaverasPaint(ctx, stripe.rows)
  }
  if (roads.some((r) => r.way === 6319271 || (r.way === 986291462 && (r.station ?? 0) > 6200)))
    scottCreekPaint(ctx, resolution >= 2)
  if (roads.some(r => r.way === 8924810 || r.way === 1547347720 || r.way === 863756088 ||
    r.way === 1547646010 || r.way === 1452622523 || r.way === 1066647710))
    jacklinFork(ctx, resolution >= 2)
  ctx.restore()
}
// Paired bars cross the ramp sidewalk line, not the freeway. Keep the
// throat open between the loop stripes and the cross-street through lanes.
const walks: Partial<Record<Run, number>> = {
  S1: 568,
  S3: 237,
  S4: 71,
  S6: 52,
  N1: 437,
  N3: 180,
  N4: 54,
  N6: 75,
}
const noses: Partial<Record<Run, [number, number, number]>> = {
  S2: [51, 1, 1],
  N2: [14, 1, 1],
  N3: [31, -1, 1],
  S3: [36, -1, 1],
  N4: [206, -1, -1],
  S4: [279, -1, -1],
  N0: [27, -1, 1],
  S0: [108, -1, 1],
  N5: [398, 1, -1],
  S5: [328, 1, -1],
}
function calaverasPaint(ctx: Ink, rows: Section[]) {
  const code = rows[0].measured!.run
  const cross = walks[code],
    nose = noses[code]
  const locate = (d: number, paint: (a: Measured) => void) => {
    if (d < rows[0].station || d >= rows.at(-1)!.station) return
    const i = rows.findIndex((p) => p.station > d)
    if (i < 1) return
    const a = rows[i - 1],
      b = rows[i],
      t = (d - a.station) / (b.station - a.station)
    ctx.save()
    ctx.translate(a.x + t * (b.x - a.x), a.z + t * (b.z - a.z))
    ctx.rotate(Math.atan2(b.x - a.x, a.z - b.z))
    ctx.fillStyle = ctx.strokeStyle = '#e0dfd6'
    paint(a.measured!)
    ctx.restore()
  }
  if (cross)
    locate(cross, (p) => {
      for (const h of [-1.6, 1.6]) ctx.fillRect(-p.left + 0.15, h - 0.14, p.left + p.right - 0.3, 0.28)
    })
  if (nose)
    locate(nose[0], (p) => {
      const side = nose[1],
        forward = nose[2]
      ctx.translate(p.shift + side * p.lane * 0.5, 0)
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.lineTo(side * 1.65, -forward * 10)
      ctx.lineWidth = 0.24
      ctx.stroke()
    })
  if (code === 'N7') {
    const hi = Math.min(97, rows.at(-1)!.station)
    for (let d = 2; d < hi; d += 5)
      locate(d, () => {
        ctx.fillRect(0.02, -1.8, 0.15, 1.8)
      })
  }
  if (code === 'N1') {
    for (const [s, label] of [
      [325, 'YIELD'],
      [340, 'AHEAD'],
    ] as const)
      locate(s, (p) => {
        ctx.translate(p.shift, 0)
        ctx.font = 'bold 100px Arial'
        ctx.scale(2.75 / ctx.measureText(label).width, 0.036)
        ctx.textAlign = 'center'
        ctx.fillText(label, 0, 0)
      })
  }
  const arrows: Partial<Record<Run, number[]>> = {
    S0: [102, 203],
    S3: [159, 211],
    N3: [77, 135, 164],
    N1: [360],
  }
  for (const d of arrows[code] ?? [])
    locate(d, (p) => {
      ctx.translate(p.shift, 0)
      ctx.fillRect(-0.16, -0.5, 0.32, 3)
      ctx.beginPath()
      ctx.moveTo(-0.8, -0.4)
      ctx.lineTo(0, -2.6)
      ctx.lineTo(0.8, -0.4)
      ctx.fill()
    })
}
