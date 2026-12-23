// Run with Node 24+ from the game directory. Uses an isolated browser context
// and ephemeral loopback origin. No records enter the player's local profile.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { loadRaceMap, simulateRun } from './race-map.mjs'
import { createFixture } from './race-fixture.mjs'
import { vehicles } from '../src/vehicles.ts'
import { makeCourse } from '../src/race/course.ts'
import {
  LocalBoard,
  Recorder,
  sampleGhost,
  RULES_VERSION,
  KEEP_PER_CAR,
  MAX_FILE_BYTES,
  MAX_RUN_MS,
  exportGhost,
  importGhost,
} from '../src/race/records.ts'

const map = loadRaceMap(),
  course = makeCourse(map)
const key = {
  segmentId: course.id,
  courseVersion: course.version,
  handling: 'arcade',
  rulesVersion: RULES_VERSION,
}
const real = createFixture(map, course, key)
const blob = exportGhost(real)
const file = JSON.parse(await blob.text())
const copy = await importGhost(blob, key, course)
assert.deepEqual(copy.track, real.track)
assert.deepEqual(copy.score, { ...real.score, id: 'imported' })
assert.deepEqual(Object.keys(file).sort(), [
  'carId',
  'courseVersion',
  'format',
  'handling',
  'rulesVersion',
  'segmentId',
  'splitsMs',
  'timeMs',
  'track',
])
await assert.rejects(new LocalBoard().save(copy, course), /Only completed/)
assert.equal(sampleGhost(real, -1), null)
assert.equal(sampleGhost(real, real.score.timeMs + 1), null)
assert(Math.abs(sampleGhost(real, real.score.timeMs).x - course.gates.at(-1).x) < course.halfWidth)
const modified = (changes) => new Blob([JSON.stringify({ ...file, ...changes })])
const corrupt = (offset, value) => {
  const track = Buffer.from(file.track, 'base64')
  track.writeUInt32LE(value, offset)
  return modified({ track: track.toString('base64') })
}
const invalid = [
  new Blob(['{']),
  new Blob([new Uint8Array(MAX_FILE_BYTES + 1)]),
  modified({ format: 'unknown' }),
  modified({ segmentId: 'wrong' }),
  modified({ courseVersion: 0 }),
  modified({ rulesVersion: RULES_VERSION + 1 }),
  modified({ handling: 'sim' }),
  modified({ carId: 'z3' }),
  modified({ timeMs: -1 }),
  modified({ splitsMs: [] }),
  modified({ splitsMs: [42, 23, 54, file.timeMs] }),
  modified({ splitsMs: [42, ...file.splitsMs.slice(1)] }),
  modified({ extra: 1 }),
  modified({ track: '??' }),
  modified({ track: file.track.slice(4) }),
  corrupt(22, 0),
  corrupt(44, 35),
  corrupt(4, 0),
  corrupt(2208, 0),
  corrupt(real.track.byteLength - 10, 0),
]
for (const bad of invalid) await assert.rejects(importGhost(bad, key, course))
console.log(
  'Real drive round trip',
  real.score.timeMs,
  'ms',
  real.track.byteLength,
  'bytes',
  blob.size,
  'file bytes',
)
console.log('Rejected', invalid.length, 'incompatible, oversized or malformed ghost files')

const p = { x: 0, y: 0, z: 0, yaw: Math.PI - 0.1, bank: -0.05, tilt: 0 }
const q = { ...p, x: 1, yaw: -Math.PI + 0.1, bank: 0.05 }
const short = new Recorder(p)
short.step(50, p)
const exact = short.finish(key, 'frs', [50], q)
assert.equal(exact.track.byteLength, 44)
const mid = sampleGhost(exact, 25)
assert(Math.abs(mid.yaw - Math.PI) < 0.001 && mid.x === 0.5 && mid.bank === 0)
const full = new Recorder(p)
for (let ms = 50; ms <= MAX_RUN_MS; ms += 50) full.step(ms, p)
const max = full.finish(key, 'frs', [1000, 2000, 3000, MAX_RUN_MS], q)
assert(exportGhost(max).size <= MAX_FILE_BYTES)
console.log('Wrapped heading, exact finish, bounded recording', max.track.byteLength, 'bytes')

