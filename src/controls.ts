import { paintHillview } from './hillviewPaint.ts'

// One placement per entering carriageway. Heading uses the car's convention
// (clockwise from north). The stop bar stays on the approach even when the
// mast sits across the intersection. All distances are in local metres.
export type TrafficControl = {
  kind: 'stop' | 'signal'
  x: number
  z: number
  heading: number
  reach: number
  lanes: number
  group: number
  phase: number
  phases?: number
  allWay?: boolean
  meter?: boolean
  collector?: 'gantry' | 'post'
  asset?: number
  meterLane?: number
  inactive?: boolean
  // Centre of incoming lane(s), width of bar and optional crosswalk span.
  bar?: [number, number, number]
  walk?: [width: number, offset: number, oppositeWidth?: number, oppositeOffset?: number]
  refs?: number[]
  source: 'osm' | 'crossing' | 'aerial' | 'estimated' | 'city'
  node: number
  from: number
}

// Unissued controls retain the historical plan's count for the bake audit.
// Only issued assets describe actual display geometry.
export function signalHeads(c: TrafficControl) {
  if (c.kind !== 'signal') return 0
  if (c.asset)
    return c.meter
      ? c.collector === 'gantry'
        ? c.lanes - Number(c.asset === -906)
        : c.asset === -739
          ? 2
          : 1
      : 1
  return c.meter ? 2 : 1 + Math.min(3, Math.max(1, c.lanes))
}

// A session starts in simulated metering mode. There is no scheduled activation
// transition. The unused middle lens on three-section meters stays dark.
// Each active lane receives a 1.25 second pulse. Timing is illustrative.
export function meterState(c: TrafficControl, seconds: number, lane = c.meterLane ?? 0) {
  if (c.inactive || (c.group === -906 && lane === 2)) return 'dark'
  const n = c.group === -906 ? 2 : c.lanes
  const offset = ((Math.imul(c.group, 2654435761) >>> 0) % 60) / 10
  const t = (seconds + offset + 6 - (6 * lane) / n) % 6
  return t < 1.25 ? 'green' : 'red'
}
export function signalState(
  c: TrafficControl,
  seconds: number,
  lane?: number,
): 'green' | 'yellow' | 'red' | 'dark' {
  // Use simulation time so pausing, jumping across town and reloading a
  // scenery tile don't reset an intersection or separate opposing heads.
  const offset = ((Math.imul(c.group, 2654435761) >>> 0) % 540) / 10
  if (c.meter) return meterState(c, seconds, lane)
  const slot = 27
  const t = ((seconds + offset) % (slot * (c.phases ?? 2))) - slot * c.phase
  if (t < 0 || t >= 25) return 'red'
  return t < 21.5 ? 'green' : 'yellow'
}

export function paintControl(ctx: CanvasRenderingContext2D, c: TrafficControl) {
  if (!c.bar || paintHillview(ctx, c)) return
  const [x, z, w] = c.bar
  ctx.save()
  ctx.translate(x, z)
  ctx.rotate(c.heading)
  ctx.fillStyle = '#dad8d5'
  if (c.kind !== 'stop' || c.asset) ctx.fillRect(-w / 2, -0.23, w, 0.46)
  function crossing(width: number, center: number) {
    // Knock out the underlying centre and lane dashes between the bars.
    ctx.fillStyle = '#474961'
    ctx.fillRect(center - width / 2, -4.4, width, 3.8)
    const n = Math.max(3, Math.round(width / 1.12)),
      step = width / n
    ctx.fillStyle = '#c9c8ce'
    for (let i = 0; i < n; ++i) ctx.fillRect(center - width / 2 + (i + 0.24) * step, -4.1, step * 0.52, 2.95)
  }
  if (c.walk) {
    const [width, center, other, offset] = c.walk
    crossing(width, center)
    if (other && offset != null) crossing(other, offset)
  }
  if (c.kind === 'stop' && c.asset) {
    // Elongate the stencil along the direction of travel for foreshortening.
    // Draw at font size 100 to avoid subpixel rounding in canvas text metrics.
    ctx.font = 'bold 100px Arial, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#e4e1de'
    const lane = w / c.lanes
    const scale = Math.min(2.65, lane * 0.8) / ctx.measureText('STOP').width
    ctx.scale(scale, 0.039)
    for (let i = 0; i < c.lanes; i++) ctx.fillText('STOP', ((i - (c.lanes - 1) / 2) * lane) / scale, 93)
  }
  ctx.restore()
}
