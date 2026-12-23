import { jacklinScreen } from './jacklinScreen'
import { coyoteSigns } from './coyoteSigns'
import { calaverasEdges, replacesEdge, type EdgeSegment } from './calaverasEdges'
import * as T from 'three'
import type { Batches } from './batch'
import type { Flat } from './ground'
import { bucket, segDist, type Lot, type Point, type Segment, type Terrain } from './map'

type Block = (x: number, z: number, w: number, d: number, yaw?: number, rail?: boolean) => void
// Cross sections (outward offset, height, tint on the face above). A cast
// concrete profile on the median and two folded ridges in the steel rail.
const divider = [
  [-0.34, -0.22, 0x504c61],
  [-0.34, 0.13, 0x877e8f],
  [-0.19, 0.39, 0x9e95a0],
  [-0.116, 0.94, 0xe7ceb6],
  [0.116, 0.94, 0x8b8698],
  [0.19, 0.39, 0x776c7e],
  [0.34, 0.13, 0x474458],
  [0.34, -0.22, 0],
]
const rail = [
  [0.04, 0.41, 0x807890],
  [-0.04, 0.47, 0xdbc6bb],
  [0.053, 0.57, 0x68647c],
  [-0.04, 0.67, 0xaa9fb0],
  [0.036, 0.75, 0xe6d0c0],
  [0.126, 0.75, 0],
]
const pairedRail = [
  [-0.17, 0.41, 0x807890],
  [-0.26, 0.48, 0xd1bdad],
  [-0.17, 0.57, 0x65637b],
  [-0.26, 0.67, 0xaf9fae],
  [-0.18, 0.75, 0xddcfbd],
  [0.18, 0.75, 0xaf9fae],
  [0.26, 0.67, 0x65637b],
  [0.17, 0.57, 0xd1bdad],
  [0.26, 0.48, 0x807890],
  [0.17, 0.41, 0],
]
// Coyote Creek bridge parapet, fitted inside the steel rail envelope.
// Only the profile changes. Keep the rail solver's original center and width.
const parapet = [
  [-0.10, -0.20, 0x655f6c],
  [-0.10, 0.12, 0x948b8b],
  [-0.04, 0.36, 0xaaa19e],
  [-0.02, 0.85, 0xd6c7b4],
  [-0.04, 0.89, 0xffe6c8],
  [0.10, 0.89, 0x887f88],
  [0.10, -0.20, 0],
]
const paint = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })

type Row = { x: number; y: number; z: number; rx: number; rz: number }

// Align successive cross sections across cell boundaries. A common normal
// at each bend prevents the concrete from opening up on the outside radius.
function edge(
  map: Terrain,
  s: Segment,
  start: boolean,
  adjacent: Segment | undefined,
  side: number,
): Row | undefined {
  const p = start ? s.a : s.b
  const neighbor = adjacent && adjacent.road.freeway === s.road.freeway ? adjacent : s
  const a = -s.dz / s.l,
    b = s.dx / s.l,
    c = -neighbor.dz / neighbor.l,
    d = neighbor.dx / neighbor.l
  const scale = side / Math.max(1.5, 1 + a * c + b * d)
  const rx = (a + c) * scale,
    rz = (b + d) * scale
  // A lane change in the data is a step in width. Ease the shoulder out to
  // the wider pavement so the end of a lane never punches a hole in the rail.
  let shoulder = Math.max(s.road.width, neighbor.road.width) / 2
  if (s.road.freeway === 'main') {
    for (const r of map.near(p[0], p[1])) {
      if (
        r.road.ref !== s.road.ref ||
        r.road.freeway !== 'main' ||
        r.road.width <= shoulder * 2 ||
        r.dx * s.dx + r.dz * s.dz <= 0
      )
        continue
      shoulder = Math.max(shoulder, r.road.width / 2 - segDist(r, p[0], p[1]) / 7)
    }
  }
  let u = shoulder + 0.5
  // On the Nimitz the two broad shoulders often overlap. Build a single
  // shared divider in the remaining space, once from the northbound chain.
  if (side < 0 && s.road.freeway === 'main' && s.road.ref === 'I 880') {
    let far = Infinity
    for (const r of map.near(p[0], p[1])) {
      if (r.road.ref !== 'I 880' || r.road.freeway !== 'main' || r.road.deck || r.dz * s.dz >= 0) continue
      far = Math.min(far, segDist(r, p[0], p[1]) - r.road.width / 2)
    }
    const gap = far - shoulder
    if (gap < -2.8 || (gap < 2 && s.dz > 0)) return
    if (gap < 1) u = shoulder + gap / 2
  }
  const x = p[0] + u * rx,
    z = p[1] + u * rz
  return { x, z, y: map.height(x, z), rx, rz }
}

