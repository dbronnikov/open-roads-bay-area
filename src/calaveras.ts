// Exit 8 only. Distances in metres along the *original* baked ways.
// Right is positive in direction of travel. See i680-calaveras/evidence for
// measurement dates, measurement precision and uncertain rail terminals.
import type { Hit, Point, Road, Segment, Streets, Terrain } from './map.ts'
import type { TrafficControl } from './controls.ts'

export const runs = {
  SB: [848429239, 848429238, 156651843, 51383539, 51383535, 123867451, 1452587440],
  NB: [848470411, 123867452, 51383538, 51383537, 552389448, 942205181, 1547347719],
  S0: [8926663, 552389450],
  S1: [360947468],
  S2: [93631240],
  SD: [93631330],
  S3: [8927438],
  S4: [8926666],
  S5: [93631344],
  S6: [8927038],
  N0: [8923507],
  N1: [360947417],
  N2: [93630953],
  ND: [93631297],
  N3: [8926661],
  N4: [8927440],
  N5: [93631290],
  N6: [8923997],
  N7: [552389447, 393490098],
} as const
export type Run = keyof typeof runs
const byWay = new Map<number, Run>()
for (const key of Object.keys(runs) as Run[]) for (const id of runs[key]) byWay.set(id, key)
export const calaverasDeck = (id: number) =>
  id === 51383539 || id === 51383538 || id === 93631330 || id === 93631297
export const calaverasStreet = (id: number) =>
  id === 366811609 || id === 157811555 || id === 125343963 || id === 4336096

// Fit a smooth lane axis on each loop, preserving the graph and the throat
// at either end. In the SW curve the old axis actually crossed the rail.
const correction: Partial<Record<Run, number[]>> = {
  S3: [0, 0.6, 0.4, 1.1, 1.6, 2.1, 1.8, 1.2, 0.5, -0.4, -0.6, 0, 0],
  S4: [0, 0, 1.2, 1.4, 1.4, 0.8, 0.2, -0.7, -1, -1, -1, 0.5, 0],
  N3: [0, 0, -0.4, -1, -1.1, -0.7, -0.2, 0.9, 1, 0, 0],
  N4: [0, 0, -1.4, -1.1, -0.2, 1.3, 1.8, 1.8, 1.2, 0.3, 0],
}
export type Section = { run: Run; s: number; lane: number; shift: number; left: number; right: number }
export type Limits = [number, number][]

