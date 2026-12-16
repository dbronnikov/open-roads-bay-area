import * as T from 'three'
import type { Batches } from './batch'
import type { Flat } from './ground'
import { segDist, type Lot, type Point, type Road, type Segment, type Terrain } from './map'
import { halo, sign, streetName } from './signs'

type Block = (x: number, z: number, w: number, d: number, yaw?: number) => void
type Panel = { route?: string; cities: string[]; exit?: string; turn?: number; drop?: boolean }
type Gantry = { left: Panel; right?: Panel; legs: number[] }
type XY = [number, number]

const cream = '#fffbe5',
  green = '#00684f',
  gold = '#ffc53b'
const steel = '#988c9c',
  iron = '#595569',
  alloy = '#c4b9b5'

function through(s: Segment): Panel {
  const east = s.dx > 0,
    north = s.dz < 0
  const ref = s.road.ref
  if (ref === 'CA 237')
    return { route: east ? 'CA 237 East' : 'CA 237 West', cities: [east ? 'Milpitas' : 'Mountain View'] }
  const city = north ? (ref === 'I 880' ? 'Oakland' : 'Sacramento') : 'San Jose'
  return { route: ref + (north ? ' North' : ' South'), cities: [city] }
}

function exit(road: Road, turn: number, drop: boolean): Panel {
  const cities = (road.destination ?? '')
    .split(';')
    .filter(Boolean)
    .map((s) => streetName(s.trim()).replace(' Expressway', ' Expwy').replace(' Parkway', ' Pkwy'))
  const routes = road.destRef?.split(';')
  const route = routes && routes.length > 1 ? routes[0].split(' ').slice(0, 2).join(' ') : routes?.[0]
  return { cities: cities.slice(0, 2), route, turn, exit: road.exit, drop }
}

function side(s: Segment, t: number, u: number): XY {
  return [s.a[0] + t * s.dx - (u * s.dz) / s.l, s.a[1] + t * s.dz + (u * s.dx) / s.l]
}

function supportsAt(map: Terrain, s: Segment) {
  const [x, z] = side(s, 0.5, 0)
  const offset = s.road.width / 2 + 0.97
  if (map.near(x, z).some((r) => r.road.deck && segDist(r, x, z) < r.road.width / 2 + offset + 5)) return []
  return [-offset, offset].filter((u) => map.closest(...side(s, 0.5, u)).margin > 0.48)
}

// Walk upstream on the actual carriageway. This keeps advance signs on the
// approach, even with several intervening way splits or a curved alignment.
function guides(map: Terrain, previous: Map<Point, Segment>, next: Map<Point, Segment>) {
  const result = new Map<Segment, Gantry>()
  const noses = new Map<Segment, Panel>()
  for (const { p, arms } of map.junctions) {
    const approach = previous.get(p)
    if (approach?.road.freeway !== 'main') continue
    const forward = arms.filter((s) => s.a === p && s.road.freeway)
    const ramp = forward.find((s) => s.road.freeway === 'ramp' && s.road.ref !== approach.road.ref)
    const onward = forward.find((s) => s !== ramp)
    if (!ramp || !onward) continue
    const turn = Math.sin(ramp.heading - onward.heading) < 0 ? -1 : 1
    const diverge = exit(ramp.road, turn, approach.road.lanes > onward.road.lanes)
    const keep = onward.road.freeway === 'main' ? through(approach) : exit(onward.road, -turn, false)
    // Put the exit marker behind the painted gore, where there's room
    // between the diverging lanes for the panel and its crash cushions.
    let ahead = 0
    for (let s: Segment | undefined = ramp; s?.road.freeway === 'ramp' && ahead < 245; s = next.get(s.b)) {
      ahead += s.l
      if (s.road.deck) continue
      const [x, z] = side(s, 0.5, -turn * (s.road.width / 2 + 2.48))
      if (map.closest(x, z).margin < 2.2 || map.parking?.contains(x, z)) continue
      noses.set(s, diverge)
      break
    }
    let candidate: { seg: Segment; legs: number[]; score: number } | undefined
    let d = 0
    for (
      let s: Segment | undefined = approach;
      s && s.road.freeway === 'main' && d < 230;
      s = previous.get(s.a)
    ) {
      d += s.l
      if (s.road.deck || d < 45 || result.has(s)) continue
      const legs = supportsAt(map, s)
      if (!legs.length) continue
      const score = Math.abs(d - 135) + (legs.length === 1 ? 45 : 0)
      if (!candidate || score < candidate.score) candidate = { seg: s, legs, score }
    }
    if (candidate)
      result.set(candidate.seg, {
        left: turn < 0 ? diverge : keep,
        right: turn < 0 ? keep : diverge,
        legs: candidate.legs,
      })
  }
  // CA-237 west begins with a stack of connecting ramps. Confirm the
  // through route after the merge, before the western edge of the map.
  for (const s of previous.values()) {
    if (s.road.ref !== 'CA 237' || s.road.freeway !== 'main' || s.dx >= 0 || s.road.deck) continue
    const distance = (s.road.station ?? 0) + s.at
    if (distance <= 116 && distance + s.l > 116) {
      const legs = supportsAt(map, s)
      if (legs.length) result.set(s, { left: through(s), legs })
    }
  }
  return { signs: result, noses }
}

