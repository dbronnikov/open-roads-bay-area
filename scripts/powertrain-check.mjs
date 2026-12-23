import assert from 'node:assert/strict'
import { vehicles, mph } from '../src/vehicles.ts'
import { voices, voiceFor, gearLabel, shaftRPM, gearIndex } from '../src/powertrain.ts'

const plannedIds = ['nsx91', 'sti04', 'gt310']
const expectedSet = new Set([...vehicles.map((v) => v.id), ...plannedIds])
for (const v of vehicles) assert(Object.hasOwn(voices, v.id), 'missing voice for ' + v.id)
for (const id of Object.keys(voices)) assert(expectedSet.has(id), 'unexpected voice ' + id)

const testSpecs = [...vehicles]
for (const [id, tireRadius, topMph, engine] of [
  ['nsx91', 0.31, 168, '3.0 L VTEC V6'],
  ['sti04', 0.316, 155, '2.5 L turbo flat-four'],
  ['gt310', 0.33, 193, '3.8 L flat-six'],
]) {
  if (!testSpecs.some((v) => v.id === id)) {
    testSpecs.push({ ...vehicles[0], id, tireRadius, topSpeed: topMph / mph, engine })
  }
}

for (const spec of testSpecs) {
  const voice = voiceFor(spec)
  assert.equal(gearLabel(spec, -3, '1'), 'R')
  assert.equal(gearLabel(spec, 0, '6'), 'N')
  if (voice.ice) {
    assert([4, 6, 8].includes(voice.ice.pulses.length))
    assert.equal(!!voice.ice.turbo, ['135i', 'evo9', 'sti04'].includes(spec.id))
  }
  if (!voice.box) {
    assert(voice.motor)
    assert.equal(gearLabel(spec, 31, '1'), 'D')
    assert.equal(!!voice.ice, spec.id === 'prius')
    continue
  }
  let previous = 0, label = 'N'
  const shifts = []
  for (let i = 1; i <= spec.topSpeed * 100; i++) {
    const speed = i / 100, gear = gearIndex(spec, speed, previous)
    label = gearLabel(spec, speed, label)
    if (speed > .1) assert.equal(label, String(gear + 1))
    const rpm = shaftRPM(spec, speed, gear)
    assert(rpm >= voice.ice.idle && rpm <= voice.ice.limit)
    if (gear !== previous) {
      assert.equal(gear, previous + 1)
      assert(rpm < shaftRPM(spec, speed, previous))
      assert.equal(gearIndex(spec, speed - .5, gear), gear)
      shifts.push(speed)
    }
    previous = gear
  }
  assert(shifts.length >= 2)
  console.log(spec.id, 'upshifts at m/s', shifts)
}
for (const id of ['z3m99', 'z3m', 'nsx91']) assert.equal(voices[id].box.ratios.length, 5)
for (const id of ['sti04', 'gt310']) assert.equal(voices[id].box.ratios.length, 6)
assert.equal(voices.s2000.ice.limit, 8000)
assert.equal(voices.nsx91.ice.limit, 8000)
assert.equal(voices.sti04.ice.limit, 7000)
assert.equal(voices.gt310.ice.limit, 8500)
assert.equal(voiceFor({ ...vehicles[0], id: 'unlisted' }), voices.miata)
assert.equal(voiceFor({ ...vehicles[0], engine: 'Dual electric motors', id: 'unlisted' }), voices.etron)
console.log('Powertrain check passed for all', testSpecs.length, 'voices.')
