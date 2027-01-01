import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { Car, clamp, dt, lerp } from '../src/drive.ts'
import { raceCatalog } from '../src/race/catalog.ts'
import {
  gapOutLimit,
  isTougeCourse,
  pickRival,
  TougeBattle,
  tougeDriver,
  tougeGrid,
} from '../src/race/touge.ts'
import { vehicles } from '../src/vehicles.ts'
import { loadRaceMap } from './race-map.mjs'

const map = loadRaceMap()

const courseNames = [
  'ames-industrial',
  'calaveras-downhill',
  'evans-kennedy',
  'felter-switchbacks',
  'i680-calaveras-south',
  'north-abel-loop',
  'sierra-summit-descent',
]
if (existsSync('./src/race/courses/sierra-vista-loop.json')) {
  courseNames.push('sierra-vista-loop')
}

const files = {}
for (const name of courseNames) {
  files['./courses/' + name + '.json'] = readFileSync('./src/race/courses/' + name + '.json', 'utf8')
}

const entries = raceCatalog(map, files)
const byId = new Map(entries.map((e) => [e.course.id, e.course]))

// 1. Course classification & rival picking.
for (const id of ['calaveras-climb', 'calaveras-downhill', 'felter-switchbacks', 'sierra-summit-descent']) {
  const c = byId.get(id)
  assert(c, `Missing course ${id}`)
  assert.equal(isTougeCourse(c), true, `${id} should be a Touge course`)
  assert.equal(gapOutLimit(c), 150)
}
for (const id of ['ames-industrial', 'evans-kennedy', 'i680-calaveras-south', 'north-abel-loop']) {
  const c = byId.get(id)
  assert(c, `Missing course ${id}`)
  assert.equal(isTougeCourse(c), false, `${id} should NOT be a Touge course`)
}

const s2000 = vehicles.find((v) => v.id === 's2000')
const e46 = vehicles.find((v) => v.id === 'e46')
for (const difficulty of ['street', 'touge', 'ace']) {
  const r1 = pickRival('calaveras-climb', 's2000', difficulty)
  const r2 = pickRival('calaveras-climb', 's2000', difficulty)
  assert.equal(r1.id, r2.id, 'pickRival must be deterministic')
  assert.notEqual(r1.id, 's2000', 'pickRival must avoid mirroring player car')
}
console.log('✓ Course classification & rival selection OK')

// 2. Grid layout check (narrow staggered vs wide side-by-side).
const climb = byId.get('calaveras-climb')
const climbGrid = tougeGrid(map, climb)
assert.equal(climbGrid.staggered, true, 'Calaveras (9.4 m) should use staggered grid')
assert(Math.hypot(climbGrid.rival.x - climbGrid.player.x, climbGrid.rival.z - climbGrid.player.z) > 5.5)

const ames = byId.get('ames-industrial')
const amesGrid = tougeGrid(map, ames)
assert.equal(amesGrid.staggered, false, 'Wide road (>= 9.5 m) should use side-by-side grid')
assert(Math.abs(Math.hypot(amesGrid.rival.x - amesGrid.player.x, amesGrid.rival.z - amesGrid.player.z) - 3.6) < 0.2)
console.log('✓ Grid placement (staggered narrow & side-by-side wide) OK')

// Helper: drive a solo AI car along a course using tougeDriver and return finish ms.
function runSoloAi(course, spec, handling, difficulty) {
  const car = new Car(spec, handling)
  car.reset(course.start)
  let hit = map.driveHit(car.x, car.z, course.start.road)
  const driver = tougeDriver(course, car, difficulty, () => ({ s: -1000, d: 0, speed: 0 }))
  let maxMargin = 0
  const maxTicks = Math.ceil(((course.length > 10_000 ? 2700 : 300) / dt))
  for (let tick = 0; tick < maxTicks; tick++) {
    const surface = (x, z) => map.roadHeight(x, z, hit.seg.road)
    const dx = (Math.sin(car.yaw) * car.spec.wheelbase) / 2
    const dz = (-Math.cos(car.yaw) * car.spec.wheelbase) / 2
    const grade = (surface(car.x + dx, car.z + dz) - surface(car.x - dx, car.z - dz)) / car.spec.wheelbase
    const proj = course.project(car.x, car.z)
    const g = course.at(clamp(proj.s, 0, course.length))
    const d = (car.x - g.x) * Math.cos(g.yaw) + (car.z - g.z) * Math.sin(g.yaw)
    const u = driver.next(proj.s, d)
    car.step(u, clamp(hit.margin / 2, 0, 1), grade, surface)
    hit = map.driveHit(car.x, car.z, hit.seg.road)
    if (hit.margin > maxMargin) maxMargin = hit.margin
    if (proj.s >= course.length) {
      return { ms: Math.round(tick * dt * 1000), maxMargin }
    }
  }
  assert.fail(`AI did not finish ${course.id} (${difficulty}, ${handling})`)
}

