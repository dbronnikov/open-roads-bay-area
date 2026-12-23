import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Terrain } from '../src/map.ts'
import { RoadIndex, atHit } from '../src/navigation.ts'
import { Car } from '../src/drive.ts'
import { vehicles } from '../src/vehicles.ts'
import {
  bayHeading,
  bayLocal,
  bayImpact,
  bayPoint,
  bayApproach,
  inBay,
  prepareBay,
  bayFloor,
} from '../src/playerBay.ts'
const data = (n) => JSON.parse(readFileSync('public/data/' + n + '.json'))
const buf = gunzipSync(readFileSync('public/data/surface.bin'))
const grid = new Uint16Array(buf.buffer, buf.byteOffset, buf.byteLength / 2)
for (let j = 1; j < grid.length; j++) grid[j] += grid[j - 1]
const map = new Terrain(data('streets'), grid, data('parking'))
const index = new RoadIndex(map)
const target = index.pick(
  bayApproach.x,
  bayApproach.z,
  index.streets.filter((s) => s.way === bayApproach.way),
)
export const start = index.pose(target)
const spawn = map.spawn()
const route = index.route(atHit(map.closest(spawn.x, spawn.z)), target)
assert(route && route.length > 100 && target.road.name === 'Grand Teton Drive' && !target.road.parking)
const at = (u, v, yaw = bayHeading + Math.PI / 2) => {
  const [x, z] = bayPoint(u, v)
  return { x, z, yaw }
}
const roadY = map.height(...bayPoint(0, -18))
assert(map.driveHit(...bayPoint(0, 5)).margin > 8.5, 'Expected previous off-road behaviour')
prepareBay(map)
assert.equal(roadY, map.height(...bayPoint(0, -18)))
// All supported cars can park. Keep the frame, closed bay, sides and roof
// solid, while the foot of the adjoining street remains outside the lot.
export function geometry() {
  const hits = {}
  for (const b of vehicles) {
    assert(!bayImpact(at(0, 5), b) && inBay(at(0, 5), b))
    assert(!bayImpact(at(0, 0), b))
    for (const [label, u, v, yaw] of [
      ['left jamb', -2.57, -1],
      ['right jamb', 2.57, -1],
      ['side wall', -2.85, 5, bayHeading],
      ['back wall', 0, 9.7],
      ['closed door', 5.4, -0.65],
      ['closed bay from side', 8.1, 4, bayHeading],
      ['rear approach', 0, 11.4],
    ])
      assert(bayImpact(at(u, v, yaw), b), label + ' ' + b.id)
    assert(bayImpact(at(0, -1), { ...b, height: 3.5 }), 'clearance')
    assert(bayImpact(at(0, 6), { ...b, height: 3.75 }), 'ceiling')
    assert(!map.parking.contains(...bayPoint(5, 4)))
    assert(!map.parking.contains(...bayPoint(0, 12)))
    assert(!map.parking.contains(...bayPoint(-8, -2)))
    for (let u = -2.8; u < 3; u += 0.38)
      for (let v = 0; v < 9.92; v += 0.39) {
        assert(Math.abs(map.height(...bayPoint(u, v)) - bayFloor) < 1e-5)
        assert(map.driveHit(...bayPoint(u, v)).margin < 0)
      }
    hits[b.id] = 'pass'
  }
  return {
    clearance: '3.43 m, over-height and roof probes blocked',
    solid: 'jambs, returns, bench, rear, adjacent closed bay',
    hits,
    routeMeters: route.length,
    street: target.road.name,
    way: target.road.way,
    floor: bayFloor,
  }
}
// Plan a right turn then back out along the same path. Normal discrete
// pedals and steering only. The browser must reproduce the full trajectory.
function path() {
  const pts = []
  function add(u, v) {
    pts.push(at(u, v))
  }
  for (let i = 0; i < 120; i++) add(-20 + i / 10, -16)
  for (let i = 0; i < 126; i++) {
    const a = ((i / 126) * Math.PI) / 2
    add(-8 + 8 * Math.sin(a), -8 - 8 * Math.cos(a))
  }
  for (let i = 0; i <= 130; i++) add(0, -8 + i / 10)
  return pts
}
export function drivePlan(id, handling) {
  const spec = vehicles.find((v) => v.id === id),
    car = new Car(spec, handling)
  car.reset(start)
  let h = map.driveHit(car.x, car.z),
    ticks = 0,
    minClearance = 10
  const commands = [],
    push = (n, steer, gas, brake, stage = '') => {
      for (let j = 0; j < n; j++) {
        const { x, z, yaw } = car,
          w = spec.wheelbase / 2,
          dx = w * Math.sin(yaw),
          dz = -w * Math.cos(yaw)
        const grade = (map.height(x + dx, z + dz) - map.height(x - dx, z - dz)) / (w * 2)
        car.step({ steer, gas, brake, hand: false }, 0, grade)
        h = map.driveHit(car.x, car.z, h.seg.road)
        assert(
          h.margin <= 0 && !bayImpact(car, spec),
          'failed at ' + [id, handling, ticks, bayLocal(car.x, car.z), h.margin],
        )
        const [u, v] = bayLocal(car.x, car.z)
        if (v > -spec.length / 2) {
          const a = car.yaw - bayHeading
          minClearance = Math.min(
            minClearance,
            3 - Math.abs(u) - (spec.length * Math.abs(Math.cos(a)) + spec.width * Math.abs(Math.sin(a))) / 2,
          )
        }
        ticks++
      }
      const [u, v] = bayLocal(car.x, car.z)
      const keys = (steer > 0 ? 'D' : steer < 0 ? 'A' : '') + (gas ? 'W' : brake ? 'S' : '')
      const prev = commands.at(-1)
      if (prev && !prev.stage && prev.keys === keys) {
        n += prev.n
        commands.pop()
      }
      commands.push({ n, keys, ticks, stage, x: car.x, z: car.z, speed: car.speed, u, v, yaw: car.yaw })
    }
  for (const sign of [1, -1]) {
    const points = path()
    if (sign < 0) points.reverse()
    let i = 0,
      ending = false,
      marked = 0
    for (let k = 0; k < 400; k++) {
      const dist = (q) => Math.hypot(car.x - q.x, car.z - q.z)
      while (i + 1 < points.length && dist(points[i + 1]) < dist(points[i])) i++
      const remaining = (points.length - i - 1) * 0.1
      const speed = sign * car.speed
      const j = Math.min(i + Math.round(34 + speed * 2.2), points.length - 1)
      const point = points[j]
      const err =
        Math.atan2(point.x - car.x, car.z - point.z) -
        car.yaw -
        car.spin * (id === 'r1s' ? 0.22 : 0.15) -
        (sign < 0 ? Math.PI : 0)
      const steer = Math.atan((2 * spec.wheelbase * sign * Math.sin(err)) / Math.max(dist(point), 2.6))
      const lock =
        Math.abs(steer) > 0.022 && Math.abs(steer) > car.wheel * Math.sign(steer) + 0.012
          ? Math.sign(steer)
          : 0
      const power = speed < (sign > 0 ? 3.2 : 2.8)
      if (remaining < 0.3 + (speed * speed) / (spec.brake * 2) + (handling === 'sim' ? 0.08 * speed : 0))
        ending = true
      if (ending) {
        for (let count = 0; count < 170 && car.speed !== 0; count++) push(1, 0, sign < 0, sign > 0)
        break
      }
      const mark = sign > 0 ? ['turn', 'apron', 'door', 'inside'][marked] : null
      const stage = mark && remaining <= [26, 14, 8, 2][marked] ? mark : ''
      if (stage) marked++
      push(12, lock, power && sign > 0, power && sign < 0, stage)
    }
    if (sign === 1) {
      push(480, 0, false, false, 'parked')
      assert(inBay(car, spec) && car.speed === 0, 'parking ' + [id, handling, ...bayLocal(car.x, car.z)])
    } else {
      push(150, 0, false, false, 'returned')
      assert(
        !map.parking.contains(car.x, car.z) &&
          h.seg.road.way === bayApproach.way &&
          h.margin < -1 &&
          car.speed === 0,
        'return ' + [id, handling, ...bayLocal(car.x, car.z)],
      )
    }
  }
  return { id, handling, minClearance, commands }
}
if (process.argv.includes('--plan')) {
  console.log(geometry())
  for (const id of ['z3m', 'r1s', 'z3m99'])
    for (const handling of ['arcade', 'sim']) {
      const { minClearance, commands } = drivePlan(id, handling)
      console.log(
        id,
        handling,
        minClearance.toFixed(2),
        commands.length,
        commands.filter((t) => t.stage).map((t) => [t.stage, +t.u.toFixed(2), +t.v.toFixed(2)]),
      )
    }
}
