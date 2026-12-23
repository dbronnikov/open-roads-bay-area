import assert from 'node:assert/strict'
import { Car, clamp, dt } from '../src/drive.ts'
import { CourseRun, crossing } from '../src/race/course.ts'
import { driver } from '../src/replay.ts'
import { vehicles } from '../src/vehicles.ts'

// Same digital guide as race-map.mjs with a 600 ms left steer on the
// opening straight. No pose changes or relaxed course geometry. Time the
// remaining gates independently of the game's practice state.
export function practiceInput(map, course) {
  const spec = vehicles.find(v => v.id === 's2000')
  const car = new Car(spec, 'arcade')
  car.reset(course.start)
  const guide = driver(map, car, [...course.points, ...course.runout])
  const run = new CourseRun(course)
  let hit = map.driveHit(car.x, car.z, course.start.road)
  const surface = (x, z) => map.roadHeight(x, z, hit.seg.road)
  const sample = ms => ({ ms, x: car.x, z: car.z, y: surface(car.x, car.z), yaw: car.yaw })
  const samples = [sample(0)], controls = [], splits = []
  let control, invalid, invalidMs, rejoinMs, maxOffset = 0
  for (let tick = 0; tick < 120 * 120; tick++) {
    const { x, z, yaw } = car
    const dx = Math.sin(yaw) * spec.wheelbase / 2
    const dz = -Math.cos(yaw) * spec.wheelbase / 2
    const grade = (surface(x + dx, z + dz) - surface(x - dx, z - dz)) / spec.wheelbase
    if (tick % 12 === 0) {
      control = guide.next()
      if (tick >= 240 && tick < 312) control.steer = -1
    }
    controls.push(control)
    car.step(control, clamp(hit.margin / 2, 0, 1), grade)
    hit = map.driveHit(car.x, car.z, hit.seg.road)
    const ms = (tick + 1) * dt * 1000
    maxOffset = Math.max(maxOffset, hit.d)
    if (!invalid) {
      invalid = run.step(car, hit.seg.road).invalid
      if (invalid) invalidMs = ms
    } else if (!rejoinMs && hit.margin <= 0) rejoinMs = ms
    const gate = course.gates[splits.length]
    const f = crossing(gate, { x, z, yaw }, car)
    if (f !== undefined) {
      assert.equal(hit.seg.road, gate.road)
      assert.ok(Math.cos(car.yaw - gate.yaw) > 0)
      splits.push((tick + f) * dt * 1000)
    }
    samples.push(sample(ms))
    if (splits.length === course.gates.length) {
      assert.equal(invalid, 'Left the course')
      assert.ok(invalidMs < rejoinMs && rejoinMs < splits[0])
      return { controls, splits, samples, invalid, invalidMs, rejoinMs, maxOffset }
    }
  }
  throw Error('Practice replay timed out')
}
