// Test-only playback data from a complete simulated drive.
import { simulateRun } from './race-map.mjs'
import { vehicles } from '../src/vehicles.ts'
import { Recorder } from '../src/race/records.ts'

export function createFixture(map, course, key, carId = 'frs') {
  const spec = vehicles.find((v) => v.id === carId)
  const { samples, splits } = simulateRun(map, course, spec, key.handling)
  const pose = (p) => ({ ...p, tilt: 0, bank: 0 })
  const recorder = new Recorder(pose(samples[0]))
  for (const sample of samples.slice(1, -1)) recorder.step(sample.ms, pose(sample))
  return recorder.finish(key, carId, splits.map(Math.round), pose(samples.at(-1)))
}