function clear(map: Terrain, x: number, z: number, shared: boolean) {
  for (const r of map.near(x, z)) {
    if (r.road.deck) continue
    const allowance = shared && r.road.ref === 'I 880' && r.road.freeway === 'main' ? -1.4 : 0.24
    if (segDist(r, x, z) < r.road.width / 2 + allowance) return false
  }
  return true
}

function barriers(batch: Batches, block: Block, x: number, z: number) {
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = []
  const color = new T.Color()
  let screen: ReturnType<typeof jacklinScreen> | undefined
  function span(s: Segment, a: Row, b: Row, dir: number, main: boolean, local?: EdgeSegment) {
    const median = local ? local.material === 'concrete' : main && dir < 0
    const pair = local?.material === 'paired'
    const xMid = (a.x + b.x) / 2
    const bridge = main && s.road.ref === 'CA 237' && dir > 0 &&
      (s.dx > 0 ? xMid > -3817 && xMid < -3717 : xMid > -3754 && xMid < -3689)
    // South edge of the McCarthy exit, beside the paved path.
    const fence = dir > 0 && xMid > -3970 && xMid < -3696 &&
      [5019868, 26297399, 393495076].includes(s.road.way)
    const shape = bridge || fence ? parapet : median ? divider : pair ? pairedRail : rail
    const dx = b.x - a.x,
      dz = b.z - a.z
    const length = Math.hypot(dx, dz)
    if (length < (local ? 0.04 : 0.2)) return
    const yaw = -Math.atan2(dx, -dz)
    block(
      (a.x + b.x) / 2,
      (a.z + b.z) / 2,
      local?.width ?? (median ? 0.61 : 0.2),
      length,
      yaw,
      local?.material !== 'cushion',
    )
    if (main && dir > 0 && s.road.ref === 'I 680' && s.dz > 0 &&
      (screen ??= jacklinScreen(x, z)).span(s, a, b)) return
    if (local?.material === 'cushion') {
      const n = Math.ceil(length / 0.94)
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n
        const add = batch.frame(a.x + dx * t, a.y + (b.y - a.y) * t, a.z + dz * t, yaw)
        add('cylinder', 0, 0.43, 0, 0.86, 0.91, 0.86, '#383744')
        add('cylinder', 0, 0.89, 0, 0.88, 0.07, 0.88, '#59515b')
        if (local.at < 0.1 && !k) {
          add('box', 0, 0.51, 0.43, 0.86, 0.75, 0.04, '#e8a433')
          for (const side of [-1, 1]) add('box', 0.22 * side, 0.5, 0.46, 0.12, 0.71, 0.05, '#302f3a')
        }
      }
      return
    }
    // One strip mesh per district. No individual draw call per rail or post.
    for (let i = 1; i < shape.length; i++) {
      const j = positions.length / 3
      color.setHex(shape[i - 1][2])
      if (median) color.multiplyScalar(0.99 + 0.035 * Math.sin(s.a[0] * 2 + s.a[1]))
      for (const k of [i - 1, i]) {
        const [u, h] = shape[k]
        for (const p of [a, b]) {
          positions.push(p.x - x + u * p.rx, p.y + h, p.z - z + u * p.rz)
          colors.push(color.r, color.g, color.b)
        }
      }
      indices.push(j, j + 1, j + 3, j, j + 3, j + 2)
    }
    const distance = local?.at ?? (s.road.station ?? 0) + s.at
    if (bridge || fence) {
      if (fence) {
        for (const h of [1.02, 1.9])
          batch.beam([a.x, a.y + h, a.z], [b.x, b.y + h, b.z], 0.042, '#545160', 'box')
        const posts = Math.ceil(length / 3.1)
        for (let i = 0; i < posts; i++) {
          const t = i / posts
          batch.shape('box', a.x + dx * t, a.y + (b.y - a.y) * t + 1.39, a.z + dz * t,
            0.059, 1.08, 0.059, '#494859', yaw)
        }
      }
      return
    }
    const pitch = median ? 12 : 3
    const extent = local?.length ?? s.l
    for (let i = Math.ceil(distance / pitch); i * pitch < distance + extent; i++) {
      const t = (i * pitch - distance) / extent
      const add = batch.frame(a.x + dx * t, a.y + (b.y - a.y) * t, a.z + dz * t, local ? yaw : -s.heading)
      if (!median)
        add('box', pair ? 0 : dir * (local ? 0.065 : 0.161), 0.27, 0, 0.157, 0.92, 0.133, '#665c70')
      else add('box', 0, 0.943, 0, 0.237, 0.032, 0.082, '#685e70')
      if (!median && i % 4) continue
      const h = median ? 1.025 : 0.79
      add('box', 0, h, 0, 0.174, 0.193, 0.117, '#463b53')
      add('box', 0, h, 0, 0.121, 0.103, 0.15, dir < 0 ? '#ffb94e' : '#fff2d9', 0, true)
    }
  }
  function finish() {
    screen?.finishCell(batch)
    if (!indices.length) return
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    geometry.setIndex(indices)
    const rails = new T.Mesh(geometry, paint)
    rails.position.set(x, 0, z)
    batch.attach(rails)
  }
  return { span, finish }
}