export function interp(values: Limits, s: number) {
  let [a, x] = values[0]
  if (s <= a) return x
  for (let i = 1; i < values.length; i++) {
    const [b, y] = values[i]
    if (s <= b) return x + ((y - x) * (s - a)) / (b - a)
    a = b
    x = y
  }
  return x
}
// Offset of marked travel surface, plus left/right shoulder beyond the
// fog lines. Ties and taper ends are estimates, deliberately left open.
type Profile = [number, number, number, number, number][] // s, shift, lane, left, right
const profiles: Record<Run, Profile> = {
  SB: [
    [0, 0, 3.6, 2, 2],
    [88, 0, 3.64, 2.7, 2.6],
    [200, -1.4, 3.65, 3, 2.8],
    [575, -1.7, 3.65, 3.3, 3],
    [800, -1.8, 3.65, 4.8, 3.1],
    [890, -1.8, 3.65, 5, 3.1],
    [1130, -1.75, 3.65, 5, 3.3],
    [1300, -1.2, 3.64, 4, 3],
    [1490, 0.2, 3.6, 2.5, 2.8],
    [1559, 0, 3.6, 2, 2],
  ],
  NB: [
    [0, 0, 3.6, 2, 2],
    [75, -0.3, 3.65, 3.4, 2.9],
    [196, -1, 3.65, 3.4, 3],
    [410, -0.9, 3.65, 3.5, 3],
    [625, 0.15, 3.65, 6.9, 3.2],
    [682, 0.15, 3.65, 6.9, 3.2],
    [875, -1, 3.65, 4.5, 3],
    [1150, -0.5, 3.65, 3.8, 3],
    [1310, 0.25, 3.65, 3.5, 2.5],
    [1552, 0, 3.6, 2, 2],
  ],
  S0: [
    [0, 0, 3.65, 1, 1.7],
    [40, 3.8, 3.7, 1, 2.7],
    [100, 1.7, 3.7, 1.1, 2.7],
    [150, 1.2, 4.3, 1, 2.8],
    [210, 1.5, 6.9, 1.1, 2.6],
    [236, 1.7, 7.5, 1.3, 2.6],
  ],
  S1: [
    [0, 1.7, 4, 1.3, 2.6],
    [36, 2.3, 3.9, 1.4, 2.7],
    [175, -0.2, 3.8, 1.4, 2.7],
    [280, -0.2, 3.8, 1.4, 2.7],
    [400, 1, 3.8, 1.3, 2.6],
    [520, 0.3, 3.9, 1, 2.1],
    [570, 1.3, 5.9, 1.1, 1.6],
    [640, 0, 3.7, 0.7, 0.8],
  ],
  S2: [
    [0, 1.7, 4, 1.3, 2.6],
    [75, 1.5, 3.75, 1.6, 2.8],
    [274, 0.5, 3.7, 0.6, 2.8],
    [460, 0.6, 3.7, 0.7, 2.8],
    [510, 0, 7.2, 1, 2.8],
  ],
  S3: [
    [0, 0, 7.2, 1, 2.8],
    [38, 0, 3.95, 1.4, 2.7],
    [110, 0, 3.85, 1.1, 2.3],
    [142, 0, 3.85, 0.7, 2.4],
    [198, 0, 3.9, 1.45, 2.6],
    [261, 0, 3.8, 1.1, 1.9],
    [300, 0, 3.7, 0.5, 1],
  ],
  S4: [
    [0, 0, 3.7, 0.5, 1.1],
    [55, 0, 3.9, 1.3, 2.2],
    [180, 0, 3.95, 1.4, 2.6],
    [268, 0, 3.9, 1.2, 2.7],
    [300, 0, 7.2, 1, 2.8],
  ],
  SD: [[0, 0, 7.2, 1, 2.8]],
  S5: [
    [0, 0, 7.2, 1, 2.8],
    [45, 0.12, 3.75, 0.6, 2.8],
    [230, 0.25, 3.8, 0.55, 2.8],
    [325, 0.4, 3.8, 1.5, 2.6],
    [420, 0.6, 3.7, 2.1, 1.9],
    [500, 0, 3.7, 2, 1],
    [537, 0, 3.7, 1, 1.5],
  ],
  S6: [
    [0, 0, 4.25, 0.6, 1.2],
    [62, -1.25, 4.25, 1.1, 2.4],
    [210, -0.7, 4.25, 1, 2.5],
    [270, -1.35, 4.25, 1, 2.5],
    [385, 0.5, 4.25, 1.1, 2.6],
    [475, 1.4, 4.25, 1.1, 2.65],
    [555, 1.2, 4.25, 1, 2.7],
    [625, 0, 4.25, 1, 2.8],
    [670, 0, 4.25, 1.3, 2.7],
    [740, 0, 4.25, 1.2, 2.4],
    [796, 0, 4.25, 1.2, 1],
  ],
  N0: [
    [0, 0, 4.1, 1, 1],
    [45, -0.9, 4.6, 1.2, 2.7],
    [95, -1.9, 4.65, 1.2, 2.7],
    [145, 0, 4.7, 1, 2.7],
    [184, 1, 5.6, 1, 2.7],
    [208, 1.2, 6.5, 1, 2.7],
  ],
  N1: [
    [0, 1.2, 4.5, 1, 2.7],
    [35, 0, 4.5, 1, 2.7],
    [138, 1.2, 4.5, 1.1, 2.7],
    [212, 0.6, 4.5, 1, 2.4],
    [330, -0.2, 4.5, 1.2, 2.6],
    [414, 0.35, 4.5, 1, 2],
    [493, 0, 4.5, 0.5, 1],
  ],
  N2: [
    [0, 1.2, 5, 1, 2.7],
    [35, 0.9, 3.75, 1, 2.5],
    [150, 1, 3.75, 1.2, 2.5],
    [275, 0.1, 3.65, 1.2, 2.5],
    [377, -0.8, 3.65, 1.45, 2.65],
    [417, 0, 7.2, 1.6, 3.4],
  ],
  N3: [
    [0, 0, 7.2, 1.6, 3.4],
    [36, 0, 5.45, 1.2, 2.5],
    [82, 0, 5.5, 1.1, 2.45],
    [148, 0, 5.5, 1.2, 2.35],
    [192, 0, 5.25, 1.3, 1.6],
    [228, 0, 3.7, 0.7, 1.2],
  ],
  N4: [
    [0, 0, 3.7, 0.7, 1.1],
    [40, 0, 5.35, 1.2, 2.4],
    [190, 0, 5.5, 1.2, 2.5],
    [232, 0, 7.2, 1.6, 3.4],
  ],
  ND: [[0, 0, 7.2, 1.6, 3.4]],
  N5: [
    [0, 0, 7.2, 1.6, 3.4],
    [35, -0.85, 3.75, 1.1, 2.3],
    [165, -0.9, 3.7, 1.2, 2.3],
    [255, 0.85, 3.7, 1.2, 2.3],
    [372, 0.5, 3.7, 1.4, 2.75],
    [435, 0.3, 3.7, 1.4, 2],
    [445, 0, 7.35, 1.15, 2.5],
  ],
  N6: [
    [0, 0, 4.15, 1, 1],
    [42, 1.9, 4.15, 1.2, 2.6],
    [95, 1.3, 4.15, 1.2, 2.6],
    [155, 2.1, 4.15, 1.2, 2.6],
    [280, 1, 4.15, 1.2, 2.6],
    [450, 0.4, 4.15, 1.2, 2.6],
    [515, 0.35, 4.15, 1.2, 2.5],
    [568, 0, 4.15, 1.15, 2.5],
  ],
  N7: [
    [0, 0, 7.35, 1.15, 2.5],
    [32, 0.1, 7.45, 1.2, 2.5],
    [58, 0.35, 7.15, 1.2, 2.2],
    [92, 0.4, 4.85, 1.3, 2.7],
    [145, 0.4, 4.2, 1.3, 2.7],
    [200, 0, 3.7, 1.2, 2.4],
    [247, 0, 3.6, 1.1, 1.2],
  ],
}
function profile(run: Run, s: number, lanes: number): Section {
  const rows = profiles[run]
  let i = 0
  while (i + 1 < rows.length && s > rows[i + 1][0]) i++
  const a = rows[i],
    b = rows[i + 1] ?? a
  const f = a === b ? 0 : (s - a[0]) / (b[0] - a[0])
  const read = (j: number) => a[j] + (b[j] - a[j]) * f
  const lane = read(2),
    shift = read(1) - axisCorrection(run, s),
    half = lane * lanes * 0.5
  return { run, s, lane, shift, left: half + read(3) - shift, right: half + read(4) + shift }
}

