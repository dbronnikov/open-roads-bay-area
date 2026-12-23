// Run with Node 24+. No renderer or browser required.
import assert from 'node:assert/strict'
import { BarrierContact, BarrierGrid } from '../src/barrier.ts'
import { Car, dt } from '../src/drive.ts'
import { vehicles } from '../src/vehicles.ts'

const mode = process.argv[2] ?? 'arcade'
const radians = (degrees) => degrees * Math.PI / 180
const noInput = { gas: false, brake: false, steer: 0, hand: false }
const results = []
const barrier = new BarrierGrid()
for (let z = -500; z < 500; z += 5) barrier.add(0, z, 0, z + 5, 0.1)
const solver = new BarrierContact()
function collide(car, grid = barrier, level = 0) {
  solver.candidates.length = 0
  grid.collect(car.x, car.z, solver.candidates, level)
  const before = Math.abs(car.speed)
  const closing = solver.resolve(car)
  assert(Math.abs(car.speed) <= before + 1e-8, 'contact must not add kinetic energy')
  return closing
}
function clearance(car) {
  const { width, length } = car.spec
  return -car.x - width / 2 - 0.1 - Math.abs(Math.sin(car.yaw)) * (length - width) / 2
}

for (const spec of vehicles) {
  for (const degrees of [3, 10, 30, 60, 80, 90]) {
    solver.reset()
    const car = new Car(spec, mode)
    car.reset({ x: -4, z: 0, yaw: radians(degrees) })
    car.speed = spec.topSpeed
    let before, after, maxInward = 0, first = 0, rebounds = 0
    for (let i = 1; i <= 420; i++) {
      car.step(noInput, 0, 0)
      const speed = car.speed
      const impact = collide(car)
      if (impact >= 0 && !first) {
        first = i
        before = speed
        after = car.speed
        assert(car.speed * Math.sin(car.course) <= 1e-6, 'inward velocity')
        if (degrees <= 10) assert(after > 0.94 * before)
        if (degrees >= 60) assert(Math.abs(after) < 0.41 * before)
        if (degrees === 90) assert(Math.abs(after) <= 2.11)
      }
      if (impact > 1.2) rebounds++
      maxInward = Math.max(maxInward, -clearance(car))
      assert(clearance(car) >= -1e-6 && Number.isFinite(car.speed), spec.id + ' crossed rail at ' + degrees)
      if (first && i >= first + 120) break
    }
    assert(first)
    if (degrees < 11) assert.equal(rebounds, 1)
    if (['z3m', 'r1s'].includes(spec.id))
      results.push({ vehicle: spec.id, degrees, before, after, speed1s: car.speed, maxInward, rebounds })
  }
}

// Hold steering into a jointed barrier, then turn away.
for (const spec of vehicles) {
  solver.reset()
  const car = new Car(spec, mode)
  car.reset({ x: -1.5, z: 0, yaw: radians(5) })
  car.speed = 32
  let contacts = 0, loud = 0
  for (let i = 0; i < 5 / dt; i++) {
    car.step({ ...noInput, gas: true, steer: 1 }, 0, 0)
    const impact = collide(car)
    if (impact >= 0) contacts++
    if (impact > 1.2) loud++
    assert(clearance(car) >= -1e-6 && car.speed > 20, spec.id + ' stuck on rail')
  }
  assert(contacts >= 40 && loud <= 2, spec.id + ' repeated rebound')
  assert(-car.z > 125)
  const scrape = { seconds: 5, vehicle: spec.id, metersAlong: -car.z, speed: car.speed, contacts, loud }
  for (let i = 0; i < 1.3 / dt; i++) {
    car.step({ ...noInput, steer: -1 }, 0, 0)
    collide(car)
  }
  assert(clearance(car) > 0.5, 'could not steer clear')
  if (['z3m', 'r1s'].includes(spec.id)) results.push({ ...scrape, exitClearance: clearance(car) })
}

// A finite end, an open gap and another elevation in the same grid cell.
const stub = new BarrierGrid()
stub.add(0, -12, 0, 0, 0.1, 42)
const car = new Car(undefined, mode)
car.reset({ x: 0, z: car.spec.length / 2 + 0.02, yaw: 0 })
car.speed = 60
car.step(noInput, 0, 0)
assert.equal(collide(car, stub), -1)
assert(collide(car, stub, 42) > 59)
assert(car.z >= car.spec.length / 2 + 0.1 && car.speed < 0 && car.speed >= -2.11)
car.reset({ x: -4, z: 3, yaw: Math.PI / 2 })
car.speed = 60
for (let i = 0; i < 18; i++) {
  car.step(noInput, 0, 0)
  assert.equal(collide(car, stub, 42), -1)
}
assert(car.x > 4)
car.reset({ x: -1.1, z: 0, yaw: -0.15 })
car.speed = -8
for (let i = 0; i < 40; i++) {
  car.step(noInput, 0, 0)
  collide(car)
  assert(clearance(car) >= -1e-6 && car.speed < -7)
}
console.log(JSON.stringify(results, null, 2))

// A steep glance still has forward motion along the face, even if the
// rebound momentarily puts velocity just behind the front axle.
solver.reset()
car.reset({ x: -3, z: 0, yaw: radians(70) })
car.speed = 24
let strikes = 0
for (let i = 0; i < 30; i++) {
  car.step(noInput, 0, 0)
  if (collide(car) > 1) strikes++
  assert(car.speed * Math.cos(car.course) > 0)
}
assert.equal(strikes, 1)

// Montague Expressway narrows at a real three-way elevated split.
// Build the first left parapet from its actual straight approach.
const { Terrain } = await import('../src/map.ts')
const { readFileSync } = await import('node:fs')
const map = new Terrain(JSON.parse(readFileSync('public/data/streets.json')), new Uint16Array(0))
const incoming = map.decks.get(157782105).at(-1)
const outgoing = map.decks.get(976213062)[0]
assert.equal(incoming.b, outgoing.a)
function offset(seg, point, side) {
  return [point[0] - side * seg.dz / seg.l, point[1] + side * seg.dx / seg.l]
}
const joint = new BarrierGrid()
const side = -outgoing.road.width / 2 - 0.19
joint.add(...offset(outgoing, outgoing.a, side), ...offset(outgoing, outgoing.b, side), 0.19, outgoing.road.way)
const [x, z] = offset(incoming, incoming.b, -5.55)
car.reset({ x: x - 4 * incoming.dx / incoming.l, z: z - 4 * incoming.dz / incoming.l, yaw: incoming.heading })
car.speed = 22
solver.reset()
let road = incoming.road
let firstContact = 0
for (let i = 1; i <= 40; i++) {
  car.step(noInput, 0, 0)
  const hit = map.driveHit(car.x, car.z, road)
  solver.candidates.length = 0
  joint.collectDecks(car, map, hit.seg, solver.candidates)
  if (solver.resolve(car) >= 0 && !firstContact) firstContact = i
  const corrected = map.driveHit(car.x, car.z, road)
  assert(corrected.margin < 0, 'penetrated the narrowing')
  road = corrected.seg.road
}
assert(firstContact > 0 && firstContact < 22, 'missed cap before deck transfer')
