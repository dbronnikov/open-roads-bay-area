// Run after npm run build. Use the same stretch of road for every launch.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { chromium } from 'playwright'

const channel =
  process.env.CHANNEL ||
  (existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome') ? 'chrome' : 'chromium')
const server = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT: '0' } })
const errors = []
let browser
try {
  const [banner] = await once(server.stdout, 'data')
  const url = banner.toString().trim().split(' ').pop() + '?test'
  browser = await chromium.launch({ channel, headless: true })
  async function open(options) {
    const page = await browser.newPage(options)
    page.on('pageerror', (error) => errors.push(String(error)))
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text())
    })
    await page.goto(url)
    await page.waitForFunction(() => window.gameTest)
    return page
  }
  const page = await open({ viewport: { width: 1280, height: 800 } })
  const report = () => page.evaluate(() => window.gameTest.report())
  const advance = () => page.evaluate(() => window.gameTest.advance(120, false))
  const key = (name) => page.keyboard.press(name)
  const pose = ({ x, z, yaw }) => [x, z, yaw]
  const selected = '[data-vehicle][aria-pressed="true"]'
  const preview = () => page.locator(selected).getAttribute('data-vehicle')
  const button = (id) => `[data-vehicle="${id}"]`

  const initial = await report()
  await key('g')
  await page.locator('#garage').waitFor()
  const ids = await page
    .locator('[data-vehicle]')
    .evaluateAll((buttons) => buttons.map((b) => b.dataset.vehicle))
  const coreFleet = ['frs', 's2000', '135i', 'e46', 'e90', 'r1s', 'z3m', 'prius', 'etron', 'miata', 'tundra', 'z06', 'evo9', 'crown', 'z3m99', 'sti04', 'gt310', 'nsx91']
  assert(ids.length >= coreFleet.length, `Expected at least ${coreFleet.length} vehicles, got ${ids.length}`)
  assert.equal(new Set(ids).size, ids.length, 'Duplicate vehicle IDs in garage')
  for (const id of coreFleet) assert(ids.includes(id), 'Missing core vehicle: ' + id)
  assert.equal(await preview(), initial.vehicle)
  await key('ArrowRight')
  const choice = ids[(ids.indexOf(initial.vehicle) + 1) % ids.length]
  assert.equal(await preview(), choice)
  await page.keyboard.down('w')
  await key('r')
  await key('c')
  const frozen = await advance()
  assert(frozen.paused && frozen.garage && !frozen.controls.gas)
  for (const k of ['vehicle', 'seconds', 'resets', 'wide']) assert.equal(frozen[k], initial[k])
  await key('Enter')
  const driving = await report()
  assert(!driving.paused && !driving.garage && !driving.controls.gas)
  assert.equal(driving.vehicle, choice)
  await page.keyboard.up('w')

  // Cancel from a moving car, then from an active map search.
  await page.keyboard.down('w')
  const moving = await advance()
  await key('g')
  await key('ArrowLeft')
  assert.equal(await preview(), initial.vehicle)
  await key('Escape')
  const resumed = await report()
  assert(!resumed.paused && !resumed.garage && !resumed.controls.gas)
  for (const k of ['vehicle', 'speed', 'x', 'z', 'yaw']) assert.equal(resumed[k], moving[k])
  await page.keyboard.up('w')
  await key('m')
  await page.fill('#search', 'Great Mall')
  await page.click('#mapGarage')
  await page.click('#garageBack')
  assert((await report()).paused && (await page.isVisible('#pause')))
  assert.equal(await page.inputValue('#search'), 'Great Mall')
  await page.locator('#matches').getByRole('button', { name: 'Great Mall', exact: true }).click()
  await page.click('#route')
  assert(await page.isVisible('#cue'))
  const route = await page.textContent('#cue')

  // Exercise Garage 2.0 live search (keyboard-safe 'g'), make/drive/GLB/favorites filters, sort, and OEM paint swatches.
  await page.click('#openGarage')
  await page.click('#garageSearch')
  await page.keyboard.type('gt3')
  assert(await page.locator('#garage[open]').isVisible(), 'Typing "g" in search must not close garage')
  assert((await page.locator('#fleet [data-vehicle]').count()) >= 1)
  await page.keyboard.press('Escape')
  assert.equal(await page.inputValue('#garageSearch'), '')
  assert.equal(await page.locator('#fleet [data-vehicle]').count(), ids.length)
  // Make filter
  await page.selectOption('#garageMake', 'Honda')
  const hondaCount = await page.locator('#fleet [data-vehicle]').count()
  assert(hondaCount >= 1 && hondaCount < ids.length, 'Make filter should narrow fleet to Honda')
  await page.selectOption('#garageMake', 'all')
  // Drivetrain filter
  await page.click('#garageDrives button[data-drive="AWD"]')
  const awdCount = await page.locator('#fleet [data-vehicle]').count()
  assert(awdCount >= 1 && awdCount < ids.length, 'Drivetrain filter should narrow fleet to AWD')
  await page.click('#garageDrives button[data-drive="all"]')
  // 1:1 GLB toggle
  if (await page.locator('#garageGlbOnly').isVisible()) {
    await page.click('#garageGlbOnly')
    const glbCount = await page.locator('#fleet [data-vehicle]').count()
    assert(glbCount >= 1 && glbCount <= ids.length, '1:1 GLB toggle should show GLB models')
    await page.click('#garageGlbOnly')
  }
  // Favorites toggle + filter pill
  await page.click('#vehicleFav')
  assert.equal(await page.locator('#vehicleFav').getAttribute('aria-pressed'), 'true')
  await page.click('#garageCategories button[data-category="favorites"]')
  assert.equal(await page.locator('#fleet [data-vehicle]').count(), 1)
  await page.click('#garageCategories button[data-category="all"]')
  // Random ("Surprise Me") picker selects a different vehicle in the filtered list
  const beforeRandom = await preview()
  await page.click('#garageRandom')
  const afterRandom = await preview()
  assert.notEqual(afterRandom, beforeRandom, 'Random picker should choose a different vehicle')
  await page.click(button(beforeRandom))
  // Sort
  await page.selectOption('#garageSort', 'power')
  const topPowerId = await page.locator('#fleet [data-vehicle]').first().getAttribute('data-vehicle')
  await page.selectOption('#garageSort', 'weight')
  const lightestId = await page.locator('#fleet [data-vehicle]').first().getAttribute('data-vehicle')
  assert.notEqual(topPowerId, lightestId, 'Power sort and weight sort should order fleet differently')
  await page.selectOption('#garageSort', 'featured')
  const swatches = page.locator('#paintSwatches button')
  if ((await swatches.count()) > 1) {
    await swatches.nth(1).click()
    assert.equal(await swatches.nth(1).getAttribute('aria-checked'), 'true')
  }
  await page.click('#garageBack')

  const wave1Sample = ['model3p', 'r1t', 'porsche_911gt3', 'ferrari_458'].filter((id) => ids.includes(id))
  const fleet = [...coreFleet, ...wave1Sample]
  const speeds = {}
  for (const id of fleet) {
    const before = await report()
    await page.click('#openGarage')
    await page.click(button(id))
    assert.equal(await preview(), id)
    assert(Number(await page.textContent('#carSprint')) > 0, id)
    await page.click('#garageDrive')
    const after = await report()
    assert(!after.garage && !after.paused && after.vehicle === id, id)
    assert.deepEqual(pose(after), pose(before))
    assert.equal(after.speed, 0)
    if (id === fleet[0]) {
      assert(await page.isVisible('#cue'))
      assert.equal(await page.textContent('#cue'), route)
    }
    await key('Shift+r')
    assert.deepEqual(pose(await report()), pose(initial))
    await page.keyboard.down('w')
    speeds[id] = (await advance()).speed
    await page.keyboard.up('w')
    assert(speeds[id] > 2, id)
  }
  assert(speeds.r1s > 2 * speeds.prius && speeds.e90 > speeds.tundra)
  await page.reload()
  await page.waitForFunction(() => window.gameTest)
  assert.equal((await report()).vehicle, fleet.at(-1))
  assert.equal(
    await page.evaluate(() => JSON.parse(localStorage.getItem('open-roads.favorites') || '[]').length),
    1,
    'Favorite bookmark should persist across reload',
  )
  await page.close()

  const portrait = { width: 390, height: 844 }
  const phone = await open({ viewport: portrait, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
  for (const [size, id] of [
    [portrait, 'tundra'],
    [{ width: 844, height: 390 }, 'frs'],
  ]) {
    await phone.setViewportSize(size)
    await phone.tap('#openGarage')
    await phone.tap(button(id))
    for (const selector of ['#garageBack', '#turntable', selected, '#garageDrive']) {
      await phone.locator(selector).evaluate((el) => {
        const { left, right, top, bottom } = el.getBoundingClientRect()
        const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2)
        if (left < -1 || top < -1 || right > innerWidth + 1 || bottom > innerHeight + 1 || !el.contains(hit))
          throw Error('Clipped or covered garage control ' + (el.id || el.dataset.vehicle))
      })
    }
    await phone.tap('#garageDrive')
    const state = await phone.evaluate(() => window.gameTest.report())
    assert(state.vehicle === id && !state.paused && !state.garage, id)
  }
  await phone.close()
  assert.deepEqual(errors, [])
  console.log('Garage keyboard, map, persistence, all launches, and both touch layouts passed.')
} finally {
  if (errors.length) console.error(errors)
  await browser?.close()
  server.kill()
}