// Approach corrections fade to the common graph nodes. These are separate
// from the loop fits, whose coordinates above are already lane-relative.
const axes: Partial<Record<Run, Limits>> = {
  S0: [
    [0, 0],
    [38, 3.3],
    [115, 1.55],
    [178, 1.1],
    [206, 1.25],
    [235, 0],
  ],
  S1: [
    [0, 0],
    [42, 2.15],
    [125, 0.5],
    [230, -0.3],
    [325, 0.1],
    [420, 1],
    [526, 0.15],
    [578, 1.15],
    [640, 0],
  ],
  S2: [
    [0, 0],
    [37, 1.6],
    [170, 1],
    [284, 0.5],
    [450, 0.65],
    [505, 0],
  ],
  S5: [
    [0, 0],
    [96, 0.35],
    [202, 0.2],
    [370, 0.52],
    [455, 0.75],
    [498, 1.15],
    [535, 0],
  ],
  S6: [
    [0, 0],
    [63, -1.2],
    [188, -0.6],
    [274, -1.4],
    [352, -0.5],
    [449, 1.37],
    [549, 1.24],
    [604, 0],
    [796, 0],
  ],
  N0: [
    [0, 0],
    [35, -0.4],
    [83, -1.88],
    [120, -1.3],
    [175, 0.7],
    [208, 0],
  ],
  N1: [
    [0, 0],
    [50, 0.05],
    [142, 1.16],
    [271, 0.1],
    [349, -0.2],
    [415, 0.3],
    [493, 0],
  ],
  N2: [
    [0, 0],
    [45, 0.9],
    [170, 1.04],
    [287, 0],
    [366, -0.7],
    [416, 0],
  ],
  N5: [
    [0, 0],
    [35, -0.84],
    [145, -1],
    [220, 0.6],
    [278, 0.85],
    [345, 0.6],
    [432, 0],
  ],
  N6: [
    [0, 0],
    [30, 0.5],
    [61, 1.9],
    [92, 1.25],
    [162, 2.05],
    [226, 1.32],
    [365, 0.86],
    [470, 0.4],
    [552, 0],
  ],
}
export function axisCorrection(run: Run, s: number) {
  const a = axes[run]
  return a ? interp(a, s) : 0
}

