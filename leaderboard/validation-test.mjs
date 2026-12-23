// Simulated drives and their damaged copies never leave memory.
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { loadRaceMap } from '../scripts/race-map.mjs'
import { createFixture } from '../scripts/race-fixture.mjs'
import { makeCourse } from '../src/race/course.ts'
import { exportGhost, MAX_FILE_BYTES, RULES_VERSION, sampleGhost } from '../src/race/ghost.ts'
import { vehicles } from '../src/vehicles.ts'
import { bake } from './bake.mjs'
import baked from './course.json' with { type: 'json' }
import { rulesKey, validate } from './validate.ts'

const map = loadRaceMap(), course = makeCourse(map)
assert.deepEqual(baked, bake(map, course), 'Rebake the course before bundling the worker')
const { outputFiles } = await build({
  entryPoints: [new URL('./validate.ts', import.meta.url).pathname],
  platform: 'browser', target: 'es2022', bundle: true, minify: true, format: 'esm', write: false,
})
const worker = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'))
assert.deepEqual(worker.rulesKey, rulesKey)

let frs, completed = 0
for (const spec of vehicles) {
  for (const handling of ['arcade', 'sim']) {
    const ghost = createFixture(map, course, { ...rulesKey, handling }, spec.id)
    const file = exportGhost(ghost)
    if (spec.localOnly) {
      await assert.rejects(validate(file, handling), /Local times only/)
      await assert.rejects(worker.validate(file, handling), /Local times only/)
      console.log(spec.id, handling, 'held locally by source and worker bundle')
      continue
    }
    const result = await validate(file, handling)
    assert.deepEqual(result.score, { ...ghost.score, id: 'imported' })
    assert.deepEqual(result.track, ghost.track)
    assert.deepEqual(await worker.validate(file, handling), result)
    if (spec.id === 'frs' && handling === 'arcade') frs = ghost
    completed++
  }
}
console.log(completed, 'simulated drives accepted by source and worker bundle,', outputFiles[0].contents.length, 'bytes')

const original = exportGhost(frs)
const source = JSON.parse(await original.text())
const edited = changes => new Blob([JSON.stringify({ ...source, ...changes })])
function damaged(change) {
  const track = frs.track.slice(0)
  const data = new DataView(track)
  function place(i, p) {
    const at = 22 * i
    for (const [offset, key] of [[4, 'x'], [8, 'y'], [12, 'z']])
      if (key in p) data.setInt32(at + offset, Math.round(p[key] * 1000), true)
    if ('yaw' in p) data.setInt16(at + 16, Math.round(p.yaw * 10000), true)
  }
  change(data, place)
  return exportGhost({ ...frs, track })
}

let rejected = 0
async function reject(file, expected, mode = 'arcade') {
  await assert.rejects(validate(file, mode), expected)
  rejected++
}
await reject(original, /same course/, 'sim')
await reject(new Blob([new Uint8Array(MAX_FILE_BYTES + 1)]), /exceeds/)
await reject(new Blob(['{']), /Could not read/)
await reject(edited({ format: 'unknown' }), /format/)
await reject(edited({ segmentId: 'other' }), /same course/)
await reject(edited({ courseVersion: 0 }), /same course/)
await reject(edited({ rulesVersion: RULES_VERSION - 1 }), /same course/)
await reject(edited({ carId: 'unknown' }), /times or car/)
await reject(edited({ timeMs: 1 }), /times or car/)
await reject(edited({ splitsMs: [0, ...source.splitsMs.slice(1)] }), /times or car/)
await reject(edited({ track: 'abc' }), /Invalid ghost/)
await reject(edited({ extra: true }), /Invalid ghost/)
await reject(damaged(data => data.setUint32(22, 0, true)), /timestamps/)
await reject(damaged((_, place) => place(0, course.at(0.2))), /start/)
await reject(damaged((_, place) => place(1, course.at(0.8))), /launch/)
await reject(damaged((_, place) => place(1, course.at(10))), /speed/)
await reject(damaged((_, place) => place(1, { y: course.start.y - 1 })), /leaves the course/)
await reject(damaged((_, place) => {
  const p = course.at(824)
  place(1, { x: p.x + 5.6 * Math.cos(p.yaw), y: p.y, z: p.z + 5.6 * Math.sin(p.yaw) })
}), /leaves the course/)
await reject(damaged((_, place) => {
  const i = Math.floor(source.splitsMs[0] / 50)
  const backwards = { yaw: course.gates[0].yaw - Math.PI }
  place(i, backwards)
  place(i + 1, backwards)
}), /direction/)

// Keep individual steps within the per-sample speed allowance and the
// geometry on the course. Reject a reversal and a sustained speed excess.
const at = 100, p = sampleGhost(frs, at * 50), start = course.project(p.x, p.z).s
await reject(damaged((_, place) => {
  for (let i = 1; i <= 6; i++) place(at + i, course.at(start + (i === 1 ? -2 : -4 + (i - 2) * 2.5)))
}), /Wrong way/)
await reject(damaged((_, place) => {
  for (let i = 1; i < 100; i++) {
    const q = sampleGhost(frs, (at + i) * 50)
    const s = start + 3.2 * Math.min(i, 20)
    if (course.project(q.x, q.z).s >= s) break
    place(at + i, course.at(s))
  }
}), /Impossible speed/)
console.log(rejected, 'invalid or incompatible submissions rejected')
