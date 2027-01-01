import assert from 'node:assert/strict'
import { Car, clamp, dt, lerp } from '../src/drive.ts'
import { Trial } from '../src/race/trial.ts'
import { driver } from '../src/replay.ts'
import { MAX_RUN_MS, RULES_VERSION } from '../src/race/records.ts'

// Replay digital controls through both Car and Trial, with the same road
// grade and body angles used in main.ts. Never assign a pose after staging.
export function drive(map, course, handling, inputTicks = 1) {
  const car = new Car(undefined, handling)
  const { wheelbase, track } = car.spec
  car.reset(course.start)
  const guide = driver(map, car, [...course.points, ...course.runout])
  let hit = map.driveHit(car.x, car.z, course.start.road)
  const surface = (x, z) => map.roadHeight(x, z, hit.seg.road)
  const slope = (x, z, dx, dz) => surface(x + dx, z + dz) - surface(x - dx, z - dz)
  const roll = (yaw, size) => Math.atan(slope(car.x, car.z, Math.sin(yaw) * size / 2, -Math.cos(yaw) * size / 2) / size)
  let tilt = roll(car.yaw, wheelbase), bank = roll(car.yaw + Math.PI / 2, track)
  const pose = () => ({ x: car.x, z: car.z, y: surface(car.x, car.z), yaw: car.yaw, tilt, bank })
  const trial = new Trial(course, car, pose())
  assert.deepEqual(trial.key, {
    segmentId: course.id, courseVersion: course.version, rulesVersion: RULES_VERSION, handling,
  })
  assert.equal(trial.carId, 's2000')
  for (let i = 0; i < 3 / dt; i++) assert.equal(trial.before(car), 'hold')
  const alpha = 1 - Math.exp(-dt * 8), side = track / wheelbase
  const controls = []
  let u
  for (let tick = 0; tick < (course.maxRunMs ?? MAX_RUN_MS) / 1000 / dt; tick++) {
    assert.equal(trial.before(car), 'drive')
    const { x, z, yaw } = car
    const dx = Math.sin(yaw) * wheelbase / 2, dz = -Math.cos(yaw) * wheelbase / 2
    const grade = slope(x, z, dx, dz) / wheelbase
    if (!(tick % inputTicks)) {
      u = guide.next()
      controls.push((u.gas ? 'w' : '') + (u.brake ? 's' : '') + (u.steer < 0 ? 'a' : u.steer > 0 ? 'd' : ''))
    }
    car.step(u, clamp(hit.margin / 2, 0, 1), grade, surface)
    hit = map.driveHit(car.x, car.z, hit.seg.road)
    tilt = lerp(tilt, Math.atan(grade), alpha)
    bank = lerp(bank, Math.atan(slope(x, z, -dz * side, dx * side) / track), alpha)
    const { invalid, result } = trial.after(course, pose(), hit.seg.road)
    assert.equal(invalid, undefined)
    assert.equal(trial.practiceReason, undefined)
    if (result) return { run: result, controls }
  }
  assert.fail('Did not finish ' + course.name)
}
