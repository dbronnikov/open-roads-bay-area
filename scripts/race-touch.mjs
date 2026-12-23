// Real-time smoke test. No controlled clock, debug mode or saved profile.
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
const out = '../verification/touch'
mkdirSync(out, { recursive: true })
const server = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT: '0' } })
let browser, page
const errors = []
try {
  const url = (await once(server.stdout, 'data'))[0].toString().trim().split(' ').pop()
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  })
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  const cdp = await page.context().newCDPSession(page)
  const tap = (id) => page.tap('#' + id)
  const read = (id) => page.textContent('#' + id)
  const menu = () => page.waitForSelector('#racePanel[open] #raceStart:enabled')
  const shot = (name) => page.screenshot({ path: out + '/' + name + '.jpg', quality: 90, scale: 'css' })
  async function point(sel, id) {
    const r = await page.locator(sel).boundingBox()
    assert(r, sel)
    const { width, height } = page.viewportSize()
    assert(
      r.x >= 0 && r.y >= 0 && r.x + r.width <= width + 1 && r.y + r.height <= height + 1,
      sel + ' ' + JSON.stringify(r),
    )
    const p = { x: r.x + r.width / 2, y: r.y + r.height / 2, id }
    assert(await page.evaluate(([p, sel]) => !!document.elementFromPoint(p.x, p.y)?.closest(sel), [p, sel]), sel)
    return p
  }
  await page.goto(url)
  await page.waitForSelector('#loading', { state: 'detached', timeout: 90000 })
  await page.evaluate(() => document.fonts.ready)
  await tap('nav')
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [568, 320],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(200)
    for (const sel of ['#mapRace', '#mapGarage', '#resume']) await point(sel, 1)
    await tap('mapRace')
    await menu()
    assert(await page.locator('#racePanel').evaluate((el) => el.scrollWidth <= el.clientWidth))
    await shot('menu-' + width)
    if (width === 390) {
      await tap('raceGarage')
      await page.tap('label:has(#handlingSim)')
      await tap('garageDrive')
      await menu()
      assert.equal(await read('raceMode'), 'Sim')
    }
    await tap('raceStart')
    await page.waitForSelector('#raceHud:visible')
    await shot('grid-' + width)
    const tools = [
      '#raceRestart',
      '#raceQuit',
      '#cameraPad',
      '#soundPad',
      '#nav',
      '#goPad',
      '#brakePad',
      '#driftPad',
      '#steerLeft',
      '#steerRight',
    ]
    for (const sel of tools) await point(sel, 1)
    const overlaps = await page.evaluate(
      (sels) => {
        const boxes = sels.map((sel) => document.querySelector(sel).getBoundingClientRect())
        return boxes.flatMap((a, i) =>
          boxes.flatMap((b, j) =>
            i < j && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
              ? [[sels[i], sels[j]]]
              : [],
          ),
        )
      },
      [...tools, '#raceClock'],
    )
    assert.deepEqual(overlaps, [])
    await tap('raceRestart')
    const gas = await point('#goPad', 1)
    const left = await point('#steerLeft', 2)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [gas] })
    await page.waitForSelector('#goPad.down')
    if (width === 390) {
      await page.waitForTimeout(1000)
      assert.equal(await read('speed'), '0')
      await page.waitForFunction(() => Number(document.querySelector('#speed').textContent) > 9, undefined, {
        timeout: 12000,
      })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [gas, left] })
      await page.waitForSelector('#steerLeft.down')
      await shot('sim-drive')
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await page.waitForSelector('#goPad.down', { state: 'detached' })
    await tap('cameraPad')
    await tap('raceQuit')
    await menu()
    assert.equal(await read('raceFinish'), 'Trial ended')
    await tap('raceBack')
    await tap('nav')
    console.log('PASS', width, height, await read('raceMode'), await page.getAttribute('#hud', 'data-camera'))
  }
  assert.deepEqual(errors, [])
} catch (error) {
  if (page) {
    console.log(await page.innerText('body'), errors)
    await page.screenshot({ path: out + '/failure.jpg', scale: 'css' })
  }
  throw error
} finally {
  server.kill()
  await browser?.close()
}