// Use the same original station for both ends of every segment, even where
// a road was split at an unnamed access node or lane axes were adjusted.
const stations = new WeakMap<Road, { run: Run; s: number[] }>()
export function surveySection(road: Road, index: number) {
  const data = stations.get(road)
  if (!data) return
  return profile(data.run, data.s[index], road.lanes)
}
const prepared = new WeakSet<Point[]>()
export function prepareCalaveras(data: Streets) {
  if (prepared.has(data.points)) return
  prepared.add(data.points)
  const cursors = new Map<Run, number>()
  const loops = new Map<Run, Map<Point, number>>()
  for (const r of data.profiles) {
    if (calaverasStreet(r.way) && r.lanes === 3) r.width = 10.8
    const run = byWay.get(r.way)
    if (!run) continue
    // Use per-way profile stations where a collector continues across way
    // boundaries. The last segment of S6 resets at the final on-ramp join.
    const s = [
      run === 'SB'
        ? (r.station ?? 0) - 3080.45
        : run === 'NB'
          ? (r.station ?? 0) - 2272.81
          : run === 'S0' || run === 'N7'
            ? (r.station ?? 0)
            : (cursors.get(run) ?? 0),
    ]
    for (let i = 1; i < r.chain.length; i++) {
      const a = data.points[r.chain[i - 1]],
        b = data.points[r.chain[i]]
      s.push(s[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]))
    }
    cursors.set(run, s.at(-1)!)
    stations.set(r, { run, s })
    const p = profile(run, (s[0] + s.at(-1)!) / 2, r.lanes)
    if (r.freeway === 'ramp' && !r.deck) r.width = p.left + p.right
    if (!correction[run] && !axes[run]) continue
    if (!loops.has(run)) loops.set(run, new Map())
    for (let j = 0; j < r.chain.length; j++) loops.get(run)!.set(data.points[r.chain[j]], s[j])
  }
  for (const [run, line] of loops) {
    const nodes = [...line.keys()]
    const offsets = axes[run] ?? correction[run]!.map((v, i) => [25 * i, v] as [number, number])
    const moves = nodes.map((p, i) => {
      if (!i || i === nodes.length - 1) return [0, 0]
      const a = nodes[i - 1],
        b = nodes[i + 1],
        dx = b[0] - a[0],
        dz = b[1] - a[1]
      const u = interp(offsets, line.get(p)!) / Math.hypot(dx, dz)
      return [-dz * u, dx * u]
    })
    nodes.forEach((p, i) => {
      p[0] += moves[i][0]
      p[1] += moves[i][1]
    })
  }
}

// Local bridge frame. Measured median and fascia in the April 2020 point
// cloud, 2° skew and 57.3 x 73.5 m inventory envelope. s increases south.
const c = 3 / Math.sqrt(10),
  v = 1 / Math.sqrt(10)
