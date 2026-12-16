// Run from the project root after npm run build. Exercises the built game
// in Chrome phone emulation and leaves desktop behavior under test too.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'

const portrait = { width: 390, height: 844 }
const landscape = { width: 844, height: 390 }
const mobile = { viewport: portrait, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const pads = [
  'goPad',
  'brakePad',
  'steerLeft',
  'steerRight',
  'driftPad',
  'resetPad',
  'cameraPad',
  'soundPad',
  'nav',
]
const channel =
  process.env.CHANNEL ||
  (existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome') ? 'chrome' : 'chromium')
const errors = [],
  failed = [],
  outside = [],
  files = new Set()
const server = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT: '0' } })
let browser
try {
  const [banner] = await once(server.stdout, 'data')
  const url = banner.toString().trim().split(' ').pop()
  const origin = new URL(url).origin
  assert.equal(new URL(url).hostname, '127.0.0.1')
  browser = await chromium.launch({ channel, headless: true })

  async function open(options) {
    const page = await browser.newPage(options)
    page.setDefaultTimeout(15000)
    page.on('pageerror', (e) => errors.push(String(e)))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    page.on('requestfailed', (r) => failed.push([r.url(), r.failure()?.errorText]))
    page.on('response', (r) => {
      if (r.status() >= 400) failed.push([r.url(), r.status()])
    })
    page.on('request', (r) => {
      const target = new URL(r.url())
      if (target.origin === origin) files.add(target.pathname)
      else if (['http:', 'https:', 'ws:', 'wss:'].includes(target.protocol)) outside.push(target.href)
    })
    page.on('websocket', (ws) => outside.push(ws.url()))
    return page
  }
  async function load(page, query = '?test') {
    await page.goto(url + query, { waitUntil: 'load', timeout: 45000 })
    await page.locator('#loading').waitFor({ state: 'detached', timeout: 45000 })
    await page.evaluate(async () => {
      await document.fonts.ready
    })
  }
  const page = await open(mobile)
  const cdp = await page.context().newCDPSession(page)
  const report = () => page.evaluate(() => window.gameTest.report())
  const advance = (ticks) => page.evaluate((n) => window.gameTest.advance(n), ticks)
  const tap = (id) => page.locator('#' + id).tap()
  const waitMap = (open) => page.locator('#pause').waitFor({ state: open ? 'visible' : 'hidden' })

  // CDP uses CSS pixels. Keep contact IDs stable when crossing from one
  // button to another so this actually tests pointer capture and sliding.
  const point = (id, index) =>
    page.locator('#' + id).evaluate((el, i) => {
      const { left, top, width, height, right, bottom } = el.getBoundingClientRect()
      const x = Math.round(left + width / 2),
        y = Math.round(top + height / 2)
      if (
        width <= 0 ||
        height <= 0 ||
        left < -0.5 ||
        top < -0.5 ||
        right > innerWidth + 0.5 ||
        bottom > innerHeight + 0.5 ||
        !el.contains(document.elementFromPoint(x, y))
      )
        throw Error('Touch target clipped or covered: ' + el.id)
      return { id: i + 1, x, y, radiusX: 5, radiusY: 5, force: 0.8 }
    }, index)
  async function touch(type, ...ids) {
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: await Promise.all(ids.map(point)) })
  }
  const start = (...ids) => touch('touchStart', ...ids)
  const end = () => touch('touchEnd')
  async function controls(values = {}) {
    const expected = { steer: 0, gas: false, brake: false, hand: false, ...values }
    // Pointer moves can be coalesced until the next animation frame.
    await page
      .waitForFunction(
        (state) => {
          const actual = window.gameTest.report().controls
          return Object.entries(state).every(([k, v]) => actual[k] === v)
        },
        expected,
        { timeout: 2500 },
      )
      .catch(async () => {
        assert.deepEqual((await report()).controls, expected)
      })
  }
  async function checkLayout(size) {
    await page.waitForFunction(
      ({ width, height }) =>
        innerWidth === width &&
        innerHeight === height &&
        document.documentElement.classList.contains('touch-ui'),
      size,
    )
    assert.equal(await page.evaluate(() => devicePixelRatio), 2)
    await Promise.all(pads.map(point))
    const { width, height } = await page.locator('#scene').boundingBox()
    assert(Math.abs(size.width - width) < 2 && Math.abs(size.height - height) < 2, 'Canvas did not resize')
  }
  async function screenshot(name) {
    const image = await page.screenshot({ path: 'mobile-' + name + '.png', scale: 'device' })
    const size = page.viewportSize()
    assert.equal(image.readUInt32BE(16), size.width * 2)
    assert.equal(image.readUInt32BE(20), size.height * 2)
  }

  // Exercise normal requestAnimationFrame play before the deterministic tests.
  await load(page, '')
  await checkLayout(portrait)
  await start('goPad')
  await page.waitForFunction(() => Number(document.getElementById('speed').textContent) > 9, null, {
    timeout: 20000,
  })
  const liveMph = Number(await page.locator('#speed').textContent())
  await end()
  console.log('Real-time touch throttle reached', liveMph, 'mph')

  await load(page)
  await checkLayout(portrait)
  const initial = await report()
  await controls()
  await start('goPad')
  await controls({ gas: true })
  const moving = await advance(292)
  assert(moving.speed > 13 && moving.meters > 14 && moving.margin < 0)
  await screenshot('portrait')
  await end()
  await controls()

  await page.setViewportSize(landscape)
  await checkLayout(landscape)
  await controls()
  await start('goPad', 'steerRight', 'driftPad')
  await controls({ gas: true, steer: 1, hand: true })
  const slide = await advance(58)
  assert(slide.drift > 0.5 && slide.yaw > moving.yaw + 0.15, JSON.stringify(slide))
  await screenshot('landscape')
  await touch('touchCancel')
  await controls()
  await tap('resetPad')
  const reset = await advance(1)
  assert(reset.resets === initial.resets + 1 && reset.margin < 0 && reset.speed === 0)

  await start('goPad', 'steerLeft')
  await controls({ gas: true, steer: -1 })
  const left = await advance(110)
  assert(left.yaw < reset.yaw - 0.1 && left.speed > 4)
  await touch('touchMove', 'brakePad', 'steerRight')
  await controls({ brake: true, steer: 1 })
  const brake = await advance(28)
  assert(brake.speed > 0 && brake.speed < left.speed - 2)
  const reverse = await advance(142)
  assert(reverse.speed < -1)
  await end()
  await controls()
  await tap('resetPad')
  await tap('cameraPad')
  const camera = await advance(20)
  assert.equal(camera.wide, !initial.wide)
  await tap('cameraPad')
  await tap('soundPad')
  const sound = await report()
  assert.equal(sound.wide, initial.wide)
  assert.equal(sound.muted, !initial.muted)
  await tap('soundPad')
  assert.equal((await report()).muted, initial.muted)
  console.log(
    'Rotation, simultaneous input, drift, cancel, reset, steering, pedal slide, reverse, camera and mute passed',
  )

  // Pause using a second contact while accelerating. A held hardware key
  // must also clear before resume, even without receiving a keyup event.
  await page.keyboard.down('ArrowLeft')
  await start('goPad')
  await controls({ gas: true, steer: -1 })
  await start('goPad', 'nav')
  await end()
  await waitMap(true)
  const paused = await report()
  assert(paused.paused)
  assert.equal((await advance(40)).seconds, paused.seconds)
  await tap('resume')
  await waitMap(false)
  await controls()
  assert.equal((await advance(36)).speed, 0)
  await page.keyboard.up('ArrowLeft')

  async function travel(name) {
    await tap('nav')
    await waitMap(true)
    await tap('search')
    await page.locator('#search').fill(name)
    await page.locator('#matches').getByRole('button', { name, exact: true }).tap()
    assert.equal(await page.locator('#placeName').textContent(), name)
    await tap('travel')
    await waitMap(false)
    await controls()
    const arrival = await report()
    assert(
      !arrival.paused && arrival.street === name && arrival.speed === 0 && arrival.margin < 0,
      JSON.stringify(arrival),
    )
    await start('goPad')
    const leaving = await advance(160)
    await end()
    await controls()
    assert(leaving.meters > arrival.meters + 3 && leaving.margin < 0 && leaving.resets === arrival.resets)
    return { name, way: arrival.way, meters: leaving.meters - arrival.meters, viewport: page.viewportSize() }
  }
  const horizontal = await travel('Great Mall Drive')
  await page.setViewportSize(portrait)
  await checkLayout(portrait)
  const vertical = await travel('Dixon Landing Road')
  console.log('Multi-touch map pause and resume passed. Searched, traveled and drove away in both layouts.')
  // A long press returns to the initial Ayer Street pose from across town.
  await start('resetPad')
  await page.waitForTimeout(850)
  await end()
  const home = await advance(1)
  assert(Math.hypot(home.x - initial.x, home.z - initial.z) < 0.01 && home.speed === 0)
  await controls()

  // An actual two-finger zoom must not be misinterpreted as a tap when
  // the second contact lifts. Do the same check for a one-finger pan.
  await tap('nav')
  await waitMap(true)
  const gesture = async (type, ...xs) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: xs.map((x, id) => ({ id, x, y: 435 })),
    })
  assert.match(await page.innerText('#mapHint'), /Pinch to zoom/)
  for (let i = 0; i < 3; i++) {
    await gesture('touchStart', 175, 215)
    await gesture('touchMove', 135, 255)
    await gesture('touchMove', 84, 306)
    await end()
  }
  await page.waitForFunction(() => document.querySelector('#mapHint').textContent.includes('or building'))
  assert(await page.locator('#selection').isHidden())
  const mapImage = () => page.locator('#big').evaluate((canvas) => canvas.toDataURL())
  const beforePan = await mapImage()
  await gesture('touchStart', 155)
  await gesture('touchMove', 240)
  await end()
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  )
  assert((await mapImage()) !== beforePan, 'The map did not move')
  assert(await page.locator('#selection').isHidden())
  await tap('resume')
  await waitMap(false)

  // Check both 3D views and use the adjoining road to resume driving.
  const pilot = JSON.parse(readFileSync('dist/data/lots.json', 'utf8')).buildings.find(
    (b) => b.roof != null && b.omitted !== true,
  )
  await load(page, '?test&building=' + pilot.osmId)
  await page.locator('#preview').waitFor({ state: 'visible' })
  const buildingStreet = await page.innerText('#viewName')
  await tap('viewNow')
  await page.locator('#siteIcon').waitFor({ state: 'visible' })
  await tap('viewMap')
  await waitMap(true)
  await page.touchscreen.tap(191, 401)
  await tap('viewBuilding')
  await tap('driveNow')
  await controls()
  await start('goPad')
  const onResidential = await advance(142)
  await end()
  assert(onResidential.street === buildingStreet && onResidential.speed > 4)
  console.log('Pinch zoom, pan, building selection, both previews and residential driving passed.')
  await page.close()

  const desktop = await open({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    hasTouch: false,
    isMobile: false,
  })
  await load(desktop)
  assert.equal(await desktop.locator('html.touch-ui').count(), 0)
  assert(await desktop.locator('#goPad').isHidden())
  await desktop.keyboard.down('ArrowUp')
  const keyboard = await desktop.evaluate(() => window.gameTest.advance(135))
  await desktop.keyboard.up('ArrowUp')
  assert(keyboard.speed > 5 && keyboard.margin < 0)
  await desktop.close()

  assert.deepEqual(errors, [])
  assert.deepEqual(outside, [])
  assert.deepEqual(failed, [])
  const summary = {
    browser: browser.version(),
    channel,
    emulation: mobile,
    landscape,
    liveMph,
    controls: {
      moving,
      slide,
      canceled: true,
      reset,
      left,
      brake,
      reverse,
      home,
      wide: camera.wide,
      muted: sound.muted,
    },
    map: {
      pausedSeconds: paused.seconds,
      noStuckInputs: true,
      pinchAndPan: true,
      buildingPreview: onResidential.street,
      travels: [horizontal, vertical],
    },
    desktop: { touchControlsHidden: true, keyboardSpeed: keyboard.speed },
    screenshots: ['mobile-portrait.png', 'mobile-landscape.png'],
    errors,
    outside,
    failed,
    localRequests: [...files],
  }
  writeFileSync('data/mobile-test.json', JSON.stringify(summary, null, 2) + '\n')
  console.log('Desktop keyboard and mobile smoke passed. No page errors, failed requests or remote requests.')
} finally {
  if (errors.length || failed.length || outside.length) console.log({ errors, failed, outside })
  await browser?.close()
  server.kill()
}
