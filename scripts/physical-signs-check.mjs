import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { physicalControl } from '../src/physicalStops.ts'

const read = p => readFileSync(p, 'utf8')
const { controls } = JSON.parse(read('public/data/streets.json'))
const { source, records } = JSON.parse(read('public/data/physical-stops.manifest.json'))
assert.match(source, /Traffic_Signs_view\/FeatureServer\/0$/)
assert.deepEqual(records, JSON.parse(read('src/generated/physicalStops.json')))
assert.equal(records.length, 52)
assert.equal(new Set(records.map(p => p.asset)).size, records.length)
const before = structuredClone(controls)
const seen = new Set()
let signals = 0
for (const control of controls) {
  const actual = physicalControl(Object.freeze(control))
  if (control.kind === 'signal') {
    signals++
    assert.equal(actual, control)
    continue
  }
  const p = records.find(p => p.node === control.node && p.from === control.from)
  if (!p) {
    assert.equal(actual, undefined)
    continue
  }
  assert(p.asset > 0 && p.code === 'R1-1' && Number.isFinite(p.face))
  assert.equal(actual.x,p.x)
  assert.equal(actual.z,p.z)
  assert(!actual.allWay)
  assert.equal(physicalControl({...control, from:-1}),undefined)
  assert.equal(physicalControl({...control, x:control.x+20}),undefined)
  assert.equal(physicalControl({...control, heading:control.heading+Math.PI}),undefined)
  assert.equal(physicalControl({...control, kind:'unknown'}),undefined)
  seen.add(p.asset)
}
assert.deepEqual(controls, before)
assert.equal(seen.size, records.length)
assert.equal(signals, 415)
const scenery = read('src/scenery.ts')
// The original 52 inspected assets must all survive the citywide import.
const imported = JSON.parse(read('public/data/sign-survey.json')).signs
for(const point of records){
  const f=imported.find(f=>f.source==='city'&&f.id===point.asset&&f.code==='R1-1')
  assert(f && Math.hypot(f.x-point.x,f.z-point.z)<3.1 && Math.cos((f.face-point.face)*Math.PI/180)>.7)
}
assert.match(scenery,/for\s*\(const f of localHardware.faces\)\s*\{\s*roadPanel\(/)
assert.doesNotMatch(scenery,/physicalControl\(/)
assert.doesNotMatch(scenery + read('src/freeway.ts') + read('src/berryessa.ts'),/\bsign\(|signBoard\(|routeMarker\(|gantry\(|\bface\(batch/)
assert.doesNotMatch(read('src/controlModels.ts'),/c\.allWay|ALL WAY/)
assert.doesNotMatch(read('src/landmarks.ts'), /\bmarker\(/)
assert.doesNotMatch(read('src/railway.ts'),/3\.94 [+-] 0\.39 \* d/)
console.log({ originalStopsRetained:seen.size, surveyRecords:imported.length, signals, gameplayRules:controls.length })