export const halfSpan = 28.65
export function bridgePoint(u: number, s: number) {
  const d = s - 0.55 + 0.0349 * u,
    t = u + 0.87
  return { x: -369 + t * c + d * v, z: 92 - t * v + d * c }
}
export function bridgeUV(x: number, z: number) {
  const u = (x + 369) * c - (z - 92) * v - 0.87
  return { u, s: (x + 369) * v + (z - 92) * c + 0.55 - 0.0349 * u }
}
const levels: Limits = [
  [-36.75, 20.23],
  [-25, 20.49],
  [-0.35, 20.03],
  [0.35, 20.2],
  [24, 19.75],
  [27, 19.69],
  [36.75, 19.51],
]
export function bridgeHeight(u: number, s: number) {
  return interp(levels, u) - 0.000055 * s * s + 0.0005 * s
}
// Match the graded shoulder and the slab at the actual paving notches.
// Preserve the lower street. Only raise the approach embankment under the
// last 6 m of the box, then fade to the original road surface over 24 m.
export function gradeApproaches(map: Terrain) {
  if (!map.decks.has(51383538)) return
  const { x, z, step } = map.data.bounds
  for (let a = -424; a <= -314; a += step)
    for (let b = 36; b <= 148; b += step) {
      const { u, s } = bridgeUV(a, b)
      const m = Math.abs(s)
      if (Math.abs(u) > 40 || m < 15 || m > 53) continue
      const i = Math.round((b - z) / step) * map.width + Math.round((a - x) / step)
      const road = bridgeHeight(u, s)
      const shelf = bridgePoint(u, Math.sign(s) * 12)
      const lower = map.height(shelf.x, shelf.z)
      const target =
        lower +
        (road - lower) * Math.max(0, Math.min(1, (m - 22) / 4)) -
        (Math.abs(u) < 1.6 && m >= 25 && m < 28 ? 0.085 : 0)
      const current = map.grid[i] * 0.02 - map.data.heightOffset
      const wt = Math.min(1, (53 - m) / 22, (40 - Math.abs(u)) / 2)
      map.grid[i] = Math.round((current + (target - current) * wt + map.data.heightOffset) * 50)
    }
}
export function slabHit(map: Terrain, x: number, z: number, road: Road): Hit | undefined {
  const { u, s } = bridgeUV(x, z)
  if (Math.abs(s) > halfSpan) return
  const sb = road.way === 51383539 || road.way === 93631330
  const westRamp = road.way === 93631330
  const way = sb ? road.way : u > 23 ? 93631297 : 51383538
  const hit = map.closest(x, z, way)
  // The broad east separation is flush. Crossing it must not trigger an
  // invisible deck edge. On the west there is an actual raised divider.
  const lo = westRamp ? -36.35 : sb ? -24.54 : 0.34
  const hi = westRamp ? -25.22 : sb ? -0.34 : 36.35
  const margin = Math.max(lo - u, u - hi)
  hit.margin = margin
  if (margin > -2) {
    // Feed the unchanged deck clamp the normal to the actual face.
    const distance = hit.seg.road.width / 2 + margin
    const sign = u < (lo + hi) * 0.5 ? -1 : 1
    hit.x = x - c * sign * distance
    hit.z = z + v * sign * distance
    hit.d = distance
  }
  return hit
}
export function crossing(map: Terrain, x: number, z: number, road: Road): Hit | undefined {
  if (x < -422 || x > -316 || z < 44 || z > 140 || !road.freeway) return
  const id = road.way
  const target = calaverasDeck(id)
    ? id
    : id === 156651843 || id === 51383535
      ? 51383539
      : id === 51383537 || id === 123867452
        ? 51383538
        : id === 93631240 || id === 8926666 || id === 8927438 || id === 93631344
          ? 93631330
          : id === 93630953 || id === 8927440 || id === 8926661 || id === 93631290
            ? 93631297
            : 0
  if (!target) return
  const deck = map.decks.get(target)?.[0]?.road
  if (!deck) return
  const { s, u } = bridgeUV(x, z)
  if (Math.abs(s) > halfSpan) {
    if (road.deck || Math.abs(s) < halfSpan + 3) return map.closest(x, z, 0)
    return
  }
  if (!road.deck && (Math.abs(u) > 37 || Math.abs(s) < halfSpan - 3)) return
  return slabHit(map, x, z, deck)
}

// Official DT0D1 and DT912 sites. Two lanes at the limit line. The south
// line and both pole layouts are approximations. Existing controls win.
export function cloverMeters(map: Terrain): TrafficControl[] {
  if (!map.hasCalaveras) return []
  const meters: TrafficControl[] = []
  for (const [x, z, yaw, reach, node] of [
    [-438.96, -410.94, -0.203, 7.45, -799],
    [-195.3, 590.5, 2.738, 5.7, -739],
  ]) {
    if (
      map.data.controls?.some(
        (c) => c.meter && Math.hypot((c.bar?.[0] ?? c.x) - x, (c.bar?.[1] ?? c.z) - z) < 45,
      )
    )
      continue
    const overhead = node === -799
    for (const side of overhead ? [1] : [1, -1]) {
      meters.push({
        kind: 'signal',
        meter: true,
        collector: overhead ? 'gantry' : 'post',
        bar: side === 1 ? [x, z, overhead ? 6.35 : 7.5] : undefined,
        heading: yaw,
        lanes: 2,
        reach,
        x: overhead ? -436.5 : side === 1 ? -201 : -190.4,
        z: overhead ? -436.1 : side === 1 ? 594 : 589.7,
        phase: 0,
        group: node,
        node,
        from: node,
        source: 'estimated',
      })
    }
  }
  return meters
}
