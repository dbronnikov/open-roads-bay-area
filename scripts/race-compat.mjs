// Node 24+. Offline v21 Calaveras compatibility check, no browser storage or HTTP.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { bake } from '../leaderboard/bake.mjs'
import { rulesKey, validate } from '../leaderboard/validate.ts'
import { makeCourse } from '../src/race/course.ts'
import { exportGhost, importGhost, RULES_VERSION } from '../src/race/records.ts'
import { drive } from './race-drive.mjs'
import { loadRaceMap } from './race-map.mjs'

const map = loadRaceMap()
const course = makeCourse(map)
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const baked = readFileSync(new URL('../leaderboard/course.json', import.meta.url))
const parsed = JSON.parse(baked)
assert.equal(parsed.rulesVersion, RULES_VERSION)
assert.deepEqual(bake(map, course), parsed)
assert.equal(course.name, 'Calaveras Climb')
assert.deepEqual(rulesKey, { segmentId: 'calaveras-climb', courseVersion: 1, rulesVersion: RULES_VERSION })

// Captured before multi-course changes at c97cae83 (rulesVersion 1). Export omits the
// random local score ID, so the full ghost file is deterministic per rulesVersion.
for (const [handling, splits, expectedV1] of [
  ['arcade', [23949, 44857, 64253, 83472], 'bbf664898df9a84cdea9298a0b415402deff77795c4106650ffd34d2f6bc468b'],
  ['sim', [23968, 44908, 64316, 83546], 'f092ed7c8b5da5f6dd5a53eb2c744ae59fdcdf358f1b4acf3de821e518e0c9dc'],
]) {
  const { run } = drive(map, course, handling)
  const file = exportGhost(run)
  const text = await file.text()
  const exported = JSON.parse(text)
  assert.equal(exported.rulesVersion, RULES_VERSION)
  const hash = digest(text)
  const v1Hash = digest(JSON.stringify({ ...exported, rulesVersion: 1 }))
  assert.deepEqual(run.score.splitsMs, splits)
  assert.equal(v1Hash, expectedV1, handling + ' v21 ghost payload changed')
  const key = { ...rulesKey, handling }
  const imported = await importGhost(file, key, course)
  assert.deepEqual(imported, { score: { ...run.score, id: 'imported' }, track: run.track })
  assert.deepEqual(await validate(file, handling), imported)
  // Even an otherwise valid climb track must stay in its own ranking.
  for (const changed of [{ segmentId: 'other' }, { courseVersion: 2 }, { rulesVersion: RULES_VERSION - 1 }, { handling: handling === 'sim' ? 'arcade' : 'sim' }])
    await assert.rejects(importGhost(file, { ...key, ...changed }, course), /same course/)
  console.log('PASS v21 Calaveras Climb', handling, 'S2000 splits (ms)', splits, 'rulesVersion', RULES_VERSION, 'ghost SHA-256', hash)
}
