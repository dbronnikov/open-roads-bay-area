// Mutation tests affect in-memory copies of observations only.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { judge } from './compare.mjs'
import { scorecard } from './scorecard.mjs'
import { vehicles } from '../../src/vehicles.ts'
const base = JSON.parse(readFileSync(process.argv[2], 'utf8'))
assert.match(base.manifest.baseSHA, /^[0-9a-f]{40}$/)
assert.equal(base.digest, createHash('sha256').update(JSON.stringify(base.rows)).digest('hex'))
assert.equal(base.rows.length, vehicles.length * 2)
const same = judge(base, base)
assert.equal(same.changed, 0)
assert.equal(same.hold, 0)
assert.deepEqual(same.rows.filter(r => r.reviews.length), [])
console.log(`PASS ${base.rows.length} shipped results matched, 0 reviews, 0 holds`)

function check(name, mutate, expected = 'HOLD', index = 1, art = false) {
  const candidate = structuredClone(base)
  mutate(candidate.rows[index], candidate.rows)
  const result = judge(base, candidate, art)
  assert.equal(result.rows[index].status, expected, name)
  assert(!/NaN|undefined/.test(scorecard(base, candidate, result)))
  console.log('PASS', name, '→', expected)
}
check('unreachable 60', r => r.straight.reached = false)
check('brake gain', r => r.straight.brakeGain = 1)
check('failed lift', r => r.straight.lift5 = 60)
check('left/right asymmetry', r => r.left.yaw += 1)
check('unsettled steering', r => r.right.residualSpin = 0.3)
check('rail overlap', r => r.scrape.minGap = -0.1)
check('rail impulse', r => r.scrape.gain = 0.01)
check('rail snag', r => r.scrape.exit = 0)
check('dropped ticks at 144 fps', r => r.mile[3].ticks--)
check('odometer drift', r => r.mile[1].odometer++)
check('missing cadence', r => r.mile = [])
check('missing turn', r => delete r.left)
check('missed Sierra stop', r => r.sierra.complete = false)
check('Sierra departure', r => r.sierra.offTicks++)
check('parking contact', r => r.park[1].hit = true)
check('missing reverse', r => r.park[0].reversed = 0)
check('missing bay', r => r.park.pop())
check('Arcade metric drift', r => r.straight.t60 += 0.001, 'HOLD', 0)
check('Sim tuning above threshold', r => r.straight.t60 += 0.36, 'REVIEW')
check('Sim tuning below threshold', r => r.straight.t60 += 0.01, 'PASS')
check('art-only Sim drift', r => r.straight.t60 += 0.01, 'HOLD', 1, true)
check('art-only speed limiter', r => r.tuning.topSpeed++, 'HOLD', 1, true)
check('removed ID', (_, rows) => rows.splice(0, 2))
const added = structuredClone(base)
added.rows.push(...base.rows.slice(0, 2).map(r => ({ ...r, id: 'new' })))
assert.equal(judge(base, added).added, 2)
assert(judge(base, added).rows.slice(-2).every(r => r.status === 'REVIEW'))
console.log('PASS new ID → REVIEW both modes')