// Helper: step a full TougeBattle with a custom player step callback.
function runBattle(course, playerSpec, handling, difficulty, drivePlayer, rivalOverride) {
  const player = new Car(playerSpec, handling)
  const battle = new TougeBattle(map, course, player, difficulty, rivalOverride)
  player.reset(battle.grid.player)
  let hit = map.driveHit(player.x, player.z, battle.grid.player.road)

  for (let i = 0; i < Math.round(3 / dt); i++) {
    assert.equal(battle.before(player), 'hold')
  }
  const maxTicks = Math.ceil(((course.length > 10_000 ? 2700 : 300) / dt))
  for (let tick = 0; tick < maxTicks; tick++) {
    assert.equal(battle.before(player), 'drive')
    const surface = (x, z) => map.roadHeight(x, z, hit.seg.road)
    const dx = (Math.sin(player.yaw) * player.spec.wheelbase) / 2
    const dz = (-Math.cos(player.yaw) * player.spec.wheelbase) / 2
    const grade = (surface(player.x + dx, player.z + dz) - surface(player.x - dx, player.z - dz)) / player.spec.wheelbase
    const u = drivePlayer(player, battle, hit)
    player.step(u, clamp(hit.margin / 2, 0, 1), grade, surface)
    hit = map.driveHit(player.x, player.z, hit.seg.road)
    const { result, invalid } = battle.step(player, hit.seg.road)
    assert.equal(invalid, undefined, `Unexpected abort on ${course.id}: ${invalid}`)
    if (result) return result
  }
  assert.fail(`Battle did not conclude on ${course.id}`)
}

// 3. AI completes cleanly & difficulty ordering (ace < touge < street) across courses.
const testCourses = ['calaveras-climb', 'felter-switchbacks', 'sierra-summit-descent']
if (byId.has('sierra-vista-loop')) {
  testCourses.push('sierra-vista-loop')
  assert.equal(isTougeCourse(byId.get('sierra-vista-loop')), true)
  assert.equal(gapOutLimit(byId.get('sierra-vista-loop')), 400)
}

for (const id of testCourses) {
  const course = byId.get(id)
  const times = {}
  for (const tier of ['street', 'touge', 'ace']) {
    const rivalSpec = id === 'sierra-vista-loop' ? e46 : pickRival(id, 's2000', tier)
    const res = runSoloAi(course, rivalSpec, 'arcade', tier)
    times[tier] = res.ms
    assert(res.maxMargin < 8.5, `${id} (${tier}) rival went too far off pavement: margin=${res.maxMargin.toFixed(2)}`)
    console.log(`  ${id} [${tier}] ${rivalSpec.id}: ${(res.ms / 1000).toFixed(2)} s (maxMargin=${res.maxMargin.toFixed(2)} m)`)
  }
  assert(
    times.ace < times.touge && times.touge < times.street,
    `Difficulty ordering failed on ${id}: ace=${times.ace}, touge=${times.touge}, street=${times.street}`,
  )
}
console.log('✓ AI completion & strict difficulty ordering (ace < touge < street) OK')