const drives = [
  ['frs', 'arcade'],
  ['frs', 'sim'],
  ['z3m', 'arcade'],
  ['z3m99', 'arcade'],
].map(([carId, handling]) => {
  const { samples, splits } = simulateRun(
    map,
    course,
    vehicles.find((v) => v.id === carId),
    handling,
  )
  return {
    key: { ...key, handling },
    carId,
    splits: splits.map(Math.round),
    samples: samples.filter((p, i) => i % 6 === 0 || i === samples.length - 1),
  }
})
const server = await createServer({ configFile: false, server: { host: '127.0.0.1', port: 0, hmr: false } })
let browser
try {
  await server.listen()
  const origin = server.resolvedUrls.local[0]
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route(origin, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<progress id="loadProgress" max="100"></progress><p id="loadStatus"></p>',
    }),
  )
  await page.goto(origin)
  const result = await page.evaluate(
    async ({ key, drives }) => {
      const { loadCity } = await import('/src/load.ts')
      const { Terrain } = await import('/src/map.ts')
      const { makeCourse } = await import('/src/race/course.ts')
      const { Recorder, LocalBoard, KEEP_PER_CAR, importGhost, exportGhost } = await import('/src/race/records.ts')
      const { streets, grid, parking } = await loadCity()
      const course = makeCourse(new Terrain(streets, grid, parking))
      const board = new LocalBoard()
      function record({ key, samples, splits, carId }, delay = 0) {
        const pose = (p) => ({ ...p, bank: 0, tilt: 0 })
        const grid = pose(samples[0]),
          recorder = new Recorder(grid)
        for (let ms = 50; ms <= delay; ms += 50) recorder.step(ms, grid)
        for (const p of samples.slice(1, -1)) recorder.step(delay + p.ms, pose(p))
        return recorder.finish(
          key,
          carId,
          splits.map((ms) => delay + ms),
          pose(samples.at(-1)),
        )
      }
      const empty = await board.list(key)
      const attempts = Array.from({ length: KEEP_PER_CAR + 1 }, (_, i) =>
        record(drives[0], (KEEP_PER_CAR - i) * 50),
      )
      await Promise.all([...attempts, ...drives.slice(1).map((d) => record(d))].map((g) => board.save(g, course)))
      const slowestKept = await board.save(record(drives[0], 1000), course)
      const transactions = []
      const tx = IDBDatabase.prototype.transaction
      IDBDatabase.prototype.transaction = function (stores, ...args) {
        transactions.push(stores)
        return tx.call(this, stores, ...args)
      }
      const ranks = await board.list(key, 'frs')
      const loaded = await board.load(ranks[0], course)
      IDBDatabase.prototype.transaction = tx
      const file = exportGhost(loaded)
      const opponent = await importGhost(file, key, course)
      const rejected = await board.save(opponent, course).catch((e) => e.message)
      const stale = await board.load(attempts[0].score, course).catch((e) => e.message)
      // Force a write abort after the score was added but before its ghost was committed.
      const add = IDBObjectStore.prototype.add
      IDBObjectStore.prototype.add = function (...args) {
        if (this.name === 'tracks') return this.transaction.abort()
        return add.call(this, ...args)
      }
      const aborted = await board.save(record(drives[1]), course).catch((e) => e.message)
      IDBObjectStore.prototype.add = add
      Object.defineProperty(window, 'indexedDB', {
        configurable: true,
        get() {
          throw new DOMException('Denied', 'SecurityError')
        },
      })
      const denied = await board.list(key).catch((e) => e.message)
      delete window.indexedDB
      return { empty, ranks, slowestKept, transactions, rejected, stale, aborted, denied }
    },
    { key, drives },
  )
  assert.deepEqual(result.empty, [])
  assert.equal(result.ranks.length, KEEP_PER_CAR)
  assert.equal(result.slowestKept, false)
  assert.deepEqual(
    result.ranks.map((r) => r.timeMs),
    Array.from({ length: KEEP_PER_CAR }, (_, i) => real.score.timeMs + 50 * i),
  )
  assert.deepEqual(result.transactions, [['scores'], ['tracks']])
  assert.match(result.rejected, /Only completed/)
  assert.match(result.stale, /Incomplete/)
  assert.match(result.aborted, /storage unavailable/)
  assert.match(result.denied, /storage unavailable/)
  await page.reload()
  const after = await page.evaluate(async (key) => {
    const { LocalBoard } = await import('/src/race/records.ts')
    const board = new LocalBoard()
    return {
      all: await board.list(key),
      sim: await board.list({ ...key, handling: 'sim' }),
      old: await board.list({ ...key, courseVersion: 0 }),
      changed: await board.list({ ...key, rulesVersion: key.rulesVersion + 1 }),
      different: await board.list({ ...key, segmentId: 'missing' }),
      coupe: await board.list(key, 'z3m'),
      earlyCoupe: await board.list(key, 'z3m99'),
    }
  }, key)
  assert.equal(after.all.length, KEEP_PER_CAR + 2)
  assert.equal(after.sim.length, 1)
  assert.deepEqual([after.old, after.changed, after.different], [[], [], []])
  assert.deepEqual(
    after.coupe.map((s) => s.carId),
    ['z3m'],
  )
  assert.deepEqual(
    after.earlyCoupe.map((s) => s.carId),
    ['z3m99'],
  )
  assert.deepEqual(
    after.all.filter((s) => s.carId === 'frs'),
    result.ranks,
  )
  assert(!after.all.some((s) => 'track' in s))
  assert.deepEqual(errors, [])
  console.log(
    'Chrome IndexedDB passed concurrent writes, pruning, lazy load, import isolation, rollback, denied storage',
  )
  console.log(
    'After reload',
    after.all.length,
    'Arcade',
    after.sim.length,
    'Sim, exact car/year and version isolation passed',
  )
} finally {
  await browser?.close()
  await server.close()
}
