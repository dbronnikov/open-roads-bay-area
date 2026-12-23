// Node-only harness. Load the same data layers as loadCity and use the
// published game's steering controller, terrain and car integrator.
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { prepareCalaveras } from '../src/calaveras.ts'
import { connectCorridor } from '../src/corridor.ts'
import { Terrain } from '../src/map.ts'
import { Car, dt, clamp } from '../src/drive.ts'
import { driver } from '../src/replay.ts'
import { CourseRun } from '../src/race/course.ts'

export function loadRaceMap() {
  const read = (file) => readFileSync(new URL('../public/data/' + file, import.meta.url))
  const json = (key) => JSON.parse(read(key + '.json'))
  const words = (key) => {
    const b = gunzipSync(read(key + '.bin'))
    return new Uint16Array(b.buffer, b.byteOffset, b.byteLength / 2)
  }
  const streets = json('streets')
  const grid = words('surface')
  for (let i = 1; i < grid.length; i++) grid[i] += grid[i - 1]
  prepareCalaveras(streets)
  connectCorridor(streets, grid, json('regions/sierra-loop'), words('regions/sierra-loop'))
  return new Terrain(streets, grid, json('parking'))
}

export function simulateRun(map, course, spec, handling, ticksPerInput = 1) {
  const car = new Car(spec, handling)
  car.reset(course.start)
  const guide = driver(map, car, [...course.points, ...course.runout])
  const run = new CourseRun(course)
  let prev = map.driveHit(car.x, car.z, course.start.road)
  const surface = (x, z) => map.roadHeight(x, z, prev.seg.road)
  const sample = (ms, x, z, yaw) => ({ ms, x, z, yaw, y: surface(x, z) })
  const samples = [sample(0, car.x, car.z, car.yaw)],
    splits = [],
    controls = []
  let maxOffset = 0,
    control
  for (let tick = 0; tick < 120 * 180; tick++) {
    const { x, z, yaw } = car
    const dx = (Math.sin(yaw) * spec.wheelbase) / 2
    const dz = (-Math.cos(yaw) * spec.wheelbase) / 2
    const grade = (surface(x + dx, z + dz) - surface(x - dx, z - dz)) / spec.wheelbase
    if (!(tick % ticksPerInput)) control = guide.next()
    controls.push(control)
    car.step(control, clamp(prev.margin / 2, 0, 1), grade)
    prev = map.driveHit(car.x, car.z, prev.seg.road)
    maxOffset = Math.max(maxOffset, prev.d)
    const { invalid, fraction } = run.step(car, prev.seg.road)
    if (invalid) throw Error(spec.id + ' ' + handling + ' at ' + run.progress + ' m: ' + invalid)
    if (fraction !== undefined) splits.push((tick + fraction) * dt * 1000)
    if (run.passed === course.gates.length) {
      samples.push(
        sample(
          splits.at(-1),
          x + (car.x - x) * fraction,
          z + (car.z - z) * fraction,
          yaw + (car.yaw - yaw) * fraction,
        ),
      )
      return { samples, splits, controls, maxOffset }
    }
    samples.push(sample((tick + 1) * dt * 1000, car.x, car.z, car.yaw))
  }
  throw Error('Course timeout')
}
