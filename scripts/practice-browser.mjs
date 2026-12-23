// Run from game/ after a production build. No debug API, pose changes or seeded times.
// Only loopback GETs are permitted. Stub board reads and block score writes.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
import { loadRaceMap } from './race-map.mjs'
import { practiceInput } from './practice-input.mjs'
import { makeCourse } from '../src/race/course.ts'

const out = '../evidence'
mkdirSync(out, { recursive: true })
const map = loadRaceMap()
const drive = practiceInput(map, makeCourse(map))
const time = ms => new Date(Math.round(ms)).toISOString().slice(15, 23)
const keys = u => (u.gas ? 'w' : u.brake ? 's' : '') + (u.steer < 0 ? 'a' : u.steer > 0 ? 'd' : '')
const inputs = drive.controls.filter((_, i) => i % 12 === 0).map(keys)
const server = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT: '0' } })
server.stderr.pipe(process.stderr)
let browser, page
const shot = name => page.screenshot({ path: out + '/' + name + '.jpg', quality: 88, scale: 'css' })
async function play(url, touch) {
  const label = touch ? 'touch' : 'keyboard'
  const errors = []
  page = await browser.newPage({
    viewport: touch ? { width: 390, height: 844 } : { width: 1080, height: 700 },
    hasTouch: touch, isMobile: touch, acceptDownloads: false, serviceWorkers: 'block',
  })
  page.setDefaultTimeout(30000)
  page.on('pageerror', e => errors.push(e.message))
  page.on('download', () => errors.push('Unexpected export'))
  page.on('websocket', () => errors.push('Unexpected socket'))
  await page.route('**/*', route => {
    const req = route.request(), u = new URL(req.url())
    if (u.origin !== new URL(url).origin || req.method() !== 'GET') {
      errors.push([req.method(), u.origin])
      return route.abort()
    }
    if (u.pathname === '/api/racing/v1')
      return route.fulfill({ json: { race: u.searchParams.get('race'), scores: [] } })
    return route.continue()
  })
  await page.addInitScript(() => {
    window.scoreWrites = 0
    const transaction = IDBDatabase.prototype.transaction
    IDBDatabase.prototype.transaction = function (...args) {
      if (args[1] === 'readwrite') {
        window.scoreWrites++
        throw Error('Score write blocked in smoke')
      }
      return transaction.apply(this, args)
    }
  })
  const clock = new Date('2026-12-12T12:00:00Z')
  await page.clock.install({ time: clock })
  await page.goto(url, { timeout: 120000 })
  await page.waitForSelector('#loading', { state: 'detached', timeout: 120000 })
  await page.evaluate(() => document.fonts.ready)
  assert.equal(await page.evaluate(() => typeof window.gameTest), 'undefined')
  const press = id => touch ? page.tap('#' + id) : page.click('#' + id)
  const text = id => page.textContent('#' + id)
  const frame = ms => page.clock.fastForward(ms)
  const menu = () => page.waitForSelector('#racePanel[open] #raceStart:enabled')
  if (touch) {
    await press('nav')
    await press('mapRace')
  } else await page.keyboard.press('b')
  await menu()
  assert.equal(await text('raceTitle'), 'Calaveras Climb')
  await press('raceLocal')
  assert.equal(await page.inputValue('#raceCar'), 's2000')
  await page.clock.pauseAt(new Date(+clock + 300000))
  await press('raceStart')
  await page.waitForSelector('#raceHud:visible')
  const points = {}
  const cdp = await page.context().newCDPSession(page)
  if (touch) {
    for (const [key, id] of Object.entries({ w: 'goPad', s: 'brakePad', a: 'steerLeft', d: 'steerRight' })) {
      const r = await page.locator('#' + id).boundingBox()
      points[key] = { x: r.x + r.width / 2, y: r.y + r.height / 2, id: key.charCodeAt(0) }
    }
  }
  let held = ''
  async function input(desired) {
    if (held === desired) return
    if (touch) {
      if (held) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      if (desired) await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart', touchPoints: [...desired].map(key => points[key]),
      })
    } else {
      for (const key of held) if (!desired.includes(key)) await page.keyboard.up(key)
      for (const key of desired) if (!held.includes(key)) await page.keyboard.down(key)
    }
    held = desired
  }
  async function countdown() {
    for (let j = 0; j < 6; j++) await frame(500)
    assert.equal(await text('raceSignal'), 'GO')
    assert.equal(await text('raceTime'), '0:00.000')
    assert.doesNotMatch(await text('raceDelta'), /invalid/i)
  }
  await countdown()
  console.log(label, 'green', drive.splits.map(Math.round))
  const captures = new Map([[36, 'deviation'], [55, 'rejoined'], [240, 'gate'], [830, 'finish-approach']])
  for (let i = 0; i < inputs.length;) {
    await input(inputs[i])
    // Coalesce identical controls while retaining every physics tick.
    let end = i + 1
    while (end - i < 5 && inputs[end] === inputs[i] && !captures.has(end) && end % 100) end++
    await frame(100 * (end - i))
    i = end
    if (i % 100 === 0 || captures.has(i)) {
      const hint = await text('raceNext')
      console.log(label, await text('raceTime'), hint)
      assert.equal(await page.isVisible('#raceHud'), true)
      assert.equal(await page.isVisible('#radar'), true)
      assert.equal(await text('raceTime'), time(i * 100))
      assert.equal(await text('raceDelta'), 'Practice · invalid')
      assert.match(hint, /Left the course/)
      const passed = drive.splits.filter(ms => ms <= i * 100).length
      assert.ok(hint.startsWith(passed === 3 ? 'Finish' : 'Gate ' + (passed + 1) + '/3'))
      if (captures.has(i)) await shot(label + '-' + captures.get(i))
    }
  }
  await input('')
  await menu()
  await shot(label + '-result')
  assert.equal(await text('raceTag'), 'Practice finish · invalid')
  assert.equal(await text('raceFinish'), time(drive.splits.at(-1)))
  assert.equal(await text('raceMessage'), 'Left the course · No time saved')
  assert.equal(await text('raceSplits'), '')
  assert.equal(await text('raceStart'), 'Retry')
  assert.equal(await text('raceBack'), 'Free Roam')
  for (const id of ['racePublish', 'raceExport', 'raceDownload', 'racePostSaved', 'raceHud'])
    assert.equal(await page.isVisible('#' + id), false, id)
  assert.equal(await page.locator('.raceRow').count(), 0)
  assert.equal(await page.evaluate(() => window.scoreWrites), 0)
  assert.equal(await page.evaluate(() => document.body.classList.contains('racing')), false)
  assert.equal(await page.locator('#racePanel').evaluate(el => el.scrollWidth <= el.clientWidth), true)
  console.log(label, await text('raceTag'), await text('raceFinish'), await text('raceMessage'))
  if (!touch) {
    await press('raceStart')
    await countdown()
    await input('s')
    for (let j = 0; j < 4; j++) await frame(500)
    await input('')
    assert.match(await text('raceNext'), /Wrong way/)
    assert.equal(await text('raceTime'), '0:02.000')
    await page.keyboard.press('Shift+r')
    await menu()
    assert.equal(await text('raceFinish'), 'Car reset')
    assert.equal(await text('raceTag'), 'No time saved')
    assert.equal(await page.isVisible('#raceHud'), false)
    assert.equal(await page.evaluate(() => document.body.classList.contains('racing')), false)
    // Stay off the road this time. The existing physical recovery
    // threshold may abort practice, but the first deviation must not.
    await press('raceStart')
    await countdown()
    await input('w')
    for (let j = 0; j < 4; j++) await frame(500)
    await input('wa')
    await frame(500)
    await frame(100)
    await input('w')
    for (let j = 0; j < 16 && !(await page.isVisible('#racePanel')); j++) {
      await frame(100)
      if ((await text('raceDelta')).includes('invalid')) break
    }
    assert.equal(await page.isVisible('#raceHud'), true)
    assert.match(await text('raceNext'), /Left the course/)
    for (let j = 0; j < 15 && !(await page.isVisible('#racePanel')); j++) await frame(250)
    await input('')
    await menu()
    assert.equal(await text('raceFinish'), 'Car reset')
    assert.equal(await page.isVisible('#raceHud'), false)
    console.log('PASS retry, wrong way, explicit and physical reset after invalidation')
    await press('raceStart')
    await frame(501)
    await menu()
    assert.match(await text('raceFinish'), /interrupted/)
  }
  await press('raceBack')
  await input('w')
  for (let j = 0; j < 6; j++) await frame(100)
  await input('')
  assert.ok(Number(await text('speed')) > 0)
  assert.equal(await page.isVisible('#raceHud'), false)
  assert.equal(await page.isVisible('#racePanel'), false)
  assert.equal(await page.getAttribute('#nav', 'aria-label'), 'Open map')
  assert.equal(await page.evaluate(() => window.scoreWrites), 0)
  assert.deepEqual(errors, [])
  console.log('PASS', label, 'free drive, no writes, public posts, exports or JS errors')
  await page.close()
}

try {
  const url = (await once(server.stdout, 'data'))[0].toString().trim().split(' ').pop()
  browser = await chromium.launch({ channel: 'chrome', headless: true,
    args: ['--disk-cache-size=1048576', '--media-cache-size=1048576'] })
  console.log('Chrome', browser.version(), 'loopback only')
  if (process.argv[2] !== 'touch') await play(url, false)
  if (process.argv[2] !== 'keyboard') await play(url, true)
} catch (error) {
  if (page && !page.isClosed()) {
    console.error(await page.innerText('body').catch(() => ''))
    await shot('failure').catch(() => {})
  }
  throw error
} finally {
  server.kill()
  await browser?.close()
}
