// Run against the production build. Each fresh start also resets the traffic
// clock so the screenshots show repeatable vehicle positions.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'

const cases = [
  ['I-680 South', 'Sinclair Freeway', /Exit 9.*Jacklin/],
  ['I-680 North', 'Sinclair Freeway', /Exit 9.*Jacklin/],
  ['I-880 North', 'Nimitz Freeway', /Exit 8B.*CA-237/, 'freeway-880.png'],
  ['I-880 South', 'Nimitz Freeway', /Stay on I-880 South/],
  ['CA-237 East', 'Southbay Freeway', /CA-237 East/, 'freeway-237.png'],
  ['CA-237 West', 'Southbay Freeway', null],
]
const headings = { North: 0, South: Math.PI, East: Math.PI / 2, West: -Math.PI / 2 }
const channel = existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
  ? 'chrome'
  : 'chromium'
const server = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT: '0' } })
const errors = [],
  failed = [],
  outside = [],
  starts = [],
  drives = []
let browser
try {
  const [banner] = await once(server.stdout, 'data')
  const url = banner.toString().trim().split(' ').pop()
  browser = await chromium.launch({ channel: process.env.CHANNEL || channel, headless: true })
  const viewport = { width: 1440, height: 900 }
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
  page.on('pageerror', (error) => errors.push(String(error)))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  page.on('requestfailed', (r) => failed.push([r.url(), r.failure()?.errorText]))
  page.on('response', (r) => {
    if (r.status() >= 400) failed.push([r.url(), r.status()])
  })
  page.on('request', (r) => {
    if (/^https?:/.test(r.url()) && new URL(r.url()).origin !== new URL(url).origin) outside.push(r.url())
  })
  page.on('websocket', (socket) => outside.push(socket.url()))

  for (const [name, street, expectedCue, screenshot] of cases) {
    await page.goto(url + '?test&place=' + encodeURIComponent(name))
    await page.waitForSelector('#loading', { state: 'detached', timeout: 30000 })
    await page.evaluate(() => document.fonts.ready)
    const start = await page.evaluate(() => window.gameTest.report())
    assert.equal(await page.textContent('#street'), name)
    assert.equal(start.street, street)
    assert(start.margin < -1 && !start.paused && start.speed === 0, name + ' start off roadway or moving')
    assert(Math.cos(start.yaw - headings[name.split(' ')[1]]) > 0.7, name + ' facing wrong direction')
    if (screenshot) {
      await page.keyboard.press('h')
      assert(await page.locator('#hud').isHidden())
      await page.screenshot({ path: screenshot })
      await page.keyboard.press('h')
    }
    await page.keyboard.press('m')
    await page.fill('#search', name)
    await page.press('#search', 'Enter')
    assert.equal(await page.textContent('#placeName'), name)
    await page.fill('#search', 'Ayer Street')
    await page.locator('#matches').getByRole('button', { name: 'Ayer Street', exact: true }).click()
    assert.equal(await page.textContent('#placeName'), 'Ayer Street')
    const routeAvailable = await page.locator('#route').isEnabled()
    starts.push({
      name,
      street,
      way: start.way,
      x: start.x,
      z: start.z,
      yaw: start.yaw,
      routeAvailable,
      screenshot,
    })
    // Westbound CA-237 leaves the crop before the next return interchange.
    assert.equal(routeAvailable, !!expectedCue, name + ' return route')
    if (!routeAvailable) continue
    await page.click('#route')
    const firstCue = await page.locator('#cue').innerText()
    assert.match(firstCue, expectedCue)
    const points = await page.evaluate(() => window.gameTest.followRoute())
    assert(points > 2)
    const streets = new Set()
    let trip
    // Two simulated seconds per sample, with a render near the first fork
    // and another on arrival. The replay only issues digital controls.
    for (let i = 0; i < 300; i++) {
      trip = await page.evaluate(() => window.gameTest.replay(240, false))
      streets.add(trip.street)
      if (trip.complete || trip.bumps || trip.resets) break
      if (i === 7) await page.evaluate(() => window.gameTest.draw())
    }
    await page.evaluate(() => window.gameTest.draw())
    const { meters, seconds, ticks, bumps, resets, distanceToGoal, complete } = trip
    assert(complete && !bumps && !resets && trip.speed === 0 && distanceToGoal < 2, JSON.stringify(trip))
    assert.equal(trip.street, 'Ayer Street')
    assert(await page.locator('#cue').isHidden(), name + ' arrival cue still active')
    drives.push({
      from: name,
      to: trip.street,
      firstCue,
      points,
      meters,
      seconds,
      ticks,
      bumps,
      resets,
      distanceToGoal,
      complete,
      streetSamples: [...streets],
    })
    console.log(name, 'to Ayer Street', Math.round(meters), 'm, no resets or impacts')
  }
  assert.equal(starts.length, 6)
  assert.equal(drives.length, 5)
  const ramps = []
  for (const [name, way, deck] of [
    ['I-880 Flyover', 28379600, true],
    ['Calaveras Loop Ramp', 28379528, false],
  ]) {
    await page.goto(url + '?test&place=' + encodeURIComponent(name))
    await page.waitForSelector('#loading', { state: 'detached', timeout: 30000 })
    const start = await page.evaluate(() => window.gameTest.report())
    assert.equal(start.way, way, name)
    assert.equal(!!start.deck, deck, name)
    assert.equal(await page.textContent('#street'), deck ? 'CA-237 West' : 'Exit 9B · I-880 South')
    assert(start.margin < -1 && !start.paused && start.speed === 0)
    if (deck) {
      await page.keyboard.press('h')
      await page.screenshot({ path: 'freeway-flyover.png' })
    }
    await page.keyboard.down('w')
    const moved = await page.evaluate(() => window.gameTest.advance(180))
    await page.keyboard.up('w')
    assert(moved.meters > 2 && !moved.bumps && !moved.resets && moved.margin < 0, JSON.stringify(moved))
    assert.equal(!!moved.deck, deck)
    ramps.push({ name, way, deck, meters: moved.meters, bumps: moved.bumps, resets: moved.resets })
    console.log(name, 'started and accelerated on the correct level')
  }
  assert.deepEqual({ errors, outside, failed }, { errors: [], outside: [], failed: [] })
  const report = { browser: browser.version(), viewport, starts, ramps, drives, errors, outside, failed }
  writeFileSync('data/freeway-test.json', JSON.stringify(report, null, 2) + '\n')
} finally {
  await browser?.close()
  server.kill()
}
