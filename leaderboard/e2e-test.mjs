// Repeatable local E2E test for the staged Cloudflare Worker + Static Assets + D1 leaderboard.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { randomBytes } from 'node:crypto'
import { loadRaceMap } from '../scripts/race-map.mjs'
import { createFixture } from '../scripts/race-fixture.mjs'
import { makeCourse } from '../src/race/course.ts'
import { exportGhost, RULES_VERSION } from '../src/race/ghost.ts'

const siteDir = resolve(process.argv[2] || '../milpitas-after-hours-site')
const env = { ...process.env, WRANGLER_SEND_METRICS: 'false' }

async function getFreePort() {
  return new Promise((res, rej) => {
    const server = createServer()
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close((err) => (err ? rej(err) : res(port)))
    })
    server.on('error', rej)
  })
}

async function waitForServer(url, proc, stderrRef, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) {
      throw new Error(`wrangler dev exited early (${proc.exitCode}):\n${stderrRef.value}`)
    }
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(1000) })
      if (r.status > 0) return
    } catch {
      // Keep polling until listening.
    }
    await new Promise((r) => setTimeout(r, 250))
  }
  throw new Error(`Timed out waiting for wrangler dev at ${url}:\n${stderrRef.value}`)
}

const persistDir = mkdtempSync(join(tmpdir(), 'mah-wrangler-e2e-'))
const port = await getFreePort()
const base = `http://127.0.0.1:${port}`
let proc
const stderrRef = { value: '' }

