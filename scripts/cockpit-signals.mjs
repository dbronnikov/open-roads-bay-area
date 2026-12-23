// From a built game: node scripts/milpitas-v8-cockpit.mjs [output-directory]
// No fixture edits, remote requests, or camera overrides. Exercise the root
// page first. Only the controlled drives use the game's ?test simulation clock.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
const { chromium } = createRequire(resolve('package.json'))('playwright')
const channel =
  process.env.CHANNEL ||
  (existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome') ? 'chrome' : 'chromium')
const output = resolve(process.argv[2] || 'data/cockpit-smoke')
mkdirSync(output, { recursive: true })
const inventory = [
  'frs',
  's2000',
  '135i',
  'e46',
  'e90',
  'r1s',
  'z3m',
  'prius',
  'etron',
  'miata',
  'tundra',
  'z06',
  'evo9',
  'crown',
  'z3m99',
  'sti04',
  'gt310',
  'nsx91',
]
const views = ['chase', 'wide', 'hood', 'cockpit']
const survey = JSON.parse(readFileSync('dist/data/ramp-survey.json', 'utf8'))
const meter = survey.sites.find((s) => s.key === -799)
assert(meter?.enabled && meter.lanes === 2 && meter.mount === 'gantry')
const signs = survey.panels.filter((p) => p.site === meter.key)
assert.equal(signs.filter((p) => p.legend === 'STOP HERE ON RED').length, 2)
assert(signs.some((p) => p.legend === '1 CAR PER GREEN / EACH LANE'))
const result = {
  channel,
  entry: [],
  fleet: [],
  signal: [],
  meter: [],
  signs: signs.map((s) => s.legend),
  screenshots: [],
  errors: [],
  passed: false,
}
const server = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT: '0' } })
let browser
try {
  const [banner] = await Promise.race([
    once(server.stdout, 'data'),
    once(server, 'exit').then(() => {
      throw Error('Loopback server failed to start')
    }),
  ])
  const url = banner.toString().trim().split(' ').pop()
  assert.equal(new URL(url).hostname, '127.0.0.1')
  browser = await chromium.launch({ channel, headless: true })
  result.browser = browser.version()
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [844, 390],
  ]) {
    const mobile = width !== 1440
    const page = await browser.newPage({
      viewport: { width, height },
      isMobile: mobile,
      hasTouch: mobile,
      deviceScaleFactor: mobile ? 2 : 1,
    })
    const cdp = mobile ? await page.context().newCDPSession(page) : null
    const fail = (e) => result.errors.push({ width, message: String(e) })
    page.on('pageerror', fail)
    page.on('console', (m) => {
      if (m.type() === 'error' || m.text().includes('GL_INVALID')) fail(m.text())
    })
    page.on('requestfailed', (r) => {
      if (r.failure()?.errorText !== 'net::ERR_ABORTED') fail(r.url())
    })
    page.on('response', (r) => {
      if (r.status() >= 400) fail(r.url() + ' ' + r.status())
    })
    page.on('request', (r) => {
      if (/^https?:/.test(r.url()) && !r.url().startsWith(url)) fail(r.url())
    })
    page.on('websocket', (ws) => fail(ws.url()))
    const act = (selector) => (mobile ? page.locator(selector).tap() : page.locator(selector).click())
    const camera = () => page.locator('#hud').getAttribute('data-camera')
    async function snap(label) {
      const file = width + '-' + label + '.jpg'
      await page.screenshot({ path: join(output, file), type: 'jpeg', quality: 92, scale: 'css' })
      result.screenshots.push(file)
    }
    async function load(query = '') {
      await page.goto(url + query, { timeout: 60000 })
      await page.locator('#loading').waitFor({ state: 'detached', timeout: 60000 })
      await page.evaluate(async () => {
        await document.fonts.ready
      })
      assert.equal(await camera(), 'chase')
      assert.equal(await page.evaluate(() => !!window.gameTest), Boolean(query))
    }
    async function touch(...ids) {
      const touchPoints = await Promise.all(
        ids.map(async (id, i) => {
          const b = await page.locator('#' + id).boundingBox()
          assert(b, id + ' is hidden')
          return { x: b.x + b.width / 2, y: b.y + b.height / 2, id: i + 1 }
        }),
      )
      await cdp.send('Input.dispatchTouchEvent', { type: ids.length ? 'touchStart' : 'touchEnd', touchPoints })
    }
    const cycle = async (expected, mouse = false) => {
      if (mobile || mouse) await act('#cameraPad')
      else await page.keyboard.press('c')
      assert.equal(await camera(), expected)
      assert.match(await page.locator('#cameraPad').getAttribute('aria-label'), /modeled cockpit/i)
    }
    const garage = async (id, handling) => {
      await act('#openGarage')
      await page.locator('#garage').waitFor({ state: 'visible' })
      const present = await page
        .locator('[data-vehicle]')
        .evaluateAll((all) => all.map((b) => b.dataset.vehicle))
      assert.deepEqual(present.sort(), [...inventory].sort())
      const car = '[data-vehicle="' + id + '"]'
      await act(car)
      assert.equal(await page.locator(car).getAttribute('aria-pressed'), 'true')
      if (id === 'z3m99' || id === 'z3m')
        assert((await page.innerText(car)).includes(id === 'z3m' ? '2002' : '1999'))
      const tune = handling === 'sim' ? '#handlingSim' : '#handlingArcade'
      if (!(await page.isChecked(tune))) await act(tune)
      assert(await page.isChecked(tune))
      await act('#garageDrive')
      await page.locator('#garage').waitFor({ state: 'hidden' })
    }
    // Actual player entry, without flags. Leave the game clock running while
    // changing cars, cycling views and using a physical input for this layout.
    await load()
    const missing = await page.evaluate((mobile) => {
      const ids = [
        'openGarage',
        'cameraPad',
        ...(mobile ? ['goPad', 'brakePad', 'steerLeft', 'steerRight', 'driftPad', 'resetPad', 'nav'] : []),
      ]
      return ids.filter((id) => {
        const b = document.getElementById(id),
          r = b.getBoundingClientRect()
        return (
          r.width < 40 ||
          r.height < 40 ||
          r.left < 0 ||
          r.top < 0 ||
          r.right > innerWidth ||
          r.bottom > innerHeight ||
          !b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
        )
      })
    }, mobile)
    assert.deepEqual(missing, [])
    const hand = page.getByRole('button', { name: 'Handbrake', exact: true })
    if (mobile) {
      assert.equal((await hand.textContent()).trim(), 'Handbrake')
      assert(await hand.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    } else assert.match(await page.innerText('#guide'), /Space\s*Handbrake/i)
    const selected = mobile ? 'z3m99' : 's2000'
    await garage(selected, 'sim')
    await cycle('wide', true)
    await cycle('hood')
    await cycle('cockpit', true)
    if (mobile) await touch('goPad')
    else await page.keyboard.down('w')
    await page.waitForFunction(() => Number(document.querySelector('#speed').textContent) >= 9)
    const mph = Number(await page.innerText('#speed'))
    if (mobile) {
      await touch()
      await touch('driftPad')
    } else await page.keyboard.down('Space')
    await page.waitForFunction(() => Number(document.querySelector('#speed').textContent) <= 4)
    assert.equal(await camera(), 'cockpit')
    const slowed = Number(await page.innerText('#speed'))
    if (mobile) await touch()
    else {
      await page.keyboard.up('Space')
      await page.keyboard.up('w')
    }
    await snap('player-cockpit')
    await cycle('chase')
    result.entry.push({ width, height, vehicle: selected, mph, slowed, views })
    console.log(width, 'live root, Garage, cameras and Handbrake passed')
    // Use only the game's documented test harness to frame the standard
    // signal and metered ramp. All driving, tuning and view inputs use UI.
    await load('?test')
    const run = (key, ...args) => page.evaluate(([key, args]) => window.gameTest[key](...args), [key, args])
    const advance = (n) => run('advance', n)
    const lamps = async (asset) =>
      (await run('signalInspection')).filter((l) => l.asset === asset).sort((a, b) => a.lane - b.lane)
    const first = await run('report')
    assert.equal(first.vehicle, selected)
    assert.equal(first.handling, 'sim')
    const intersection = (metres) => run('approach', 3707882185, 8356250176, metres)
    const ramp = (metres) => {
      const yaw = (meter.bearing * Math.PI) / 180
      return run(
        'inspection',
        meter.bar[0] - Math.sin(yaw) * metres + 1.54 * Math.cos(yaw),
        meter.bar[1] + Math.cos(yaw) * metres + 1.54 * Math.sin(yaw),
        yaw,
      )
    }
    await intersection(13)
    for (const mode of views.slice(1)) await cycle(mode)
    // This surveyed mast starts 15.6 s into its 54 s cycle. Check the
    // rendered instance colors at 0, 6.5 and 11.5 simulation seconds.
    for (const [ticks, state] of [
      [0, 'green'],
      [780, 'yellow'],
      [600, 'red'],
    ]) {
      const s = await advance(ticks)
      const heads = await lamps(6652)
      assert.deepEqual(
        heads.map((h) => h.state),
        [state],
      )
      assert.equal(s.view, 'cockpit')
      result.signal.push({ width, heads, street: s.street, seconds: s.seconds })
      if (state === 'red') await snap('park-victoria-red')
    }
    await ramp(12)
    const phases = new Set()
    for (let n = 0; n < 8; n++) {
      const s = await advance(90)
      const heads = await lamps(meter.key)
      assert.deepEqual(
        heads.map((l) => l.lane),
        [0, 1],
      )
      const pair = heads.map((l) => l.state).join('/')
      assert(['green/red', 'red/green', 'red/red'].includes(pair), pair)
      if (pair === 'red/green' && !phases.has(pair)) await snap('calaveras-meter')
      phases.add(pair)
      result.meter.push({ width, heads, street: s.street, seconds: s.seconds })
    }
    assert.equal(phases.size, 3)
    await cycle('chase')
    for (const [i, id] of inventory.entries()) {
      const handling = i % 2 === 0 ? 'sim' : 'arcade'
      await garage(id, handling)
      const start = i % 2 === 0 ? await ramp(21) : await intersection(22)
      assert.equal(start.vehicle, id)
      assert.equal(start.handling, handling)
      assert.equal(start.view, 'chase')
      assert.equal(start.interior, true)
      if (mobile) await touch('goPad')
      else await page.keyboard.down('w')
      const moving = await advance(157)
      assert(moving.speed > 2 && moving.controls.gas, id)
      if (mobile) await touch()
      const before = await run('report')
      const pose = (s) => [s.vehicle, s.x, s.z, s.yaw, s.speed, s.meters, s.seconds, s.controls]
      const drawing = []
      for (const name of views) {
        if (name !== 'chase') await cycle(name, name === 'cockpit')
        const s = await run('report')
        assert.equal(s.view, name)
        assert.deepEqual(pose(s), pose(before))
        assert(s.render.calls > 0 && s.render.triangles > 0)
        drawing.push({ name, calls: s.render.calls, triangles: s.render.triangles })
      }
      if (mobile) await touch('driftPad', 'steerRight')
      else {
        await page.keyboard.up('w')
        await page.keyboard.down('Space')
        await page.keyboard.down('d')
      }
      const braking = await advance(32)
      assert(braking.controls.hand && !braking.controls.brake && braking.controls.steer === 1, id)
      assert(braking.speed < moving.speed && braking.view === 'cockpit', id)
      assert(braking.rimAngle * braking.wheel < 0, id + ' steering')
      const heads = await lamps(i % 2 === 0 ? meter.key : 6652)
      assert.equal(heads.length, i % 2 === 0 ? 2 : 1)
      if (mobile) await touch()
      else {
        await page.keyboard.up('Space')
        await page.keyboard.up('d')
      }
      const released = await advance(4)
      assert.deepEqual(released.controls, { gas: false, brake: false, hand: false, steer: 0 })
      assert(released.margin < 0 && released.bumps === 0 && released.resets === 0, id + ' road clearance')
      const distance = Math.hypot(released.x - start.x, released.z - start.z)
      assert(distance > 1)
      if (id === 'r1s' || id === 'z06' || (width === 1440 && id === 'z3m99')) await snap(id + '-braking')
      result.fleet.push({
        width,
        height,
        id,
        handling,
        drawing,
        heads,
        distance,
        margin: released.margin,
        brakingSpeed: braking.speed,
        speed: moving.speed,
        rimAngle: braking.rimAngle,
      })
      await cycle('chase')
    }
    console.log(width, 'all', inventory.length, 'cars in all four modes, signal and signed meter passed')
    await page.close()
  }
  assert.deepEqual(result.errors, [])
  assert.equal(result.fleet.length, 3 * inventory.length)
  result.passed = true
  console.log('PASS', result.fleet.length * 4, 'camera checks.', output)
} catch (error) {
  result.errors.push({ message: String(error) })
  throw error
} finally {
  await browser?.close()
  server.kill()
  writeFileSync(join(output, 'browser.json'), JSON.stringify(result, null, 2) + '\n')
}
