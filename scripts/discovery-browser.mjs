// Run against a local built game with the framework and Ames Industrial.
// The v21 diagnostic driver places a stationary car and advances the fixed
// clock. Chrome supplies the actual keyboard, touch and dialog events.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { loadRaceMap } from './race-map.mjs'
import { localCourse } from '../src/race/catalog.ts'

const out = process.argv[2] ?? '../evidence'
mkdirSync(out, { recursive: true })
const map = loadRaceMap()
const def = JSON.parse(readFileSync('src/race/courses/ames-industrial.json', 'utf8'))
const { course } = localCourse(map, def)
const { x, z, yaw } = course.start
const key = 'mah-race-discovered-v1:' + course.id
const server = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT: '0' } })
let browser, page
const errors = []
const shot = name => page.screenshot({path: out + '/' + name + '.jpg', quality: 88, scale: 'css', timeout: 90000})
const read = id => page.textContent('#' + id)
const press = k => page.keyboard.press(k)
const status = () => page.evaluate(() => gameTest.report())
const saved = () => page.evaluate(k => localStorage.getItem(k), key)
const advance = n => page.evaluate(n => gameTest.advance(n), n)
const inspect = (offset, facing = yaw + Math.PI) => page.evaluate(p => gameTest.inspection(...p),
  [x + Math.sin(yaw) * offset, z - Math.cos(yaw) * offset, facing])
