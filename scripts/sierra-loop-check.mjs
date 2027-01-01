// Run from MilpitasAfterHours/ with Node 24+. Verifies Sierra Vista Loop
// endurance limits, side-road junction tie-breaking, parking/deck rejections,
// full Arcade & Sim drives, ghost export/import, and per-course timeouts.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Car, dt } from '../src/drive.ts'
import { localCourse, raceCatalog } from '../src/race/catalog.ts'
import { CourseRun, ghostFileLimit, MAX_FILE_BYTES, MAX_RUN_MS } from '../src/race/course.ts'
import { exportGhost, importGhost } from '../src/race/records.ts'
import { Trial } from '../src/race/trial.ts'
import { drive } from './race-drive.mjs'
import { loadRaceMap } from './race-map.mjs'

const map = loadRaceMap()
const file = 'sierra-vista-loop.json'
const raw = readFileSync('src/race/courses/' + file, 'utf8')
const def = JSON.parse(raw)
const entries = raceCatalog(map, { [file]: raw })
assert.equal(entries.length, 2, 'sierra-vista-loop failed to load')
const [climbEntry, loopEntry] = entries
const climb = climbEntry.course
const loop = loopEntry.course

assert.equal(loop.id, 'sierra-vista-loop')
assert.equal(loopEntry.tag, 'Endurance loop')
assert.ok(Math.abs(loop.length - 24783.046) < 0.01, `Unexpected length: ${loop.length}`)
assert.equal(loop.maxRunMs, 2_700_000)
assert.equal(loop.maxFileBytes, 1_650_000)
assert.ok(loop.maxFileBytes >= ghostFileLimit(loop.maxRunMs))
assert.equal(climb.maxRunMs, MAX_RUN_MS)
assert.equal(climb.maxFileBytes, MAX_FILE_BYTES)
assert.equal(ghostFileLimit(MAX_RUN_MS), MAX_FILE_BYTES)
assert.equal(ghostFileLimit(2_700_000), 1_586_080)

// Elevation bounds match sampled points.
let minY = Infinity, maxY = -Infinity
for (const [, , y] of loop.points) {
  if (y < minY) minY = y
  if (y > maxY) maxY = y
}
assert.equal(loop.low, minY)
assert.equal(loop.peak, maxY)
assert.ok(loop.peak - loop.low > 500, `Expected significant elevation span, got ${loop.low}..${loop.peak}`)

// Catalog validation rejects invalid maxRunMs / maxFileBytes.
for (const patch of [
  { maxRunMs: 59_999 },
  { maxRunMs: 7_200_001 },
  { maxRunMs: 120_000.5 },
  { maxFileBytes: MAX_FILE_BYTES - 1 },
  { maxFileBytes: 5_000_001 },
  { maxFileBytes: ghostFileLimit(2_700_000) - 1 },
  { maxFileBytes: 1_650_000.5 },
]) assert.throws(() => localCourse(map, { ...def, ...patch }))
console.log('PASS catalog loading, elevation bounds, and endurance limit validation')

// Verify Piedmont Rd junction 65447190 tie and every right-lane side-road tie along the loop.
const { points, profiles } = map.data
const piedmont = profiles.find(r => r.way === 416222778)
assert.ok(piedmont, 'Piedmont Rd (way 416222778) not found')
assert.equal(loop.roads.has(piedmont), false)
const juncIdx = points.findIndex(p => p[3] === 65447190)
assert.ok(juncIdx >= 0, 'Junction 65447190 not found')
const [jx, jz] = points[juncIdx]
const jp = loop.project(jx, jz)
assert.equal(loop.acceptsRoad(piedmont, jp.s, jp.d), true, 'Piedmont junction tie must be accepted')
assert.equal(loop.acceptsRoad(piedmont, jp.s, loop.halfWidth + 0.1), false, 'Far off-centre side road must be rejected')