// Draw route shields and arrows as paths. They stay sharp on approach and
// don't depend on font coverage for highway symbols.
function artwork(panel: Panel, w: number, h: number, marker = false) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(w * (marker ? 150 : 96))
  canvas.height = Math.round((canvas.width * h) / w)
  const g = canvas.getContext('2d')!
  const scale = canvas.width / w
  g.scale(scale, scale)
  const text = (label: string, x: number, y: number, size: number, max: number, color = cream) => {
    g.font = '700 ' + size + 'px Barlow, Arial, sans-serif'
    g.fillStyle = color
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(label, x, y - size * 0.04, max)
  }
  function badge(ref: string, x: number, y: number, size: number) {
    const [route, number, dir] = ref.split(' ')
    g.save()
    g.translate(x, y)
    g.scale(size, size)
    g.lineWidth = 0.034
    g.strokeStyle = cream
    g.lineJoin = 'round'
    const state = route === 'CA'
    if (state) {
      g.beginPath()
      g.moveTo(-0.48, -0.36)
      g.quadraticCurveTo(0, -0.6, 0.48, -0.36)
      g.lineTo(0.54, 0.17)
      g.quadraticCurveTo(0, 0.79, -0.54, 0.17)
      g.closePath()
      g.fillStyle = '#006048'
      g.fill()
      g.stroke()
      text('CALIFORNIA', 0, -0.24, 0.128, 0.82)
    } else {
      g.beginPath()
      g.moveTo(0, -0.49)
      g.quadraticCurveTo(-0.22, -0.4, -0.48, -0.5)
      g.bezierCurveTo(-0.66, -0.1, -0.48, 0.39, 0, 0.5)
      g.bezierCurveTo(0.48, 0.39, 0.66, -0.1, 0.48, -0.5)
      g.quadraticCurveTo(0.22, -0.4, 0, -0.49)
      g.closePath()
      g.fillStyle = '#163e8c'
      g.fill()
      g.save()
      g.clip()
      g.fillStyle = '#c43041'
      g.fillRect(-0.6, -0.5, 1.2, 0.3)
      g.fillStyle = cream
      g.fillRect(-0.6, -0.214, 1.2, 0.025)
      g.restore()
      g.stroke()
      text('INTERSTATE', 0, -0.325, 0.134, 0.88)
    }
    text(number, 0, 0.079, 0.485, 0.86)
    if (dir) text(dir.toUpperCase(), 1.64, 0, 0.54, 1.93)
    g.restore()
  }
  function arrow(x: number, y: number, turn = 0, color = cream) {
    g.save()
    g.translate(x, y)
    g.rotate(turn ? turn * -Math.PI * 0.74 : 0)
    g.fillStyle = color
    g.beginPath()
    g.moveTo(-0.12, -0.35)
    g.lineTo(0.12, -0.35)
    g.lineTo(0.12, -0.06)
    g.lineTo(0.4, -0.06)
    g.lineTo(0, 0.37)
    g.lineTo(-0.4, -0.06)
    g.lineTo(-0.12, -0.06)
    g.closePath()
    g.fill()
    g.restore()
  }

  const tint = g.createLinearGradient(0, 0, 0, h)
  tint.addColorStop(0, '#005442')
  tint.addColorStop(0.68, green)
  tint.addColorStop(1, '#107a60')
  g.fillStyle = tint
  g.fillRect(0, 0, w, h)
  g.strokeStyle = cream
  g.lineWidth = 0.055
  g.beginPath()
  g.roundRect(0.09, 0.09, w - 0.18, h - 0.18, 0.15)
  g.stroke()
  if (marker && panel.turn) {
    text(panel.exit ? 'EXIT ' + panel.exit : 'EXIT', w / 2, 0.53, 0.72, w - 0.39)
    arrow(w / 2, 1.26, panel.turn)
  } else if (marker) {
    if (panel.route) badge(panel.route, w / 2 - 0.8, h * 0.5, 0.78)
  } else {
    const { cities, route, turn, drop } = panel
    if (route) {
      const direction = route.split(' ').length > 2
      const size = cities.length > 1 ? 0.98 : 1.22
      badge(route, w / 2 - (direction ? size : 0), 0.23 + size * 0.5, size)
    }
    const top = route ? (cities.length > 1 ? 1.22 : 1.5) : 0.28
    const interval = (h - top - 1.02) / Math.max(1, cities.length)
    cities.forEach((name, i) =>
      text(name, w / 2, top + interval * (i + 0.5), Math.min(0.91, interval * 0.97), w - 0.62),
    )
    if (turn) {
      const y = h - 0.58
      if (drop) {
        g.fillStyle = gold
        g.fillRect(0.14, h - 1.06, w - 0.28, 0.92)
        text('EXIT', w * 0.26, y, 0.64, w * 0.29, '#211d2d')
        text('ONLY', w * 0.74, y, 0.64, w * 0.31, '#211d2d')
      }
      arrow(w * 0.5, y, turn, drop ? '#211d2d' : cream)
    } else {
      arrow(w * 0.29, h - 0.58)
      arrow(w * 0.71, h - 0.58)
    }
  }
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