import { greathouse } from './greathouse'

// Step precast noise walls with the slope only on residential frontages.
function soundWall(map: Terrain, batch: Batches, block: Block, a: Row, b: Row) {
  const ax = a.x + a.rx * 4.8,
    az = a.z + a.rz * 4.8,
    bx = b.x + b.rx * 4.8,
    bz = b.z + b.rz * 4.8
  const x = (ax + bx) / 2,
    z = (az + bz) / 2,
    d = Math.hypot(bx - ax, bz - az)
  if (d < 0.25 || map.closest(x, z).margin < 3.2 || map.parking?.contains(x, z)) return
  const yaw = -Math.atan2(bx - ax, az - bz)
  const y = Math.round(map.height(x, z) * 4) / 4
  const add = batch.frame(x, y, z, yaw)
  add('box', 0, 1.03, 0, 0.36, 4.28, d + 0.08, '#b28a7c')
  add('box', 0, 3.18, 0, 0.49, 0.17, d + 0.05, '#dfb097')
  for (const h of [0.66, 2.63]) add('box', 0, h, 0, 0.381, 0.16, d + 0.09, '#8e6e6a')
  add('box', 0, 1.11, d / 2, 0.53, 4.53, 0.41, '#987165')
  add('box', 0, 3.39, d / 2, 0.61, 0.1, 0.5, '#d6ab92')
  block(x, z, 0.48, d, yaw)
}

export function freewayPlan(map: Terrain, homes: Lot[]) {
  const { spans } = calaverasEdges(map)
  const previous = new Map<Point, Segment>(),
    next = new Map<Point, Segment>()
  for (const s of map.segments) {
    if (!s.road.freeway) continue
    if (!previous.has(s.b) || s.road.freeway === 'main') previous.set(s.b, s)
    if (!next.has(s.a) || s.road.freeway === 'main') next.set(s.a, s)
  }
  const walls = new Set<Segment>()
  for (const { home, ring } of homes) {
    if (!home) continue
    const x = ring.reduce((sum, p) => sum + p[0], 0) / ring.length
    const z = ring.reduce((sum, p) => sum + p[1], 0) / ring.length
    for (const s of map.near(x, z)) {
      if (s.road.freeway !== 'main' || s.road.deck || segDist(s, x, z) > 45) continue
      if ((z - s.a[1]) * s.dx - (x - s.a[0]) * s.dz > s.l * (s.road.width / 2 + 8)) walls.add(s)
    }
  }
  return (batch: Batches, decor: Flat, block: Block, key: number) => {
    const segments = map.segmentTiles.get(key)?.filter((s) => s.road.freeway && !s.road.deck)
    if (!segments?.length) return
    if (key >= bucket(-4075, 1493) && key <= bucket(-3646, 1438)) coyoteSigns(batch, map, key, decor)
    const rails = barriers(batch, block, segments[0].a[0], segments[0].a[1])
    for (const s of segments) {
      const main = s.road.freeway === 'main'
      for (const span of spans.get(s) ?? []) {
        const dir =
          span.id.startsWith('SB') ||
          span.id.startsWith('S2') ||
          span.id === 'S3-114' ||
          span.id === 'S5-0' ||
          span.id === 'N3-72'
            ? -1
            : 1
        const normal = { rx: span.nx * dir, rz: span.nz * dir }
        rails.span(s, { ...span.a, ...normal }, { ...span.b, ...normal }, dir, main, span)
      }
      for (const dir of [-1, 1]) {
        if (replacesEdge(s, dir)) continue
        const a = edge(map, s, true, previous.get(s.a), dir)
        const b = edge(map, s, false, next.get(s.b), dir)
        // Leave the whole fan open at ramp mouths, exits, and lane merges.
        // A nearby deck may cross overhead without obstructing the barrier.
        const shared = main && dir < 0 && s.road.ref === 'I 880' && s.dz < 0
        if (
          !a ||
          !b ||
          !clear(map, a.x, a.z, shared) ||
          !clear(map, b.x, b.z, shared) ||
          !clear(map, (a.x + b.x) / 2, (a.z + b.z) / 2, shared)
        )
          continue
        rails.span(s, a, b, dir, main)
        if (dir > 0 && walls.has(s)) soundWall(map, batch, block, a, b)
      }
    }
    rails.finish()
    greathouse(key, map, batch, block)
  }
}
