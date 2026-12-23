import type { TrafficControl } from './controls'
import points from './generated/physicalStops.json' with { type: 'json' }

const byApproach = new Map(points.map(p => [p.node + '/' + p.from, p]))

// Traffic rules stay in Terrain. A stop bar, a junction tag or an inferred
// rule cannot create a post, panel, collider or shadow. Fail closed if the
// street bake has moved or reversed an approach since the survey match.
export function physicalControl(c: TrafficControl): TrafficControl | undefined {
  if (c.kind === 'signal') return c
  if (c.kind !== 'stop') return
  const point = byApproach.get(c.node + '/' + c.from)
  if (!point || point.code !== 'R1-1' || !Number.isInteger(point.asset) || point.asset <= 0) return
  const heading = (point.face - 180) * Math.PI / 180
  if (!(Math.hypot(point.x - c.x, point.z - c.z) <= 5 && Math.cos(heading - c.heading) > 0.92)) return
  return { ...c, x: point.x, z: point.z, heading, allWay: false }
}