// A sign face owns its GPU texture for exactly the lifetime of its district.
function face(
  batch: Batches,
  panel: Panel,
  x: number,
  y: number,
  z: number,
  yaw: number,
  w: number,
  h: number,
  marker = false,
) {
  const texture = artwork(panel, w, h, marker)
  const board = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: texture }))
  board.position.set(x, y, z)
  board.rotation.y = yaw
  board.userData.release = () => {
    texture.dispose()
    board.material.dispose()
  }
  batch.attach(board)
}

function gantry(map: Terrain, batch: Batches, block: Block, s: Segment, plan: Gantry) {
  const [x, z] = side(s, 0.5, 0),
    y = map.height(x, z),
    yaw = -s.heading
  const add = batch.frame(x, y, z, yaw)
  const at = (u: number, h: number, t: number) => [
    x + Math.cos(yaw) * u + Math.sin(yaw) * t,
    y + h,
    z - Math.sin(yaw) * u + Math.cos(yaw) * t,
  ]
  const half = s.road.width / 2 + 1
  const w = Math.min(8.6, half - 0.85),
    h = 3.8,
    offset = half * 0.49
  for (const u of plan.legs) {
    const [a, b] = side(s, 0.5, u),
      foot = map.height(a, b) - y
    block(a, b, 0.93, 1.51, yaw)
    add('box', u, foot + 0.35, 0, 0.94, 1.36, 1.53, '#968594')
    add('box', u, foot + 1.08, 0, 0.81, 0.12, 1.48, iron)
    for (const side of [-1, 1])
      add('cylinder', u, (foot + 9.63) / 2, side * 0.49, 0.33, 7.52 - foot, 0.33, steel)
    for (let i = 0; i < 6; i++)
      batch.beam(
        at(u, foot + 1.18 + (i * (7.4 - foot)) / 6, i % 2 ? 0.49 : -0.49),
        at(u, foot + 1.18 + ((i + 1) * (7.4 - foot)) / 6, i % 2 ? -0.49 : 0.49),
        0.108,
        alloy,
      )
  }
  if (plan.legs.length === 1) {
    const u = plan.legs[0]
    for (const t of [-0.49, 0.49]) batch.beam(at(u, 3.48, t), at(u * 0.71, 7.06, t), 0.275, steel)
  }
  const bays = Math.ceil(half)
  // Box truss with four chords, alternating diagonal tubes and tie plates.
  for (const t of [-0.49, 0.49]) {
    for (const h of [7.06, 8.58]) batch.beam(at(-half - 0.23, h, t), at(half + 0.23, h, t), 0.217, steel)
    for (let i = 0; i < bays; i++) {
      const u = half * ((i * 2) / bays - 1)
      batch.beam(
        at(u, i % 2 ? 8.58 : 7.06, t),
        at(u + (2 * half) / bays, i % 2 ? 7.06 : 8.58, t),
        0.111,
        alloy,
      )
      if (t < 0) add('box', u, 7.06, 0, 0.12, 0.13, 1.17, iron)
    }
  }
  add('box', 0, 5.78, 0.44, 2 * half, 0.13, 1.17, iron)
  add('box', 0, 5.85, 0.96, 2 * half, 0.1, 0.14, alloy)
  for (const [i, panel] of [plan.left, plan.right].entries()) {
    if (!panel) continue
    const u = !plan.right ? 0 : i ? offset : -offset
    add('box', u, 7.86, 0.733, w + 0.06, h + 0.06, 0.157, '#405464')
    const [a, b, c] = at(u, 7.86, 0.852)
    face(batch, panel, a, b, c, yaw, w, h)
    for (const k of [-1, 1]) {
      const q = u + k * w * 0.248
      add('box', q, 7.86, 0.61, 0.145, h + 0.05, 0.14, alloy)
      // Short outriggers carry the sign-wash luminaires below each panel.
      add('box', q, 5.79, 1.35, 0.11, 0.104, 1.28, steel)
      add('box', q, 5.84, 1.91, 1.1, 0.187, 0.35, iron)
      add('box', q, 5.94, 1.91, 0.95, 0.043, 0.3, '#ffe7b1', 0, true)
    }
    if (panel.exit || panel.turn === -1) {
      const tab = panel.exit ? 'EXIT ' + panel.exit : 'LEFT'
      const left = panel.turn === -1
      const width = left ? 2.37 : 3.53
      const local = u + ((left ? -1 : 1) * (w - width)) / 2
      add('box', local, 10.21, 0.73, width + 0.04, 0.94, 0.166, iron)
      const [x, y, z] = at(local, 10.21, 0.854)
      sign(batch, x, y, z, yaw, width, 0.9, tab, left ? gold : green, left ? '#282333' : cream)
    }
  }
}

