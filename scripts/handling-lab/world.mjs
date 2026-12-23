// The v19 controller and surfaces stay fixed on BOTH sides of a comparison.
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import assert from 'node:assert/strict'

export const worldFiles = ['streets.json', 'parking.json', 'surface.bin',
  'regions/sierra-loop.json', 'regions/sierra-loop.bin'].map(f => 'public/data/' + f)

export async function loadWorld(base) {
  const modules = ['map', 'corridor', 'calaveras', 'playerBay', 'replay']
  const [{ Terrain }, { connectCorridor }, { prepareCalaveras }, bay, { driver }] =
    await Promise.all(modules.map(name => import(new URL('src/' + name + '.ts', base))))
  const bytes = i => readFileSync(new URL(worldFiles[i], base))
  const words = i => {
    const buf = gunzipSync(bytes(i))
    return new Uint16Array(buf.buffer, buf.byteOffset, buf.byteLength / 2)
  }
  const streets = JSON.parse(bytes(0))
  const grid = words(2)
  prepareCalaveras(streets)
  for (let i = 1; i < grid.length; i++) grid[i] += grid[i - 1]
  const region = JSON.parse(bytes(3))
  connectCorridor(streets, grid, region, words(4))
  const map = new Terrain(streets, grid, JSON.parse(bytes(1)))
  bay.prepareBay(map)

  // Summit west to Piedmont. Replay targets the graph nodes, Terrain uses
  // the intermediate pavement samples and the loaded 2 m elevation ribbon.
  const from = 3065771774, to = 1111269601
  const first = region.loop.indexOf(from), last = region.loop.indexOf(to)
  assert(first >= 0 && last > first)
  const points = streets.corridor.loop.slice(first, last + 1).map(i => streets.points[i])
  assert.equal(points[0][3], from)
  assert.equal(points.at(-1)[3], to)
  const [x, z, y] = points[0]
  const yaw = Math.atan2(points[1][0] - x, z - points[1][1])
  const length = points.slice(1).reduce((sum, [u, v], i) =>
    sum + Math.hypot(u - points[i][0], v - points[i][1]), 0)
  const route = { from, to, length, drop: y - points.at(-1)[2], nodes: points.length }
  assert(length > 5900 && route.drop > 550)

  // Match main.step's grade and off-road inputs. No renderer, streamed
  // scenery, traffic, obstacle rollback or automatic roadside reset.
  function road(car) {
    let hit = map.driveHit(car.x, car.z)
    return input => {
      const { x, z, yaw, spec: { wheelbase } } = car
      const dx = Math.sin(yaw) * wheelbase / 2, dz = -Math.cos(yaw) * wheelbase / 2
      const r = hit.seg.road
      const grade = (map.roadHeight(x + dx, z + dz, r) - map.roadHeight(x - dx, z - dz, r)) / wheelbase
      car.step(input, Math.min(1, Math.max(0, hit.margin / 2)), grade)
      hit = map.driveHit(car.x, car.z, r)
      return { grade, margin: hit.margin, road: hit.seg.road }
    }
  }

  function descent(car, dt) {
    car.reset({ x, z, yaw })
    const replay = driver(map, car, points), step = road(car)
    let minEdge = Infinity, minGrade = Infinity, maxSlip = 0, maxSpin = 0, maxSpeed = 0
    let worstAt = 0, offTicks = 0, brakes = 0, outside = 0, ticks = 0
    let wheelOutTicks = 0, worstWheelOver = 0, wheelAt = 0
    const { wheelbase, track } = car.spec
    const reach = Math.hypot(wheelbase, track) / 2
    const sector = []
    for (; ticks < 600 / dt && !replay.status().complete; ticks++) {
      const input = replay.next()
      if (input.brake) brakes++
      const { grade, margin, road } = step(input)
      // The live off-road trigger uses the center. Also check idealized
      // wheel centers when their reach exceeds that pavement margin.
      if (-margin < reach) {
        const s = Math.sin(car.yaw) / 2, c = Math.cos(car.yaw) / 2
        let over = 0
        for (const f of [-wheelbase, wheelbase]) for (const t of [-track, track]) {
          const x = car.x + f * s + t * c, z = car.z - f * c + t * s
          over = Math.max(over, map.driveHit(x, z, road).margin)
        }
        if (over > 0) wheelOutTicks++
        if (over > worstWheelOver) {
          worstWheelOver = over
          wheelAt = car.odometer
        }
      }
      if (minEdge > -margin) {
        minEdge = -margin
        worstAt = car.odometer
      }
      minGrade = Math.min(minGrade, grade)
      maxSlip = Math.max(maxSlip, Math.abs(wrap(car.yaw - car.course)) * degrees)
      maxSpin = Math.max(maxSpin, Math.abs(car.spin) * degrees)
      maxSpeed = Math.max(maxSpeed, car.speed / 0.44704)
      if (margin > 0) offTicks++
      outside = margin > 0.5 ? outside + dt : 0
      if (car.odometer >= sector.length * 500) sector.push([car.odometer, ticks + 1, car.speed / 0.44704, -margin])
      if (outside > 2.25 || margin > 8.5 || !Number.isFinite(car.speed + car.x + car.z + grade)) {
        ticks++
        break
      }
    }
    const { complete, distanceToGoal, index } = replay.status()
    return { complete, ticks, seconds: ticks * dt, index, distanceToGoal, metres: car.odometer,
      minEdge, worstAt, offTicks, wheelOutTicks, worstWheelOver, wheelAt, minGrade, maxSlip, maxSpin, maxSpeed, brakes, sector }
  }

  function park(car, dt, side) {
    // Start moving out from the apron. Brake to zero, keep holding for
    // reverse, correct a lateral offset and stop inside the open player bay.
    const heading = bay.bayHeading - Math.PI / 2
    const [x, z] = bay.bayPoint(side * 1.15, -6)
    car.reset({ x, z, yaw: heading + side * 0.12 })
    car.speed = 1.5
    const step = road(car)
    let stopped = 0, reversed = 0, end = 0, fastest = 0, drift = 0, hit = false
    let minSide = Infinity, steering = 0, travelled = 0
    let ticks = 0, u, v
    for (let i = 1; i <= 15 / dt; i++) {
      ticks = i
      ;[u, v] = bay.bayLocal(car.x, car.z)
      const aim = Math.atan2(u, Math.max(2.5, 3.5 - v))
      const error = wrap(car.yaw - heading + car.spin * 0.18 - aim)
      const steer = reversed && !end && Math.abs(error) > 0.008 ? Math.sign(error) : 0
      if (steer) steering++
      const gas = !!reversed && !end && v >= 4.55
      const brake = !end && !gas && car.speed > -2.2
      step({ gas, brake, steer, hand: false })
      if (bay.bayImpact(car, car.spec)) hit = true
      if (!stopped && car.speed === 0) stopped = i
      if (car.speed < 0) {
        reversed ||= i
        travelled -= car.speed * dt
        fastest = Math.max(fastest, -car.speed)
      }
      ;[u, v] = bay.bayLocal(car.x, car.z)
      const a = car.yaw - heading
      const half = (Math.abs(Math.cos(a)) * car.spec.width + Math.abs(Math.sin(a)) * car.spec.length) / 2
      if (v >= 0) minSide = Math.min(minSide, 3 - Math.abs(u) - half)
      if (!end && reversed && car.speed === 0) end = i
      if (end) drift += Math.abs(car.speed) * dt
      if (hit || (end && (i - end) * dt >= 1)) break
    }
    return { side, ticks, stopped, reversed, end, delay: (reversed - stopped) * dt, steering,
      hit, inside: bay.inBay(car, car.spec), u, v, headingError: Math.abs(wrap(car.yaw - heading)) * degrees,
      minSide, travel: travelled, fastest, drift, speed: car.speed }
  }
  return { route, descent, park }
}

export const degrees = 180 / Math.PI
export const wrap = a => Math.atan2(Math.sin(a), Math.cos(a))
