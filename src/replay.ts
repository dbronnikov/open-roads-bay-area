import type { Car, Controls } from './drive'
import type { Terrain, Point } from './map'

// A feedback controller for the browser smoke test. It reads the live chassis
// and issues just the digital controls available to the player, once per tick.
export function driver(terrain: Terrain, car: Car, custom?: Point[]) {
  const { start, loop, hill } = terrain.data.routes
  const fork = loop.indexOf(hill[0])
  if (fork <= 0) throw new Error('Missing hill junction')
  const lapStart = start.length - 1,
    lapEnd = lapStart + loop.length - 1
  const hillStart = lapEnd + fork
  const path = custom
    ? custom.filter((p, i) => !i || Math.hypot(p[0] - custom[i - 1][0], p[1] - custom[i - 1][1]) > 0.05)
    : [...start, ...loop.slice(1), ...loop.slice(1, fork + 1), ...hill.slice(1)].map(
        (i) => terrain.data.points[i],
      )
  let length = 0
  const segments = path.slice(1).map(([x, z], i) => {
    const dx = x - path[i][0],
      dz = z - path[i][1]
    const d = Math.hypot(dx, dz)
    length += d
    return { x, z, tx: dx / d, tz: dz / d, end: length, limit: 19 }
  })
  const last = segments.length - 1
  const parking = custom && terrain.closest(segments[last].x, segments[last].z).seg.road.parking
  for (let i = 0; i < last; i++) {
    const a = segments[i],
      b = segments[i + 1]
    const bend = Math.acos(Math.min(1, Math.max(-1, a.tx * b.tx + a.tz * b.tz)))
    a.limit = bend > 1 ? 6.5 : bend > 0.4 ? 9 : bend > 0.2 ? 13 : bend > 0.1 ? 16 : 19
  }
  let index = 0,
    ticks = 0,
    lapTick = 0,
    lapSeconds = 0,
    maxMargin = -Infinity
  const distanceToDestination = () => Math.hypot(car.x - segments[last].x, car.z - segments[last].z)
  const complete = () => index === last && distanceToDestination() < 2 && car.speed === 0
  function status() {
    const leg = custom
      ? 'cross-town'
      : index < lapStart
        ? 'start'
        : index < lapEnd
          ? 'loop'
          : index < hillStart
            ? 'approach'
            : 'hill'
    return {
      leg,
      index,
      complete: complete(),
      maxMargin,
      ticks,
      seconds: ticks / 120,
      ...(!custom ? { lapSeconds } : {}),
      meters: car.odometer,
      ...(custom ? { distanceToGoal: distanceToDestination() } : { distanceToPad: distanceToDestination() }),
    }
  }

  function next(): Controls {
    if (complete()) return { steer: 0, gas: false, brake: false, hand: false }
    maxMargin = Math.max(maxMargin, terrain.driveHit(car.x, car.z).margin)
    // Cross a turn at the bisector of its incoming and outgoing headings.
    while (index < last) {
      const a = segments[index],
        b = segments[index + 1]
      if ((car.x - a.x) * (a.tx + b.tx) + (car.z - a.z) * (a.tz + b.tz) < 0) break
      index++
      if (index === lapStart) lapTick = ticks
      if (index === lapEnd) lapSeconds = (ticks - lapTick) / 120
    }
    ticks++
    const s = segments[index]
    const along = s.end + (car.x - s.x) * s.tx + (car.z - s.z) * s.tz
    const v = car.speed
    // Brake ahead of corners using a conservative 7 m/s² deceleration.
    let target = Math.min(19, Math.sqrt(12 * Math.max(0, length - along - 0.8)))
    for (let j = Math.max(0, index - 1); j < last; j++) {
      const { end, limit } = segments[j]
      if (end > along + 40) break
      if (end + 6 >= along)
        target = Math.min(target, Math.sqrt(limit ** 2 + 14 * Math.max(0, end - along - 7)))
    }

    if (parking && length - along < 35) target = Math.min(target, 4.2)
    // Pure pursuit with a short yaw-rate prediction to damp keyboard steering.
    // A short final aisle needs enough lock to straighten out before
    // braking. Do not aim through the last turn at cruising distance.
    const look = along + (parking && length - along < 40 ? 3.6 + v * 0.48 : 4 + v * 0.48)
    let j = index
    while (j < last && segments[j].end < look) j++
    const p = segments[j]
    const dx = p.x + (look - p.end) * p.tx - car.x
    const dz = p.z + (look - p.end) * p.tz - car.z
    const error = Math.atan2(dx, -dz) - car.yaw - 0.12 * car.spin
    const curve = (2 * Math.sin(error)) / Math.max(1, Math.hypot(dx, dz))
    const desired = Math.atan(car.spec.wheelbase * curve) / car.steeringRange(v)
    const steer =
      Math.abs(desired) > 0.009 && Math.abs(desired) > car.rack * Math.sign(desired) ? Math.sign(desired) : 0
    return { steer, gas: v < target - 0.1, brake: target === 0 || v > target + 0.2, hand: false }
  }
  return { next, status }
}