function exitMarker(map: Terrain, batch: Batches, block: Block, s: Segment, panel: Panel) {
  const [x, z] = side(s, 0.5, -panel.turn! * (s.road.width / 2 + 2.48))
  const y = map.height(x, z),
    yaw = -s.heading,
    add = batch.frame(x, y, z, yaw)
  for (const u of [-0.74, 0.74]) add('box', u, 1.04, 0, 0.126, 2.56, 0.12, iron)
  add('box', 0, 2.61, 0, 2.69, 1.9, 0.13, steel)
  face(batch, panel, x + 0.11 * Math.sin(yaw), y + 2.61, z + 0.11 * Math.cos(yaw), yaw, 2.63, 1.84, true)
  for (const [u, t] of [
    [-0.46, 0.57],
    [0.46, 0.57],
    [0, 1.33],
  ]) {
    add('cylinder', u, 0.34, t, 0.84, 0.9, 0.84, '#ffb227')
    add('cylinder', u, 0.79, t, 0.87, 0.086, 0.87, iron)
    add('cylinder', u, 0.55, t, 0.86, 0.145, 0.86, cream, 0, true)
  }
  block(x + 0.66 * Math.sin(yaw), z + 0.66 * Math.cos(yaw), 1.83, 2.23, yaw)
}

