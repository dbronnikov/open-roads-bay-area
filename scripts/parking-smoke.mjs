// Run against the production build with node scripts/parking-smoke.mjs.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { places } from '../src/places.ts'

const destinations = [
  ['Ocean Supermarket', 'ocean'],
  ['Marina Grocery', 'marina'],
  ['Safeway', 'safeway'],
  ['Great Mall', 'mall'],
]
const channel = existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
  ? 'chrome'
  : 'chromium'
const server = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT: '0' } })
const errors = [],
  failed = [],
  outside = []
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
    const target = new URL(r.url())
    if (/^https?:$/.test(target.protocol) && target.origin !== new URL(url).origin) outside.push(target.href)
  })
  page.on('websocket', (s) => outside.push(s.url()))

  const get = () => page.evaluate(() => window.gameTest.report())
  const advance = (ticks) => page.evaluate((n) => window.gameTest.advance(n), ticks)
  const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
  const press = (key) => page.keyboard.press(key)
  const freshStart = async () => {
    await page.goto(url + '?test')
    await page.locator('#loading').waitFor({ state: 'detached' })
    await page.evaluate(() => document.fonts.ready)
    const start = await get()
    assert.equal(start.street, 'Ayer Street')
    assert.equal(start.meters, 0)
    return start
  }
  const choose = async (name) => {
    await press('m')
    await page.locator('#pause').waitFor({ state: 'visible' })
    await page.fill('#search', name)
    await page.locator('#matches').getByRole('button', { name, exact: true }).click()
    assert.equal(await page.textContent('#placeName'), name)
  }

  // Two empty, striped bays on the left of the default S2000. Both are
  // 6.02 m from the aisle center, well outside its 3.2 m half-width.
  async function parkAndReturn(name, bay, throttle, turn, straighten) {
    await choose(name)
    await page.locator('#travel').click()
    const start = await get()
    const hold = async (key, ticks) => {
      await page.keyboard.down(key)
      const state = await advance(ticks)
      await page.keyboard.up(key)
      return state
    }
    const drive = await hold('w', throttle)
    const turning = await hold('a', turn)
    await advance(straighten)
    const parked = await hold('s', 56)
    const centerError = distance(parked, bay)
    const offset = Math.abs(
      (parked.x - start.x) * Math.cos(start.yaw) + (parked.z - start.z) * Math.sin(start.yaw),
    )
    assert(offset > 5.5 && offset < 6.5 && centerError < 0.35, name + ' ' + JSON.stringify(parked))
    assert(Math.abs(parked.yaw - start.yaw + Math.PI / 2) < 0.08)
    const idle = await advance(504)
    assert(parked.speed === 0 && idle.speed === 0 && idle.seconds - parked.seconds > 4)
    assert(distance(parked, idle) < 0.01)

    // Begin reversing straight, then unwind the turn and use the handbrake
    // to stop near the original point in the aisle.
    await page.keyboard.down('s')
    const reversing = await advance(76)
    await page.keyboard.down('a')
    await advance(74)
    await page.keyboard.up('s')
    const leaving = await advance(147)
    await page.keyboard.up('a')
    await advance(143)
    const returned = await hold('Space', 120)
    assert(reversing.speed < -1 && leaving.speed < -1 && returned.speed === 0)
    assert(distance(start, returned) < 1 && Math.abs(start.yaw - returned.yaw) < 0.1)
    for (const state of [start, drive, turning, parked, idle, reversing, leaving, returned]) {
      assert(state.parking && state.margin < 0 && !state.paused, name + ' ' + JSON.stringify(state))
      assert(state.bumps === 0 && state.resets === 0, name + ' ' + JSON.stringify(state))
      // Stay inside the smaller half-span of the 101 x 95 m garage roof.
      if (name === 'Great Mall Garage') assert(distance(state, { x: -1028.09, z: 2021.89 }) < 45)
    }
    console.log(name, 'parked', offset.toFixed(2), 'm off center, stopped and backed into the aisle.')
    return { name, bay, offset, start, parked, idle, reversing, returned }
  }

  await freshStart()
  const maneuvers = [
    await parkAndReturn('Safeway', { x: -1142.12, z: 96.1 }, 119, 191, 36),
    await parkAndReturn('Great Mall Garage', { x: -1035.82, z: 2030.7 }, 114, 198, 41),
  ]
  const visits = []
  for (const [name, id] of destinations) {
    await choose(name)
    await page.locator('#travel').click()
    const arrival = await get()
    assert(!arrival.paused && arrival.parking && arrival.speed === 0, name + ' ' + JSON.stringify(arrival))
    await press('h')
    assert(await page.locator('#hud').isHidden())
    // The off-road recovery threshold is shorter than this four-second stop.
    const idle = await advance(480)
    assert(idle.seconds - arrival.seconds > 3.5 && distance(idle, arrival) < 0.01)
    assert(idle.parking && idle.resets === arrival.resets && idle.bumps === arrival.bumps)
    const image = 'parking-' + id + '.png'
    await page.screenshot({ path: image })
    await press('h')

    // Leave the spawn point under power. R must stop the moving car
    // on a nearby aisle without sending it back out onto the public road.
    await page.keyboard.down('w')
    const moving = await advance(90)
    await page.keyboard.up('w')
    assert(moving.speed > 1 && distance(moving, idle) > 0.5, name + ' ' + JSON.stringify(moving))
    assert(moving.parking && moving.resets === idle.resets && moving.bumps === idle.bumps)
    await press('r')
    const reset = await advance(2)
    assert(reset.parking && reset.speed === 0 && reset.resets === moving.resets + 1)
    assert(distance(reset, moving) < 10, name + ' ' + JSON.stringify(reset))
    visits.push({ name, image, arrival, idle, moving, reset })
    console.log(name, 'Start here, idle, drive and local reset passed.')
  }

  const drives = []
  const targets = places.filter((p) => p.yaw != null)
  for (const arrival of targets) {
    const { name } = arrival
    const start = await freshStart()
    await choose(name)
    assert(await page.locator('#route').isEnabled(), 'No route from Ayer Street to ' + name)
    if (name === 'Great Mall') {
      await page.locator('#plus').click()
      await page.screenshot({ path: 'parking-map.png' })
    }
    await page.locator('#route').click()
    assert(await page.locator('#cue').isVisible())
    assert(distance(await get(), start) < 0.01, 'Set route moved the car')
    // Follow the exact path selected through the atlas. The replay controller
    // sends digital steering, gas and brake through the normal physics loop.
    const points = await page.evaluate(() => window.gameTest.followRoute())
    assert(points > 1)
    const streets = new Set()
    let trip
    for (let i = 0; i < 240; i++) {
      trip = await page.evaluate(() => window.gameTest.replay(240))
      streets.add(trip.street)
      if (trip.complete || trip.resets || trip.bumps) break
    }
    console.log(name, Math.round(trip.meters), 'm', [...streets])
    assert(
      trip.complete &&
        trip.parking &&
        trip.speed === 0 &&
        trip.distanceToGoal < 2 &&
        trip.resets === 0 &&
        trip.bumps === 0,
      name + ' ' + JSON.stringify(trip),
    )
    assert(await page.locator('#cue').isHidden())
    const distanceToStartHere = distance(trip, visits.find((v) => v.name === name)?.arrival ?? arrival)
    assert(distanceToStartHere < 10, name + ' routing and fast travel disagree')
    drives.push({ name, points, streetSamples: [...streets], distanceToStartHere, ...trip })
  }
  const shortcuts = []
  for (const name of [...destinations.map(([name]) => name), 'Great Mall Garage']) {
    await page.goto(url + '?test&place=' + encodeURIComponent(name))
    await page.locator('#loading').waitFor({ state: 'detached' })
    const arrival = await get()
    const goal = visits.find((place) => place.name === name)?.arrival ?? maneuvers[1].start
    assert(arrival.parking && !arrival.paused && !arrival.resets && distance(goal, arrival) < 0.1, name)
    if (name === 'Great Mall Garage') {
      await press('c')
      await press('h')
      await advance(180)
      await page.screenshot({ path: 'parking-garage.png' })
    }
    shortcuts.push(name)
  }
  assert.deepEqual(errors, [])
  assert.deepEqual(failed, [])
  assert.deepEqual(outside, [])
  const results = {
    browser: browser.version(),
    viewport,
    maneuvers,
    visits,
    drives,
    shortcuts,
    errors,
    failed,
    outside,
  }
  writeFileSync('data/parking-browser.json', JSON.stringify(results, null, 2) + '\n')
} finally {
  if (errors.length || failed.length || outside.length) console.log({ errors, failed, outside })
  await browser?.close()
  server.kill()
}
