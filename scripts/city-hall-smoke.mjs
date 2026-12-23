// Exercise City Hall through the map and building controls in the production build.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { chromium } from 'playwright'

const server = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT: '0' } })
const channel = existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
  ? 'chrome'
  : 'chromium'
const errors = [],
  failed = [],
  outside = []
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
  const name = 'Milpitas City Hall'
  const next = () => page.textContent('#viewNow')
  async function openFromMap(term) {
    await page.keyboard.press('m')
    await page.fill('#search', term)
    await page.locator('#matches').getByRole('button', { name, exact: true }).click()
    assert.equal(await page.textContent('#placeName'), name)
    await page.click('#viewBuilding')
    assert.equal(await page.textContent('#viewName'), name)
    assert.equal(await next(), 'Fountain')
  }
  async function capture(suffix) {
    const r = await read()
    assert(r.render.triangles > 10000)
    await page.screenshot({ path: 'city-hall' + suffix + '.png' })
  }
  // Load without any test flags. Check the normal renderer, map, library
  // and the return to real-time driving before stepping the road passes.
  await page.goto(url)
  await page.waitForSelector('#loading', { state: 'detached', timeout: 60000 })
  await page.keyboard.press('m')
  await page.fill('#search', 'Milpitas Library')
  await page.locator('#matches').getByRole('button', { name: 'Milpitas Public Library', exact: true }).click()
  await page.click('#viewBuilding')
  assert.equal(await page.textContent('#viewName'), 'Milpitas Public Library')
  assert.equal(await next(), 'Portico')
  await openFromMap('Milpitas City Hall')
  await page.screenshot({ path: 'city-hall-live.png' })
  await page.click('#driveNow')
  await page.keyboard.down('w')
  await page.waitForFunction(() => Number(document.getElementById('speed').textContent) > 8)
  await page.keyboard.up('w')
  console.log('Normal entry, Library to City Hall via map and live throttle passed.')
  // The street camera stays behind the car. Use the existing replay harness
  // for repeatable, unsteered drives along two mapped boulevard approaches.
  await go('&place=Milpitas+City+Hall')
  assert.equal((await read()).street, 'East Calaveras Boulevard')
  async function pass(label, steps) {
    const start = await read()
    await page.keyboard.down('w')
    for (const [i, n] of steps.entries()) {
      const r = await page.evaluate((ticks) => gameTest.advance(ticks), n)
      console.log(
        label,
        i,
        r.street,
        r.x.toFixed(1),
        r.z.toFixed(1),
        (r.meters - start.meters).toFixed(1),
        'm',
        r.bumps,
        r.resets,
        'edge',
        r.margin.toFixed(2),
      )
      assert(!r.bumps && !r.resets && r.margin < 0)
      await capture('-' + label + '-' + i)
    }
    await page.keyboard.up('w')
  }
  await pass('calaveras', [310, 140, 100, 110])
  await page.evaluate(() => gameTest.inspection(-1318.9, 434.9, -0.258))
  await pass('milpitas', [370, 165, 125, 95])
  await go('')
  await openFromMap('City Hall')
  await capture('')
  await page.click('#viewNow')
  assert.equal(await next(), 'See the block')
  await capture('-plaza')
  await page.click('#viewNow')
  assert.equal(await next(), 'Water garden')
  assert.equal(await page.textContent('#viewInfo'), 'Drag to orbit')
  await capture('-block')
  await page.mouse.move(710, 450)
  await page.mouse.down()
  await page.mouse.move(920, 439)
  await page.mouse.up()
  await page.mouse.wheel(0, -80)
  await page.mouse.dblclick(720, 450)
  await page.click('#viewNow')
  assert.equal(await next(), 'Street level')
  await capture('-garden')
  await page.keyboard.press('c')
  assert.equal(await next(), 'Fountain')
  await page.keyboard.press('ArrowLeft')
  assert.equal(await next(), 'Street level')
  await page.keyboard.press('ArrowRight')
  assert.equal(await next(), 'Fountain')
  await page.keyboard.press('h')
  assert(await page.isHidden('#preview'))
  await page.keyboard.press('h')
  await openFromMap('455 E Calaveras Blvd')
  await page.click('#driveNow')
  assert(await page.isHidden('#preview'))
  await page.keyboard.down('w')
  const departure = await page.evaluate(() => gameTest.advance(180))
  await page.keyboard.up('w')
  assert(departure.speed > 2 && !departure.bumps && !departure.resets, JSON.stringify(departure))
  console.log('Drive-away', departure.street, departure.speed.toFixed(1), 'm/s, no impacts or resets.')
  await page.setViewportSize({ width: 390, height: 844 })
  await go('&building=157811593')
  assert.equal(await page.textContent('#viewName'), name)
  await capture('-phone')
  for (const expected of ['Fountain', 'See the block', 'Water garden', 'Street level']) {
    assert.equal(await next(), expected)
    const bounds = await page.locator('#viewNow').boundingBox()
    assert(
      bounds &&
        bounds.x >= 0 &&
        bounds.x + bounds.width <= 390 &&
        bounds.y >= 0 &&
        bounds.y + bounds.height <= 844,
    )
    await page.click('#viewNow')
  }
  await page.keyboard.press('Escape')
  assert(await page.isHidden('#preview'))
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  })
  phone.on('pageerror', (e) => errors.push(e.message))
  await phone.goto(url + '?building=157811593')
  await phone.waitForSelector('#loading', { state: 'detached', timeout: 60000 })
  for (const label of ['Fountain', 'See the block', 'Water garden', 'Street level']) {
    assert.equal(await phone.textContent('#viewNow'), label)
    await phone.tap('#viewNow')
  }
  await phone.tap('#driveNow')
  await phone.waitForSelector('#goPad:visible')
  await phone.tap('#cameraPad')
  await phone.screenshot({ path: 'city-hall-touch.png', scale: 'css' })
  console.log('Normal phone link, touch view buttons, return to touch driving and camera passed.')
  assert.deepEqual({ errors, failed, outside }, { errors: [], failed: [], outside: [] })
  console.log('City Hall name, address, building link, four views, camera controls and phone layout passed.')
} finally {
  await browser?.close()
  server.kill()
}