function light(map: Terrain, batch: Batches, decor: Flat, block: Block, s: Segment, t: number) {
  const [x, z] = side(s, t, s.road.width / 2 + 1.52)
  if (map.closest(x, z).margin < 0.86 || map.parking?.contains(x, z)) return
  if (map.near(x, z).some((r) => r.road.deck && segDist(r, x, z) < r.road.width / 2 + 5)) return
  const y = map.height(x, z),
    yaw = -s.heading,
    add = batch.frame(x, y, z, yaw)
  const h = s.road.freeway === 'main' ? 12.5 : 10.4
  add('cylinder', 0, 0.23, 0, 0.61, 0.91, 0.61, '#968693')
  add('cylinder', 0, 2.11, 0, 0.278, 3.16, 0.278, steel)
  add('cylinder', 0, (h + 3.15) / 2, 0, 0.188, h - 3.92, 0.188, steel)
  const [a, b] = side(s, t, s.road.width / 2 - 0.61)
  batch.beam([x, y + h - 1.79, z], [a, y + h, b], 0.152, steel)
  add('box', -2.92, h, 0, 1.73, 0.147, 0.147, steel)
  add('box', -3.88, h, 0, 1.45, 0.25, 0.52, iron)
  add('box', -3.88, h - 0.143, 0, 1.31, 0.108, 0.47, '#ffefce', 0, true)
  const [u, v] = side(s, t, s.road.width / 2 - 2.36)
  halo(batch, u, y + h - 0.27, v, 4.27, '#ffac5e', 0.86)
  decor.lights.push([u, v, 15.5])
  block(x, z, 0.3, 0.3)
}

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
  function span(s: Segment, a: Row, b: Row, dir: number, main: boolean) {
    const median = main && dir < 0
    const shape = median ? divider : rail
    const dx = b.x - a.x,
      dz = b.z - a.z
    const length = Math.hypot(dx, dz)
    if (length < 0.2) return
    block((a.x + b.x) / 2, (a.z + b.z) / 2, median ? 0.61 : 0.2, length, -Math.atan2(dx, -dz))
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
    const distance = (s.road.station ?? 0) + s.at
    const pitch = median ? 12 : 3
    for (let i = Math.ceil(distance / pitch); i * pitch < distance + s.l; i++) {
      const t = (i * pitch - distance) / s.l
      const add = batch.frame(a.x + dx * t, a.y + (b.y - a.y) * t, a.z + dz * t, -s.heading)
      if (!median) add('box', dir * 0.161, 0.27, 0, 0.157, 0.92, 0.133, '#665c70')
      else add('box', 0, 0.943, 0, 0.237, 0.032, 0.082, '#685e70')
      if (!median && i % 4) continue
      const h = median ? 1.025 : 0.79
      add('box', 0, h, 0, 0.174, 0.193, 0.117, '#463b53')
      add('box', 0, h, 0, 0.121, 0.103, 0.15, dir < 0 ? '#ffb94e' : '#fff2d9', 0, true)
    }
  }
  function finish() {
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

function routeMarker(map: Terrain, batch: Batches, block: Block, s: Segment, t: number, main: boolean) {
  const panel = main ? through(s) : { route: s.road.destRef, cities: [] }
  if (!panel.route || panel.route.includes(';') || panel.route.split(' ').length < 3) return
  const [x, z] = side(s, t, s.road.width / 2 + 2.32)
  if (map.closest(x, z).margin < 1.5 || map.parking?.contains(x, z)) return
  const y = map.height(x, z),
    yaw = -s.heading,
    add = batch.frame(x, y, z, yaw)
  for (const u of [-0.9, 0.9]) add('box', u, 1.21, 0, 0.103, 3, 0.09, steel)
  add('box', 0, 2.87, 0, 2.89, 1.4, 0.128, iron)
  face(batch, panel, x + 0.12 * Math.sin(yaw), y + 2.87, z + 0.12 * Math.cos(yaw), yaw, 2.85, 1.37, true)
  if (!main) {
    add('box', 0, 3.93, 0, 2.89, 0.75, 0.128, iron)
    sign(
      batch,
      x + 0.12 * Math.sin(yaw),
      y + 3.93,
      z + 0.12 * Math.cos(yaw),
      yaw,
      2.85,
      0.73,
      'FREEWAY ENTRANCE',
      green,
    )
  }
  block(x, z, 1.9, 0.13, yaw)
}

export function freewayPlan(map: Terrain, homes: Lot[]) {
  const previous = new Map<Point, Segment>(),
    next = new Map<Point, Segment>()
  const entries = new Set<Point>()
  for (const s of map.segments) {
    if (!s.road.freeway) continue
    if (!previous.has(s.b) || s.road.freeway === 'main') previous.set(s.b, s)
    if (!next.has(s.a) || s.road.freeway === 'main') next.set(s.a, s)
  }
  for (const j of map.junctions) if (j.arms.some((s) => !s.road.freeway)) entries.add(j.p)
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
  const { signs, noses } = guides(map, previous, next)
  const supports = [...signs.keys()]
  return (batch: Batches, decor: Flat, block: Block, key: number) => {
    const segments = map.segmentTiles.get(key)?.filter((s) => s.road.freeway && !s.road.deck)
    if (!segments?.length) return
    const rails = barriers(batch, block, segments[0].a[0], segments[0].a[1])
    for (const s of segments) {
      const main = s.road.freeway === 'main'
      const plan = signs.get(s)
      if (plan) gantry(map, batch, block, s, plan)
      const marker = noses.get(s)
      if (marker) exitMarker(map, batch, block, s, marker)
      for (const dir of [-1, 1]) {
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
      const distance = (s.road.station ?? 0) + s.at
      const interval = main ? 79 : 106
      const d = interval - (distance % interval)
      if (d <= s.l && !supports.some((g) => segDist(g, s.a[0], s.a[1]) < 11))
        light(map, batch, decor, block, s, d / s.l)
      if (main) {
        const at = 716 - ((distance + 149) % 716)
        if (at <= s.l && !supports.some((g) => segDist(g, s.a[0], s.a[1]) < 90))
          routeMarker(map, batch, block, s, at / s.l, true)
      } else if (distance <= 24 && distance + s.l > 24) {
        let start = s
        while (start.road.station || start.at) {
          const prev = previous.get(start.a)
          if (
            !prev ||
            prev.road.freeway !== 'ramp' ||
            (prev.road.station ?? 0) + prev.at >= (start.road.station ?? 0) + start.at
          )
            break
          start = prev
        }
        if (entries.has(start.a)) routeMarker(map, batch, block, s, (24 - distance) / s.l, false)
      }
    }
    rails.finish()
  }
}
