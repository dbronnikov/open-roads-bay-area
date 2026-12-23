// Run after npm run build. Only the fixed-timestep drives use test mode.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { existsSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { once } from 'node:events'

const proc = spawn(process.execPath, ['scripts/serve.mjs'], {
  env: { ...process.env, PORT: '0' },
  stdio: ['ignore', 'pipe', 'inherit'],
})
let browser
try {
  const [banner] = await once(proc.stdout, 'data')
  const url = banner.toString().trim().split(' ').pop()
  browser = await chromium.launch({
    channel: process.env.CHANNEL || (existsSync('/Applications/Google Chrome.app') ? 'chrome' : 'chromium'),
  })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(25000)
  const issues = []
  page.on('pageerror', (error) => issues.push(String(error)))
  page.on('console', (m) => {
    if (m.type() === 'error') issues.push(m.text())
  })
  page.on('response', (r) => {
    if (!r.url().startsWith(url) || r.status() >= 400) issues.push(r.url())
  })
  const press = (k) => page.keyboard.press(k)
  const go = async (path = '') => {
    await page.goto(url + path)
    await page.locator('#loading').waitFor({ state: 'detached', timeout: 45000 })
  }
  const name = 'Milpitas Public Library'
  async function select(query, label = name, custom = true) {
    await press('m')
    await page.fill('#search', query)
    const match = page.locator('#matches').getByRole('button', { name: label, exact: true })
    assert.equal(await match.count(), 1)
    await match.click()
    assert.equal(await page.locator('#placeName').innerText(), label)
    if (!custom) return
    assert(await page.isVisible('#viewBuilding'))
    assert.match(await page.locator('#buildingInfo').textContent(), /Custom model/)
  }
  await go()
  await select('160 North Main Street')
  assert(await page.isEnabled('#route'))
  await page.click('#viewBuilding')
  assert.equal(await page.locator('#viewName').textContent(), name)
  for (const button of ['Portico', 'Library entrance', 'Corner tower', 'See the block', 'North Main']) {
    assert.equal(await page.locator('#viewNow').textContent(), button)
    await page.click('#viewNow')
  }
  await page.click('#driveNow')
  await page.keyboard.down('w')
  await page.waitForFunction(() => Number(document.getElementById('speed').textContent) > 8)
  await page.keyboard.up('w')
  assert.match(await page.locator('#street').innerText(), /N(orth)? Main/i)
  console.log('Live map, address, building views, Drive from here and throttle passed')
  // In the public build City Hall is a destination. The optional fountain
  // preview belongs to a separate civic model.
  await select('Milpitas City Hall', 'Milpitas City Hall', false)
  if (await page.isVisible('#viewBuilding')) {
    assert.match(await page.locator('#buildingInfo').textContent(), /Custom model/)
    await page.click('#viewBuilding')
    assert.equal(await page.locator('#viewNow').textContent(), 'Fountain')
    await page.click('#viewNow')
    assert.equal(await page.locator('#viewNow').textContent(), 'See the block')
    await page.click('#driveNow')
  } else {
    assert(await page.isEnabled('#route'))
    await page.click('#travel')
    assert(await page.isHidden('#pause'))
  }
  await select('Milpitas Library')
  await page.click('#travel')
  assert.match(await page.locator('#street').innerText(), /N(orth)? Main/i)
  console.log('Return from City Hall and Start here passed')
  await go('?test&place=Milpitas%20Public%20Library')
  assert.equal(await page.evaluate(() => gameTest.report().way), 552343698)
  for (const north of [true, false]) {
    await go('?test')
    await page.evaluate(
      (n) =>
        n ? gameTest.approach(13284372385, 5332906375, -8.7) : gameTest.approach(65515393, 4169916996, -29),
      north,
    )
    const advance = (n) => page.evaluate((n) => gameTest.advance(n), n)
    await page.keyboard.down('w')
    if (!north) {
      await page.keyboard.down('a')
      await advance(61)
      await page.keyboard.up('a')
    }
    const end = await advance(north ? 720 : 659)
    await page.keyboard.up('w')
    assert.equal(end.bumps + end.resets, 0)
    assert.equal(end.street, 'North Main Street')
    assert(end.meters > 98)
    console.log(north ? 'Northbound' : 'Southbound', end.meters.toFixed(1), 'm no bumps or resets')
  }
  await page.setViewportSize({ width: 410, height: 860 })
  await go('?building=881468581&daylight')
  assert.equal(await page.locator('#viewName').textContent(), name)
  for (let i = 0; i < 5; i++) {
    const next = await page.locator('#viewNow').boundingBox()
    assert(next && next.x >= 0 && next.x + next.width <= 410 && next.y + next.height <= 860)
    await page.click('#viewNow')
  }
  await page.click('#driveNow')
  assert(await page.isHidden('#preview'))
  assert.deepEqual(issues, [])
  console.log('Portrait daylight, all views, offline resource origins and browser errors passed')
} finally {
  await browser?.close()
  proc.kill()
}