// 4. Same-car difficulty ordering check (isolates controller pace from vehicle specs).
{
  const s = runSoloAi(climb, s2000, 'sim', 'street')
  const t = runSoloAi(climb, s2000, 'sim', 'touge')
  const a = runSoloAi(climb, s2000, 'sim', 'ace')
  console.log(`  calaveras-climb [sim same-car s2000]: ace=${(a.ms / 1000).toFixed(2)}s < touge=${(t.ms / 1000).toFixed(2)}s < street=${(s.ms / 1000).toFixed(2)}s`)
  assert(a.ms < t.ms && t.ms < s.ms)
}
console.log('✓ Sim same-car pace scaling OK')

// 5. Parked loss via gap-out knockout.
{
  const parked = runBattle(climb, s2000, 'arcade', 'touge', () => ({ steer: 0, gas: false, brake: true, hand: false }))
  assert.equal(parked.outcome, 'loss')
  assert.equal(parked.reason, 'gap-out')
  assert(parked.gapM <= -150)
  console.log(`✓ Parked gap-out loss: ${parked.reason}, gap=${parked.gapM.toFixed(1)} m, t=${(parked.elapsedMs / 1000).toFixed(2)} s`)
}

// 6. Gap-out win (fast Ace player vs Street rival).
{
  const playerCar = vehicles.find((v) => v.id === 'z06')
  const guideCar = new Car(playerCar, 'arcade')
  guideCar.reset(climb.start)
  const guide = tougeDriver(climb, guideCar, 'ace', () => ({ s: -1000, d: 0, speed: 0 }))
  const win = runBattle(climb, playerCar, 'arcade', 'street', (p) => {
    guideCar.x = p.x; guideCar.z = p.z; guideCar.yaw = p.yaw; guideCar.course = p.course
    guideCar.speed = p.speed; guideCar.rack = p.rack; guideCar.spin = p.spin
    const proj = climb.project(p.x, p.z)
    return guide.next(proj.s, 0)
  })
  assert.equal(win.outcome, 'win')
  assert(win.gapM > 0)
  console.log(`✓ Player victory: ${win.reason}, gap=+${win.gapM.toFixed(1)} m, t=${(win.elapsedMs / 1000).toFixed(2)} s`)
}

// 7. Close finish-line sprint win & loss (same-class pacing).
{
  const guideCar = new Car(s2000, 'arcade')
  guideCar.reset(climb.start)
  const fastGuide = tougeDriver(climb, guideCar, 'ace', () => ({ s: -1000, d: 0, speed: 0 }))
  const finishWin = runBattle(climb, s2000, 'arcade', 'touge', (p) => {
    guideCar.x = p.x; guideCar.z = p.z; guideCar.yaw = p.yaw; guideCar.course = p.course
    guideCar.speed = p.speed; guideCar.rack = p.rack; guideCar.spin = p.spin
    const proj = climb.project(p.x, p.z)
    return fastGuide.next(proj.s, 0)
  }, s2000)
  assert.equal(finishWin.outcome, 'win')
  assert.equal(finishWin.reason, 'finish')
  console.log(`✓ Finish-line win: gap=+${finishWin.gapM.toFixed(1)} m, t=${(finishWin.elapsedMs / 1000).toFixed(2)} s`)

  const slowGuide = tougeDriver(climb, guideCar, 'street', () => ({ s: -1000, d: 0, speed: 0 }))
  const finishLoss = runBattle(climb, s2000, 'arcade', 'street', (p) => {
    guideCar.x = p.x; guideCar.z = p.z; guideCar.yaw = p.yaw; guideCar.course = p.course
    guideCar.speed = p.speed; guideCar.rack = p.rack; guideCar.spin = p.spin
    const proj = climb.project(p.x, p.z)
    return slowGuide.next(proj.s, 0)
  }, s2000)
  assert.equal(finishLoss.outcome, 'loss')
  assert.equal(finishLoss.reason, 'finish')
  console.log(`✓ Finish-line loss: gap=${finishLoss.gapM.toFixed(1)} m, t=${(finishLoss.elapsedMs / 1000).toFixed(2)} s`)
}

console.log(
  byId.has('sierra-vista-loop')
    ? 'ALL TOUGE CHECKS PASSED (including sierra-vista-loop)'
    : 'ALL TOUGE CHECKS PASSED (sierra-vista-loop not present yet)',
)
