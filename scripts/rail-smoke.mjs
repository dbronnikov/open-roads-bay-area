// Exercise the same rail cameras, controls and navigation as the shipping build.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'

const server = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT: '0' } })
const channel = existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
  ? 'chrome'
  : 'chromium'
const errors = [],
  failed = [],
  outside = [],
  views = []
let browser
try {
  const [banner] = await once(server.stdout, 'data')
  const url = banner.toString().trim().split(' ').pop()
  browser = await chromium.launch({ channel: process.env.CHANNEL || channel, headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('response', (r) => {
    if (r.status() >= 400) failed.push(r.url())
  })
  page.on('requestfailed', (r) => failed.push(r.url()))
  page.on('request', (r) => {
    if (/^https?:/.test(r.url()) && new URL(r.url()).origin !== new URL(url).origin) outside.push(r.url())
  })
  const read = () => page.evaluate(() => gameTest.report())
  async function go(s) {
    await page.goto(url + '?test' + s)
    await page.waitForSelector('#loading', { state: 'detached', timeout: 45000 })
  }
  const button = (name) => page.locator('#railViews').getByRole('button', { name, exact: true })
  async function seek(t) {
    await page.evaluate((value) => {
      const scrub = document.getElementById('railTime')
      scrub.value = value
      scrub.dispatchEvent(new Event('input'))
    }, t)
  }
  async function shot(key, name = key) {
    const r = await read()
    assert.equal(r.railView, key)
    assert(r.render.triangles > 10000)
    assert.equal(await page.locator('#railViews button[aria-pressed=true]:not(#stopTrain)').count(), 1)
    views.push({ key, seconds: r.railSeconds, screenshot: 'rail-' + name + '.png', calls: r.render.calls })
    await page.keyboard.press('h')
    await page.screenshot({ path: 'rail-' + name + '.png' })
    await page.keyboard.press('h')
  }
  await go('')
  await page.keyboard.press('m')
  await page.fill('#search', 'BART')
  await page.press('#search', 'Enter')
  assert.equal(await page.textContent('#placeName'), 'Milpitas BART Station')
  assert.equal(await page.textContent('#viewBuilding'), 'Explore BART station')
  await page.click('#route')
  await page.evaluate(() => gameTest.followRoute())
  let trip
  for (let i = 0; i < 400; i++) {
    trip = await page.evaluate(() => gameTest.replay(240, false))
    if (trip.complete || trip.bumps || trip.resets) break
  }
  assert(trip.complete && !trip.bumps && !trip.resets && trip.distanceToGoal < 2, JSON.stringify(trip))
  console.log('Ayer Street to Milpitas BART Station', Math.round(trip.meters), 'm, no resets or impacts.')
  await page.keyboard.press('m')
  await page.fill('#search', 'BART')
  await page.press('#search', 'Enter')
  await page.click('#viewBuilding')
  await shot('station')
  await page.mouse.move(440, 420)
  await page.mouse.down()
  await page.mouse.move(525, 441)
  await page.mouse.up()
  await button('Concourse').click()
  await shot('hall')
  await button('Platform').click()
  await shot('platform')
  const started = (await read()).railSeconds
  await button('Pause').click()
  await page.evaluate(() => gameTest.advance(180))
  assert.equal((await read()).railSeconds, started)
  await button('Play').click()
  await page.evaluate(() => gameTest.advance(1920))
  assert.equal((await read()).railSeconds, started + 16)
  await button('Track view').click()
  assert.equal((await read()).railSeconds, 0)
  for (const t of [0, 14, 38, 70, 86, 119, 164, 193, 201, 208, 221, 232, 244, 257, 270, 289]) {
    await seek(t)
    const r = await read()
    assert.equal(r.railSeconds, t)
    assert(r.render.triangles > 10000)
    if (t === 208) await shot('front', 'arrival')
  }
  await button('Follow BART').click()
  await seek(69)
  await shot('follow')
  await seek(232)
  await shot('follow', 'stop')
  await button('Light rail').click()
  await shot('vta')
  await button('Freight yard').click()
  await shot('yard')
  await page.click('#driveNow')
  assert.equal((await read()).street, 'East Calaveras Boulevard')
  assert.equal((await read()).railView, null)
  await page.keyboard.press('t')
  assert.equal((await read()).railView, 'station')
  await page.keyboard.press('Escape')
  assert.equal((await read()).street, 'South Milpitas Boulevard')
  await page.keyboard.down('w')
  const departure = await page.evaluate(() => gameTest.advance(240))
  await page.keyboard.up('w')
  assert(departure.speed > 3 && !departure.bumps && !departure.resets)
  await go('&rail=follow&time=218')
  assert.equal((await read()).railSeconds, 218)
  for (const viewport of [
    { width: 320, height: 568 },
    { width: 390, height: 844 },
    { width: 640, height: 360 },
    { width: 844, height: 390 },
    { width: 1024, height: 768 },
  ]) {
    await page.setViewportSize(viewport)
    await button('Follow BART').click()
    const layout = await page.evaluate(() => {
      const controls = Array.from(
        document.querySelectorAll('#railViews button,#driveNow,#viewMap,#railTime'),
      ).map((b) => b.getBoundingClientRect())
      return controls.every(
        (b, i) =>
          b.width > 0 &&
          b.x >= 0 &&
          b.right <= innerWidth &&
          b.y > 0 &&
          b.bottom <= innerHeight &&
          controls
            .slice(i + 1)
            .every((c) => b.right <= c.left || b.left >= c.right || b.top >= c.bottom || b.bottom <= c.top),
      )
    })
    assert(layout, JSON.stringify(viewport))
    await button('Platform').click()
  }
  assert.deepEqual({ errors, failed, outside }, { errors: [], failed: [], outside: [] })
  writeFileSync(
    'data/rail-browser.json',
    JSON.stringify({ browser: browser.version(), trip, views, departure, errors, failed, outside }, null, 2) +
      '\n',
  )
  console.log('Rail views, pause, scrubbing, map links, drive-away and five screen sizes passed.')
} finally {
  await browser?.close()
  server.kill()
}