try {
  // 1. Apply D1 schema locally into an isolated temp state directory.
  execFileSync(
    'wrangler',
    ['d1', 'execute', 'DB', '--local', '--persist-to', persistDir, '--file', 'drizzle/0000_climb.sql', '-y'],
    { cwd: siteDir, env, stdio: 'pipe' },
  )

  // 2. Start wrangler dev against the exact bundled dist/server/index.js.
  proc = spawn(
    'wrangler',
    ['dev', '--local', '--no-bundle', '--ip', '127.0.0.1', '--port', String(port), '--persist-to', persistDir],
    { cwd: siteDir, env, stdio: ['ignore', 'pipe', 'pipe'] },
  )
  proc.stderr.on('data', (chunk) => { stderrRef.value += chunk.toString() })
  proc.stdout.on('data', (chunk) => { stderrRef.value += chunk.toString() })

  await waitForServer(`${base}/`, proc, stderrRef)

  // 3. Static HTML + Open Roads assets + streamed terrain manifest (no monolithic surface.bin).
  const homeRes = await fetch(`${base}/`)
  assert.equal(homeRes.status, 200)
  assert(homeRes.headers.get('content-type')?.includes('text/html'))
  const homeHtml = await homeRes.text()
  assert(homeHtml.includes('id="raceWorld"') && homeHtml.includes('id="racePublish"'), 'Missing race board markup on /')
  assert(homeHtml.includes('Open Roads'), 'Missing Open Roads title/brand on /')
  const entryMatch = homeHtml.match(/src="\.\/(assets\/index-[^"]+\.js)"/)
  assert(entryMatch, 'Missing Vite entry script reference on /')

  const creditsRes = await fetch(`${base}/credits.html`)
  assert.equal(creditsRes.status, 200)
  assert((await creditsRes.text()).includes('Data &amp; credits'))

  const entryRes = await fetch(`${base}/${entryMatch[1]}`)
  assert.equal(entryRes.status, 200)
  assert((await entryRes.text()).includes('/api/racing/v1'))

  const manifestRes = await fetch(`${base}/data/surface/manifest.json`)
  assert.equal(manifestRes.status, 200, 'Expected /data/surface/manifest.json to return 200')
  assert.equal(manifestRes.headers.get('cache-control'), 'no-cache', 'Expected manifest.json cache-control: no-cache')
  const manifest = await manifestRes.json()
  assert(manifest && typeof manifest === 'object')

  const seedRes = await fetch(`${base}/data/surface/seed.bin?v=check`)
  assert.equal(seedRes.status, 200, 'Expected /data/surface/seed.bin to return 200')
  assert(seedRes.headers.get('cache-control')?.includes('immutable'), 'Expected immutable cache-control on versioned surface bin')

  const oldBinRes = await fetch(`${base}/data/surface.bin`)
  assert.equal(oldBinRes.status, 404, 'Expected monolithic /data/surface.bin to be excluded (404)')

  // 4. API rules checks: v2 accepted, v1 rejected with 409.
  const v2Race = `calaveras-climb/1/${RULES_VERSION}/arcade`
  const v1Race = 'calaveras-climb/1/1/arcade'
  const apiV2 = `${base}/api/racing/v1?handling=arcade&race=${encodeURIComponent(v2Race)}`
  const apiV1 = `${base}/api/racing/v1?handling=arcade&race=${encodeURIComponent(v1Race)}`

  const getEmpty = await fetch(apiV2)
  assert.equal(getEmpty.status, 200)
  assert.deepEqual(await getEmpty.json(), { race: v2Race, scores: [], verified: false })

  const getV1 = await fetch(apiV1)
  assert.equal(getV1.status, 409, 'Expected v1 race key to be rejected with 409')

  // 5. POST valid v2 run with shared ghost, verify GET list + ghost + localOnly rejection + duplicate + DELETE.
  const map = loadRaceMap()
  const course = makeCourse(map)
  const key = { segmentId: course.id, courseVersion: course.version, rulesVersion: RULES_VERSION, handling: 'arcade' }
  const frsGhost = createFixture(map, course, key, 'frs')
  const frsBlob = exportGhost(frsGhost)
  const frsBody = await frsBlob.text()
  const driverKey = randomBytes(32).toString('hex')
  const otherKey = randomBytes(32).toString('hex')

  const postRes = await fetch(`${apiV2}&ghost=1`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-mah-driver': driverKey },
    body: frsBody,
  })
  assert.equal(postRes.status, 201, `Expected 201 on valid POST, got ${postRes.status}: ${await postRes.clone().text()}`)
  const { id, driver } = await postRes.json()
  assert(id && driver)

  // Duplicate replay rejected.
  const dupRes = await fetch(`${apiV2}&ghost=0`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-mah-driver': otherKey },
    body: frsBody,
  })
  assert.equal(dupRes.status, 409, 'Expected duplicate replay to return 409')

  // localOnly car rejected.
  const stiGhost = createFixture(map, course, key, 'sti04')
  const stiRes = await fetch(`${apiV2}&ghost=0`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-mah-driver': otherKey },
    body: await exportGhost(stiGhost).text(),
  })
  assert.equal(stiRes.status, 422, 'Expected localOnly car POST to return 422')

  // Appears in GET with mine=1, shared=1.
  const listRes = await fetch(apiV2, { headers: { 'x-mah-driver': driverKey } })
  assert.equal(listRes.status, 200)
  const list = await listRes.json()
  assert.equal(list.scores.length, 1)
  assert.equal(list.scores[0].id, id)
  assert.equal(list.scores[0].carId, 'frs')
  assert.equal(list.scores[0].timeMs, frsGhost.score.timeMs)
  assert.equal(list.scores[0].mine, 1)
  assert.equal(list.scores[0].shared, 1)

  // Shared ghost GET works.
  const ghostUrl = `${base}/api/racing/v1/${id}?handling=arcade&race=${encodeURIComponent(v2Race)}`
  const ghostRes = await fetch(ghostUrl)
  assert.equal(ghostRes.status, 200)
  const ghostPayload = await ghostRes.json()
  assert.equal(ghostPayload.carId, 'frs')
  assert.equal(ghostPayload.timeMs, frsGhost.score.timeMs)

  // Wrong driver cannot delete.
  const wrongDel = await fetch(ghostUrl, { method: 'DELETE', headers: { 'x-mah-driver': otherKey } })
  assert.equal(wrongDel.status, 404)

  // Owner DELETE removes score and cascades ghost.
  const delRes = await fetch(ghostUrl, { method: 'DELETE', headers: { 'x-mah-driver': driverKey } })
  assert.equal(delRes.status, 200)
  assert.deepEqual(await delRes.json(), { removed: true })

  const afterDel = await fetch(apiV2)
  assert.equal(afterDel.status, 200)
  assert.deepEqual((await afterDel.json()).scores, [])

  const ghostAfterDel = await fetch(ghostUrl)
  assert.equal(ghostAfterDel.status, 404, 'Expected ghost to be cascade-deleted')

  console.log(`PASS: wrangler + D1 E2E verified (RULES_VERSION=${RULES_VERSION}, entry=${entryMatch[1]}, driver=${driver})`)
} finally {
  if (proc && proc.exitCode === null) {
    proc.kill('SIGTERM')
    await new Promise((res) => {
      proc.once('exit', res)
      setTimeout(() => { if (proc.exitCode === null) proc.kill('SIGKILL'); res() }, 3000)
    })
  }
  rmSync(persistDir, { recursive: true, force: true })
}