const sideTies = new Set()
const laneOff = 1.65
let sideSamples = 0
for (let s = 0; s <= loop.length; s += 2) {
  const g = loop.at(s)
  for (const offset of [0, laneOff]) {
    const x = g.x + Math.cos(g.yaw) * offset
    const z = g.z + Math.sin(g.yaw) * offset
    const hit = map.driveHit(x, z, g.road).seg.road
    if (!loop.roads.has(hit) && !hit.parking) {
      const p = loop.project(x, z)
      assert.equal(
        loop.acceptsRoad(hit, p.s, p.d),
        true,
        `Side-road tie rejected at s=${s.toFixed(1)} way=${hit.way} name=${hit.name} d=${p.d.toFixed(3)}`,
      )
      sideTies.add(hit.name || String(hit.way))
      sideSamples++
    }
  }
}
console.log(`PASS junction 65447190 Piedmont tie and ${sideSamples} side-road samples (${sideTies.size} streets)`)

// Sierra Vista parking access/aisle (way 309845049) and wrong-deck substitutions are rejected with 'Wrong road'.
const aisle = profiles.find(r => r.way === 309845049)
assert.ok(aisle, 'Sierra Vista parking aisle (way 309845049) not found')
assert.ok(aisle.parking)
assert.equal(loop.acceptsRoad(aisle, loop.start.s, 0), false)
assert.equal(new CourseRun(loop).step(loop.start, aisle).invalid, 'Wrong road')
assert.equal(new CourseRun(loop).step(loop.start, { ...loop.start.road, deck: !loop.start.road.deck }).invalid, 'Wrong road')
assert.equal(new CourseRun(loop).step(loop.start, { ...loop.start.road, layer: (loop.start.road.layer ?? 0) + 1 }).invalid, 'Wrong road')
console.log('PASS parking aisle (way 309845049) and wrong-deck/wrong-layer substitutions rejected')

// Complete Arcade & Sim drives, ghost export/import, and oversized blob rejection.
// Note: the stock 10 Hz (inputTicks=12) bang-bang bot overshoots the sharp 71°/15m
// Sierra Road hairpin at s=18888 in sim mode (d=4.37 m > 4.35 m); use inputTicks=6 for sim.
for (const handling of ['arcade', 'sim']) {
  const inputTicks = handling === 'sim' ? 6 : 12
  const { run } = drive(map, loop, handling, inputTicks)
  const blob = exportGhost(run)
  assert.ok(blob.size <= loop.maxFileBytes, `Ghost too large: ${blob.size} > ${loop.maxFileBytes}`)
  const reimported = await importGhost(blob, run.score, loop)
  assert.deepEqual(reimported.track, run.track)
  await assert.rejects(
    importGhost(new Blob([new Uint8Array(loop.maxFileBytes + 1)]), run.score, loop),
    /exceeds 1650 KB/,
  )
  console.log('PASS', loop.id, handling, `(inputTicks=${inputTicks})`, run.score.carId, run.score.timeMs + 'ms', blob.size, 'bytes', run.score.splitsMs)
}

// Verify per-course timeout enforcement: 2,700,000 ms for Sierra Vista Loop vs 240,000 ms for Calaveras Climb.
function checkTimeout(course, expectedMs) {
  const car = new Car()
  const pose = { ...course.start, tilt: 0, bank: 0 }
  car.reset(pose)
  const trial = new Trial(course, car, pose)
  for (let i = 0; i < 3 / dt; i++) assert.equal(trial.before(car), 'hold')
  const limit = expectedMs / 1000 / dt
  for (let i = 0; i < limit; i++) {
    assert.equal(trial.before(car), 'drive')
    const { invalid, result } = trial.after(course, pose, pose.road)
    assert.equal(result, undefined)
    if (i + 1 < limit) assert.equal(invalid, undefined, `Timed out early at tick ${i + 1} for ${course.id}`)
    else assert.match(invalid, /Time limit/)
  }
}
checkTimeout(climb, MAX_RUN_MS)
checkTimeout(loop, 2_700_000)
console.log('PASS timeout enforcement: calaveras-climb at 240000 ms, sierra-vista-loop at 2700000 ms')