const ready = async () => {
  await page.waitForSelector('#loading', { state: 'detached', timeout: 240000 })
  await page.evaluate(() => document.fonts.ready)
}
const menu = () => page.waitForSelector('#racePanel[open] #raceStart:enabled')
const position = (p, q) => {
  assert.equal(p.x, q.x)
  assert.equal(p.z, q.z)
}
async function check(url, touch) {
  const label = touch ? 'touch' : 'keyboard'
  const viewport = touch ? { width: 390, height: 844 } : { width: 1280, height: 780 }
  page = await browser.newPage({ viewport, isMobile: touch, hasTouch: touch, deviceScaleFactor: 1 })
  page.setDefaultTimeout(90000)
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  const board = []
  await page.route('**/*', async route => {
    const req = route.request()
    const u = new URL(req.url())
    if (u.origin !== new URL(url).origin || req.method() !== 'GET') {
      errors.push(req.method() + ' ' + u.origin + u.pathname)
      return route.abort()
    }
    if (!u.pathname.startsWith('/api/')) return route.continue()
    // No server or score submissions. Only Climb may request its public tab.
    board.push(u.searchParams.get('race'))
    if (u.pathname !== '/api/racing/v1' || !board.at(-1)?.startsWith('calaveras-climb/') ||
        [...u.searchParams.keys()].some(k => !['race', 'car', 'handling'].includes(k)))
      errors.push('Unexpected API request ' + u.pathname)
    return route.fulfill({ json: { scores: [], race: board.at(-1) } })
  })
  const click = id => touch ? page.tap('#' + id) : page.click('#' + id)
  const openMap = () => touch ? click('nav') : press('m')
  const choose = async () => {
    if (touch) {
      for (let i = 0; i < 12 && await page.inputValue('#raceCourse') !== course.id; i++)
        await click('raceNextCourse')
    } else await page.selectOption('#raceCourse', course.id)
    await menu()
    assert.equal(await read('raceTitle'), course.name)
  }
  await page.goto(url + '?test')
  await ready()
  console.log(label, 'loaded')
  const spawn = await status()
  assert.equal(await saved(), null)
  await openMap()
  await shot(label + '-map')
  // Use the rendered canvas, including the real pointer-up hit target.
  const pin = await page.locator('#big').evaluate((canvas, touch) => {
    const g = canvas.getContext('2d')
    const r = canvas.getBoundingClientRect()
    const { width, height } = canvas
    const data = g.getImageData(0, 0, width, height).data
    let best, distance = Infinity
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] !== 255 || data[i + 1] !== 191 || data[i + 2] !== 88) continue
      const x = r.x + ((i / 4) % width) * r.width / width
      const y = r.y + Math.floor(i / 4 / width) * r.height / height
      const d = touch ? Math.hypot(x - 135, y - 402) : Math.hypot(x - 653, y - 440)
      if (d < distance) { best = { x, y, d }; distance = d }
    }
    return best
  }, touch)
  assert.ok(pin && pin.d < 16, 'visible Ames lock badge in v21 fitted atlas')
  if (touch) await page.touchscreen.tap(pin.x, pin.y)
  else await page.mouse.click(pin.x, pin.y)
  assert.equal(await read('placeName'), course.name)
  assert.equal(await read('travel'), 'Racing')
  assert.match(await read('placeInfo'), /unlock/)
  assert.equal(await saved(), null)
  await click('dismiss')
  await click('mapRace')
  await menu()
  assert.equal(await read('raceTitle'), 'Calaveras Climb')
  assert.equal(await read('raceStart'), 'Start trial')
  await click('raceStart')
  await page.waitForSelector('#raceHud:visible')
  assert.equal(await read('raceSignal'), '3')
  if (touch) await click('raceQuit')
  else await press('Escape')
  await menu()
  await click('raceBack')
  await page.evaluate(p => gameTest.inspection(...p), [spawn.x, spawn.z, spawn.yaw])
  await openMap()
  await click('mapRace')
  await menu()
  await choose()
  console.log(label, 'PASS rendered pin action, new save can stage Climb without any unlock')
  assert.match(await read('raceStart'), /directions|route/i)
  await shot(label + '-locked')
  if (touch) await click('raceStart')
  else {
    await page.focus('#raceStart')
    await press('r')
  }
  await page.waitForSelector('#cue:visible')
  assert.equal((await status()).paused, false)
  position(spawn, await status())
  assert.equal(await saved(), null)
  assert.ok(await page.evaluate(() => gameTest.followRoute()) > 1)
  assert.ok(await page.isHidden('#raceHud'))
  console.log(label, 'locked selection routed without teleport, launch, or unlock')
  if (!touch) {
    await openMap()
    await page.fill('#search', course.name)
    const match = page.getByRole('button', { name: course.name, exact: true })
    await match.press('Enter')
    assert.equal(await read('travel'), 'Racing')
    assert.match(await read('placeInfo'), /unlock/)
    await shot('keyboard-directions')
    await click('travel')
    await menu()
    assert.match(await read('raceStart'), /directions|route/i)
    await click('raceBack')
    await click('route')
    position(spawn, await status())
    await inspect(2, yaw)
    await advance(120)
    assert.equal(await saved(), null)
    await page.keyboard.down('s')
    assert.ok((await advance(160)).speed < 0)
    await page.keyboard.up('s')
    assert.equal(await saved(), null)
    console.log(label, 'map search, parked and backing at the grid stayed locked')
  }
  // Recompute the actual GPS route after the test-only reposition.
  const approach = await inspect(31)
  await openMap()
  await click('mapRace')
  await menu()
  await choose()
  await click('raceStart')
  position(approach, await status())
  await page.waitForSelector('#cue:visible')
  await shot(label + '-flag')
  assert.equal(await saved(), null)
  const cdp = await page.context().newCDPSession(page)
  if (touch) {
    const r = await page.locator('#goPad').boundingBox()
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart',
      touchPoints: [{ x: r.x + r.width / 2, y: r.y + r.height / 2, id: 1 }] })
    await page.waitForSelector('#goPad.down')
  } else await page.keyboard.down('w')
  let p
  for (let n = 0; n < 50; n++) {
    p = await advance(12)
    if (await saved()) break
  }
  if (touch) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  else await page.keyboard.up('w')
  assert.equal(await saved(), '1', JSON.stringify(p))
  assert.equal(p.paused, false)
  assert.ok(await page.isHidden('#raceHud'))
  assert.ok(await page.isHidden('#racePanel'))
  assert.equal(await page.getAttribute('#toast','role'), 'status')
  assert.match(await read('toast'), /unlocked/i)
  assert.ok(await page.isHidden('#cue'), 'arrival must clear the race route')
  await page.waitForSelector('#nearbyRace:visible')
  await shot(label + '-unlocked')
  console.log(label, 'free-drive unlock', p.street, Math.hypot(x - p.x, z - p.z).toFixed(2) + ' m', 'speed', p.speed.toFixed(2))
  if (touch) {
    for (const [width,height] of [[568,320],[844,390],[320,568],[390,844]]) {
      await page.setViewportSize({width,height})
      await page.evaluate(() => new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok))))
      const checked = await page.evaluate(() => {
        const target = document.getElementById('nearbyRace')
        const r = target.getBoundingClientRect()
        const overlaps = [...document.querySelectorAll('#hud button:not(#nearbyRace)')].filter(el => {
          const b = el.getBoundingClientRect()
          return b.width && b.height && r.x < b.right && r.right > b.x && r.y < b.bottom && r.bottom > b.y
        }).map(el => el.id)
        return { inside: r.width >= 44 && r.height >= 44 && r.x >= 0 && r.y >= 0 &&
          r.bottom <= innerHeight && r.right <= innerWidth &&
          target.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)), overlaps }
      })
      assert.deepEqual(checked, { inside: true, overlaps: [] }, width + 'x' + height + ' ' + JSON.stringify(checked))
      if (width === 568) await shot('touch-landscape')
    }
    await click('nearbyRace')
  } else await press('b')
  await menu()
  assert.equal(await read('raceTitle'), course.name)
  assert.equal(await read('raceStart'), 'Start trial')
  position(p, await status())
  await click('raceStart')
  await page.waitForSelector('#raceHud:visible')
  assert.equal(await read('raceSignal'), '3')
  position(course.start, await status())
  assert.ok(await page.isHidden('#nearbyRace'))
  await shot(label + '-grid')
  console.log(label, 'confirmed nearby action opened the right course, explicit start staged at original grid')
  await page.reload()
  await ready()
  assert.equal(await saved(), '1')
  await openMap()
  await click('mapRace')
  await menu()
  await choose()
  assert.equal(await read('raceStart'), 'Start trial')
  position(spawn, await status())
  await click('raceStart')
  await page.waitForSelector('#raceHud:visible')
  position(course.start, await status())
  const stored = await page.evaluate(async () => {
    const db = await new Promise(resolve => { const o = indexedDB.open('milpitas-after-hours-times'); o.onsuccess = () => resolve(o.result) })
    const count = store => new Promise(resolve => {
      const req = db.transaction(store).objectStore(store).count()
      req.onsuccess = () => resolve(req.result)
    })
    const counts = [await count('scores'), await count('tracks')]
    db.close()
    return {counts, keys:Object.keys(localStorage).filter(k => k.startsWith('mah-race-discovered'))}
  })
  assert.deepEqual(stored, { counts: [0,0], keys:[key] })
  assert.deepEqual(errors, [])
  console.log(label, 'PASS persisted jump via Map → Racing, no scores or tracks, mocked Climb board reads', board.length)
  await page.close()
}
try {
  const url = (await once(server.stdout, 'data'))[0].toString().trim().split(' ').pop()
  browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 120000,
    args: ['--disable-background-networking', '--disk-cache-size=1048576'] })
  console.log('Chrome', browser.version())
  for (const mode of ['keyboard', 'touch'])
    if (!process.argv[3] || mode === process.argv[3]) await check(url, mode === 'touch')
} catch(e) {
  if (page && !page.isClosed()) {
    console.log(errors, (await page.innerText('body')).slice(0, 600))
    await shot('failure')
  }
  throw e
} finally {
  server.kill()
  await browser?.close()
}
