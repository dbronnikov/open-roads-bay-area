import {
  axisCorrection,
  bridgePoint,
  bridgeHeight,
  halfSpan,
  interp,
  type Limits,
  type Run,
} from './calaveras.ts'
import type { Segment, Terrain } from './map.ts'

// Only positive evidence creates an obstacle. Original stationing is retained
// after the four loop corrections. Lateral offsets here refer to corrected
// lanes. Material and tie-in assumptions are tabulated in the sprint notes.
type Form = 'steel' | 'concrete' | 'cushion' | 'paired' | 'parapet'
type Anchor = [number, number] // deck lateral, longitudinal
type Line = { run: Run; form: Form; path: Limits; start?: Anchor; end?: Anchor }
const L = halfSpan
const lines: Line[] = [
  {
    run: 'SB',
    form: 'paired',
    path: [
      [0, -17.5],
      [150, -16.8],
      [265, -16],
      [500, -16.5],
      [600, -17],
      [735, -17],
      [800, -15],
      [824, -14.7],
    ],
  },
  {
    run: 'SB',
    form: 'concrete',
    path: [
      [824, -14.7],
      [832.56, -15.3],
    ],
    end: [0, -L],
  },
  {
    run: 'SB',
    form: 'concrete',
    path: [
      [890, -15.3],
      [945, -15.1],
      [1100, -14.5],
      [1240, -14.5],
      [1370, -13],
      [1559, -11.5],
    ],
    start: [0, L],
  },
  {
    run: 'S0',
    form: 'steel',
    path: [
      [63, 8.8],
      [86, 7.3],
    ],
  },
  {
    run: 'S2',
    form: 'cushion',
    path: [
      [266, -2.7],
      [277, -3],
    ],
  },
  {
    run: 'S2',
    form: 'concrete',
    path: [
      [277, -3],
      [305, -2.5],
      [350, -2.3],
      [455, -2.4],
      [465, -2.25],
      [485, -3.2],
      [510, -4.8],
    ],
    end: [-24.88, -L],
  },
  {
    run: 'S5',
    form: 'concrete',
    path: [
      [0, -5.1],
      [20, -4],
      [43, -2.9],
      [120, -2.4],
      [225, -2.1],
      [240, -2.5],
    ],
    start: [-24.88, L],
  },
  {
    run: 'S4',
    form: 'cushion',
    path: [
      [271, 5.9],
      [281, 6.42],
    ],
  },
  {
    run: 'S4',
    form: 'concrete',
    path: [
      [281, 6.42],
      [300, 6.8],
    ],
    end: [-36.55, -L],
  },
  {
    run: 'S3',
    form: 'steel',
    path: [
      [0, 6.2],
      [19, 4.75],
      [31, 5],
    ],
    start: [-36.55, L],
  },
  {
    run: 'S3',
    form: 'steel',
    path: [
      [114, -3.3],
      [125, -2.7],
      [137, -2.55],
      [150, -3],
      [162, -3.6],
      [174, -3.8],
    ],
  },
  {
    run: 'S5',
    form: 'steel',
    path: [
      [111, 6],
      [121, 6],
      [133, 6.6],
    ],
  },
  {
    run: 'N1',
    form: 'steel',
    path: [
      [180, 6.1],
      [198, 5.8],
      [216, 5.5],
      [233, 5.2],
      [239, 4.6],
    ],
  },
  {
    run: 'N4',
    form: 'cushion',
    path: [
      [198, 5.85],
      [206, 6.1],
    ],
  },
  {
    run: 'N4',
    form: 'concrete',
    path: [
      [206, 6.1],
      [215, 6.1],
      [232, 6.7],
    ],
    end: [36.55, L],
  },
  {
    run: 'N3',
    form: 'concrete',
    path: [
      [0, 7.4],
      [6, 7.6],
    ],
    start: [36.55, -L],
  },
  {
    run: 'N3',
    form: 'steel',
    path: [
      [72, -6.35],
      [80, -4.8],
      [88, -4.45],
      [96, -4.1],
      [104, -4.05],
      [114, -4.22],
      [123, -4.66],
      [132, -4.64],
    ],
  },
  {
    run: 'N7',
    form: 'steel',
    path: [
      [32, 6.8],
      [45, 6.5],
      [62, 6.2],
    ],
  },
]
export type AnchorPoint = { x: number; y: number; z: number }
export type EdgeSegment = {
  id: string
  material: Form
  deck: boolean
  a: AnchorPoint
  b: AnchorPoint
  // Unit normal to the right of a -> b. Flip it when contacted on the left.
  nx: number
  nz: number
  width: number
  at: number
  length: number
}
const widths: Record<Form, number> = { steel: 0.2, concrete: 0.68, cushion: 0.86, paired: 0.52, parapet: 0.4 }
function onBridge([u, s]: Anchor) {
  return { ...bridgePoint(u, s), y: bridgeHeight(u, s) }
}
export function calaverasEdges(map: Terrain) {
  const spans = new Map<Segment, EdgeSegment[]>()
  const all: EdgeSegment[] = []
  if (!map.hasCalaveras) return { spans, all }
  const paths = new Map<Run, Segment[]>()
  for (const seg of map.segments) {
    const run = seg.clover?.[0].run
    if (!run || seg.road.deck) continue
    if (!paths.has(run)) paths.set(run, [])
    paths.get(run)!.push(seg)
  }
  for (const parts of paths.values()) parts.sort((a, b) => a.clover![0].s - b.clover![0].s)
  function add(id: string, material: Form, a: AnchorPoint, b: AnchorPoint, at: number, owner?: Segment) {
    const dx = b.x - a.x,
      dz = b.z - a.z,
      length = Math.hypot(dx, dz)
    if (length < 0.04) return 0
    const element: EdgeSegment = {
      id,
      material,
      a,
      b,
      deck: !owner,
      nx: -dz / length,
      nz: dx / length,
      width: widths[material],
      at,
      length,
    }
    all.push(element)
    if (owner) {
      if (!spans.has(owner)) spans.set(owner, [])
      spans.get(owner)!.push(element)
    }
    return length
  }
  for (const { run, form, path, start, end } of lines) {
    const parts = paths.get(run)!
    const lo = path[0][0],
      hi = path.at(-1)![0]
    const stops = new Set(path.map(([s]) => s))
    for (const segment of parts) {
      const s = segment.clover![0].s
      if (s > lo + 0.15 && s < hi - 0.15) stops.add(s)
    }
    let prev: AnchorPoint | undefined,
      at = 0
    for (const s of [...stops].sort((a, b) => a - b)) {
      const j = parts.findIndex((p) => p.clover![1].s >= s - 0.006)
      const segment = parts[j === -1 ? parts.length - 1 : j]
      const [a, b] = segment.clover!
      const t = Math.max(0, Math.min(1, (s - a.s) / (b.s - a.s)))
      const u = interp(path, s) - axisCorrection(run, s)
      const prevSeg = t < 0.005 ? parts[j - 1] : undefined,
        nextSeg = t > 0.995 ? parts[j + 1] : undefined
      const adjacent = prevSeg ?? nextSeg
      // Bisect contiguous tangents. Never average across the bridge gap.
      const neighbor = adjacent && Math.abs(adjacent.heading - segment.heading) < 0.5 ? adjacent : segment
      const heading = (neighbor.heading + segment.heading) * 0.5
      const x = segment.a[0] + segment.dx * t + u * Math.cos(heading)
      const z = segment.a[1] + segment.dz * t + u * Math.sin(heading)
      const p =
        s === lo && start ? onBridge(start) : s === hi && end ? onBridge(end) : { x, z, y: map.height(x, z) }
      if (prev) at += add(run + '-' + lo, form, prev, p, at, segment)
      prev = p
    }
  }
  // Short northbound sign protection just before the gore. The rest of
  // this way is on the previous interchange's approach and stays generic.
  const points = [
    [-74, 730],
    [-82.9, 712.6],
    [-89, 699],
  ].map(([x, z]) => ({ x, z, y: map.height(x, z) }))
  let at = 0
  for (let i = 1; i < points.length; i++) {
    const p = points[i]
    const owner = map.near(p.x, p.z).find((s) => s.road.way === 28396119)
    if (owner) at += add('NB-sign', 'steel', points[i - 1], p, at, owner)
  }
  // The deck renderer uses the same four longitudinal faces. These are
  // exposed to the driving adapter but never inserted in ground collision bins.
  for (const u of [-36.55, -24.88, 0, 36.55]) {
    add('deck-' + u, Math.abs(u) > 30 ? 'parapet' : 'concrete', onBridge([u, -L]), onBridge([u, L]), 0)
  }
  return { spans, all }
}
export function replacesEdge(s: Segment, side: number) {
  return !!s.clover || (s.road.way === 28396119 && side > 0 && s.a[1] < 755)
}
