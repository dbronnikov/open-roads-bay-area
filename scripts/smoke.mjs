import { places } from '../src/places.ts'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
const proc = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT: '0' } })
const [banner] = await once(proc.stdout, 'data')
const url = banner.toString().trim().split(' ').pop()
const errors = [],
  outside = [],
  failed = [],
  files = new Set()
const channel = existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
  ? 'chrome'
  : 'chromium'
let browser
try {
  browser = await chromium.launch({ channel: process.env.CHANNEL || channel, headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
  page.on('pageerror', (error) => errors.push(String(error)))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  page.on('requestfailed', (r) => failed.push([r.url(), r.failure()?.errorText]))
  page.on('response', (r) => {
    if (r.status() >= 400) failed.push([r.url(), r.status()])
  })
  page.on('request', (r) => {
    const target = new URL(r.url())
    if (['http:', 'https:', 'ws:', 'wss:'].includes(target.protocol) && target.origin !== new URL(url).origin)
      outside.push(target.href)
    files.add(target.pathname)
  })
  page.on('websocket', (s) => outside.push(s.url()))
  const go = async (query = '') => {
    await page.goto(url + query, { waitUntil: 'load' })
    await page.waitForSelector('#loading', { state: 'detached', timeout: 30000 })
    await page.evaluate(() => document.fonts.ready)
  }
  const press = (key) => page.keyboard.press(key),
    down = (key) => page.keyboard.down(key),
    up = (key) => page.keyboard.up(key)
  const advance = (count, show = true) =>
    page.evaluate(([n, v]) => window.gameTest.advance(n, v), [count, show])
  const get = () => page.evaluate(() => window.gameTest.report())
  // Normal entry point, real animation frames, keyboard events and audio unlock.
  await go()
  await down('ArrowUp')
  await page.waitForFunction(() => Number(document.getElementById('speed').textContent) > 9, null, {
    timeout: 16000,
  })
  await up('ArrowUp')
  const liveMph = Number(await page.locator('#speed').innerText())
  await press('m')
  await page.locator('#pause').waitFor({ state: 'visible' })
  await press('Escape')
  await page.locator('#pause').waitFor({ state: 'hidden' })
  console.log('Real-time ArrowUp reached', liveMph, 'mph. Map and resume passed.')
  // Keyboard events still go through the normal handlers. Freeze the wall clock so
  // W, S and Space are held for repeatable durations regardless of the test GPU.
  await go('?test')
  const start = await get()
  await press('c')
  const camera = await advance(86)
  assert(camera.wide)
  await press('c')
  await press('f')
  await press('f')
  await down('w')
  const moving = await advance(292)
  await up('w')
  assert(moving.speed > 13 && moving.meters > 14)
  await down('s')
  const braked = await advance(52)
  await up('s')
  assert(braked.speed < moving.speed - 4)
  await down('w')
  await advance(107)
  await up('w')
  await page.waitForTimeout(1850) // Let the audio and camera messages clear.
  await down('d')
  await down('Space')
  const slide = await advance(58)
  await page.waitForTimeout(550)
  await page.screenshot({ path: 'gameplay.png' })
  assert(slide.drift > 0.5, 'slide not detected')
  await up('Space')
  await up('d')
  let off = slide
  for (let i = 0; i < 80 && off.margin < 0.12; i++) off = await advance(3, false)
  assert(off.margin > 0 && off.margin < 7.5, 'expected off-road car before R')
  await press('r')
  const reset = await advance(2)
  assert.equal(reset.speed, 0)
  assert(reset.margin < 0 && reset.resets === 1)
  assert(Math.hypot(reset.x - off.x, reset.z - off.z) < 10)
  await down('ArrowDown')
  const reverse = await advance(145)
  await up('ArrowDown')
  assert(reverse.speed < -1)
  await down('Shift')
  await press('r')
  await up('Shift')
  const home = await advance(3)
  assert(Math.hypot(home.x - start.x, home.z - start.z) < 0.01)
  console.log('Keys, camera, brake, drift, off-road recovery, reverse and spawn passed.')
  // Miss a turn deliberately, then let map-edge recovery do its work.
  await down('w')
  await advance(400)
  await down('a')
  await advance(90, false)
  await up('a')
  const verge = await advance(52)
  assert(verge.margin > 0)
  // Keep pushing toward the verge even if a tree initially bounces us back.
  let recovered = verge
  for (let n = 0; n < 80 && recovered.resets === home.resets; n++) recovered = await advance(6, false)
  await up('w')
  recovered = await advance(1)
  assert(recovered.margin <= 0 && recovered.resets > home.resets, JSON.stringify(recovered))
  console.log('Automatic recovery from the verge passed.')
  // Exercise the playable map itself. Search uses the real DOM, and the test
  // controller follows the same computed route that was shown to the player.
  await go('?test')
  page.setDefaultTimeout(12000)
  const click = (selector) => page.locator(selector).click()
  const openMap = async () => {
    await press('m')
    await page.locator('#pause').waitFor({ state: 'visible' })
  }
  const choose = async (label) => {
    await page.fill('#search', label)
    await page.locator('#matches').getByRole('button', { name: label, exact: true }).click()
    assert.equal(await page.locator('#placeName').textContent(), label)
  }
  await openMap()
  const region = JSON.parse(readFileSync('dist/data/regions/sierra-loop.json'))
  const city = JSON.parse(readFileSync('dist/data/streets.json'))
  const names = new Set(city.profiles.filter(r => !r.unnamed).map(r => r.name))
  for (const [, , road] of region.roads) names.add(road.name)
  assert.equal(await page.locator('#matches button:not(.landmark)').count(), names.size)
  assert.equal(await page.locator('#matches .landmark').count(), places.length + region.anchors.length)
  await page.screenshot({ path: 'city-map.png' })
  await click('#plus')
  await click('#minus')
  await click('#locate')
  const box = await page.locator('#big').boundingBox(),
    x = box.x + box.width / 2,
    y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 55, y + 15, { steps: 5 })
  await page.mouse.up()
  await page.mouse.click(x + 55, y + 15)
  assert.equal(await page.locator('#placeName').textContent(), 'Ayer Street')
  await click('#fit')
  await choose('Great Mall')
  assert.match(await page.locator('#placeInfo').textContent(), /Great Mall Drive/)
  await click('#route')
  assert(await page.locator('#cue').isVisible())
  await openMap()
  await click('#cancelRoute')
  assert(await page.locator('#cue').isHidden())
  async function driveRoute(name, deck) {
    await choose(name)
    await click('#route')
    assert((await page.evaluate(() => window.gameTest.followRoute())) > 50)
    const townStreets = new Set(),
      bridgeWays = new Set()
    let trip
    for (let i = 0; i < 220; i++) {
      trip = await page.evaluate(() => window.gameTest.replay(240))
      townStreets.add(trip.street)
      if (trip.deck) bridgeWays.add(trip.way)
      if (trip.complete || trip.resets || trip.bumps) break
    }
    console.log(name, Math.round(trip.meters), [...townStreets], [...bridgeWays])
    assert(
      trip.complete && trip.bumps === 0 && trip.resets === 0 && trip.distanceToGoal < 2,
      JSON.stringify(trip),
    )
    assert(trip.street === name && bridgeWays.has(deck))
    assert(await page.locator('#cue').isHidden())
    return { ...trip, streetSamples: [...townStreets], bridgeWays: [...bridgeWays] }
  }
  const crossTown = await driveRoute('McCarthy Boulevard', 157811615)
  await go('?test')
  await openMap()
  const south = await driveRoute('East Tasman Drive', 157781960)
  const travels = []
  for (const name of [
    'Dixon Landing Road',
    'Great Mall Drive',
    'Piedmont Road',
    'Boetcher Lane',
    'Warner Lane',
    'Sobeck Lane',
  ]) {
    await openMap()
    await choose(name)
    if (name.endsWith('Lane')) assert(await page.locator('#route').isDisabled())
    await click('#travel')
    const there = await get()
    assert(!there.paused && there.street === name && there.speed === 0 && there.margin < 0)
    await down('w')
    const away = await advance(name.endsWith('Lane') ? 75 : 270)
    await up('w')
    assert(away.meters > there.meters + 1 && away.margin < 0 && there.resets === away.resets)
    travels.push({ name, way: there.way, meters: away.meters - there.meters, margin: away.margin })
  }
  console.log('Open map, selection, directions, overpass, drive-away tests and detached lanes passed.')
  // Fresh deterministic playthrough with no pose writes or shortcuts.
  await go('?test')
  const streets = new Set(),
    legs = [],
    samples = []
  let report
  for (let frame = 1; frame <= 145; frame++) {
    const count = frame === 1 ? 502 : 480
    report = await page.evaluate((n) => window.gameTest.replay(n), count)
    streets.add(report.street)
    if (legs.at(-1) !== report.leg || report.complete) {
      console.log(report.leg, Math.round(report.seconds) + 's', report.street, Math.round(report.y) + ' m')
      legs.push(report.leg)
      samples.push(report)
    }
    if (report.complete) break
  }
  assert(report.complete && report.speed === 0 && report.distanceToPad < 2)
  assert.equal(report.bumps, 0)
  assert.equal(report.resets, 0)
  assert(report.maxMargin < 0 && report.lapSeconds >= 120 && report.lapSeconds < 240)
  assert.deepEqual(legs.slice(0, 4), ['start', 'loop', 'approach', 'hill'])
  for (const street of [
    'Ayer Street',
    'North Park Victoria Drive',
    'Kennedy Drive',
    'Evans Road',
    'East Calaveras Boulevard',
    'Calaveras Road',
  ])
    assert(streets.has(street))
  // This legacy replay finishes at the old map edge. Drive through the
  // shared OSM node, then confirm R retains our outbound direction.
  await down('ArrowUp')
  const through = await advance(180)
  await up('ArrowUp')
  assert(through.x > city.pad[0] + 2 && through.bumps === 0 && through.resets === 0 && through.margin < 0,
    JSON.stringify(through))
  await press('r')
  const uphill = await advance(3)
  assert(uphill.speed === 0 && uphill.margin < 0 && Math.sin(uphill.yaw) > 0.5)
  await down('w')
  const continuing = await advance(300)
  await up('w')
  assert(continuing.x > uphill.x + 10 && continuing.margin < 0)
  console.log('Calaveras through drive, reset and continued climb passed.')
  // Compare the deep link with clicking the exact same footprint on the
  // atlas. Use projected world coordinates so this also catches map drift.
  const pilot = JSON.parse(readFileSync('dist/data/lots.json', 'utf8')).buildings.find(
    (b) => b.osmId === 1137095336,
  )
  assert(pilot.roof != null)
  await go('?test&building=' + pilot.osmId)
  assert.equal(await page.textContent('#viewName'), 'Lacey Drive')
  const buildingLabel = await page.innerText('#viewInfo')
  assert.match(buildingLabel, /LIDAR ROOF/i)
  const streetView = await get()
  assert(streetView.margin < 0)
  await page.screenshot({ path: 'Lacey-Drive.png' })
  await click('#viewNow')
  assert(await page.locator('#siteIcon').isVisible())
  await page.screenshot({ path: 'Lacey-Drive-block.png' })
  await click('#viewNow')
  await click('#viewMap')
  await click('#locate')
  for (let i = 0; i < 3; i++) await click('#plus')
  const px = x + 3.25 * (pilot.ring.reduce((s, p) => s + p[0], 0) / pilot.ring.length - streetView.x)
  const pz = y + 3.25 * (pilot.ring.reduce((s, p) => s + p[1], 0) / pilot.ring.length - streetView.z)
  await page.mouse.move(px, pz)
  assert(await page.locator('#buildingHover').isVisible())
  await page.mouse.click(px, pz)
  assert.equal(await page.textContent('#placeName'), 'Lacey Drive')
  assert.match(await page.innerText('#buildingInfo'), /Fitted roof/i)
  await page.screenshot({ path: 'building-map.png' })
  await click('#viewBuilding')
  assert.equal(await page.innerText('#viewInfo'), buildingLabel)
  await click('#driveNow')
  assert(!(await page.locator('#preview').isVisible()))
  await down('w')
  const leaveHouse = await advance(223)
  await up('w')
  assert(
    leaveHouse.speed > 9 &&
      leaveHouse.street === 'Lacey Drive' &&
      leaveHouse.margin < 0 &&
      leaveHouse.bumps === 0,
  )
  console.log('Lacey Drive link, atlas footprint, block camera and drive-away passed.')
  await page.waitForTimeout(400)
  assert.deepEqual(errors, [])
  assert.deepEqual(outside, [])
  assert.deepEqual(failed, [])
  const results = {
    browser: browser.version(),
    viewport: page.viewportSize(),
    liveMph,
    preview: { buildingLabel, streetView, leaveHouse },
    openMap: { crossTown, south, travels },
    controls: { moving, braked, slide, off, reset, reverse, verge, recovered, through, uphill, continuing },
    streets: [...streets],
    samples,
    report,
    errors,
    outside,
    failed,
    localRequests: [...files],
  }
  writeFileSync('data/browser-test.json', JSON.stringify(results, null, 2) + '\n')
  console.log(
    'Completed',
    report.ticks,
    'ticks and',
    report.frames,
    'frames. Circuit',
    report.lapSeconds,
    's. Closest edge clearance',
    -report.maxMargin,
    'm. Errors / remote / failed',
    errors.length,
    outside.length,
    failed.length,
  )
} finally {
  if (errors.length || failed.length || outside.length) console.log({ errors, failed, outside })
  await browser?.close()
  proc.kill()
}
