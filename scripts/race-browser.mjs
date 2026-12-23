// Production root, no seeded scores or gameTest on timed drives. One final
// diagnostic session checks an otherwise inaccessible teleport.
// Playwright controls frame cadence so we can play known digital inputs at
// exactly 10 rendered fps. The browser executes every collision and Car.step.
import { chromium } from 'playwright'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { readFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { loadRaceMap, simulateRun } from './race-map.mjs'
import { makeCourse } from '../src/race/course.ts'
import { vehicles } from '../src/vehicles.ts'
const time = (ms) => new Date(Math.round(ms)).toISOString().slice(15, 23)

const out = '../verification/player'
mkdirSync(out, { recursive: true })
const server = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT: '0' } })
let browser, page
const errors = []
const shot = (name) => page.screenshot({ path: out + '/' + name + '.jpg', quality: 90, scale: 'css' })
const read = (id) => page.textContent('#' + id)
const click = (id) => page.click('#' + id)
const key = (name) => page.keyboard.press(name)
const frame = (ms) => page.clock.fastForward(ms)
const menu = () => page.waitForSelector('#racePanel[open] #raceStart:enabled')
const active = () => page.waitForSelector('#raceHud:visible')
const rows = () => page.locator('.raceRow').allTextContents()
const map = loadRaceMap(),
  course = makeCourse(map)
let held = new Set()
async function input(keys = []) {
  const wanted = new Set(keys)
  for (const k of held) if (!wanted.has(k)) await page.keyboard.up(k)
  for (const k of wanted) if (!held.has(k)) await page.keyboard.down(k)
  held = wanted
}
async function open(diagnostics = false, shortcut = false) {
  await page.waitForSelector('#loading', { state: 'detached', timeout: 90000 })
  await page.evaluate(() => document.fonts.ready)
  assert.equal(await page.evaluate(() => typeof window.gameTest), diagnostics ? 'object' : 'undefined')
  assert.match(await read('street'), /Ayer/)
  if (shortcut) {
    await key('b')
  } else {
    await key('m')
    await click('mapRace')
  }
  await menu()
  assert.equal(await read('raceTitle'), 'Calaveras Climb')
  await click('raceLocal')
  console.log('Verified', shortcut ? 'B shortcut' : 'Map → Racing')
}
async function start() {
  await click('raceStart')
  await active()
  assert.equal(await read('raceSignal'), '3')
  assert.equal(await read('raceTime'), '0:00.000')
}
async function countdown() {
  await input(['w'])
  for (const expected of ['3', '2', '2', '1', '1', 'GO']) {
    await frame(500)
    assert.equal(await read('raceSignal'), expected)
    assert.equal(await read('speed'), '0')
    assert.equal(await read('raceTime'), '0:00.000')
  }
}
async function drive(carId, mode, delay = 0) {
  const label = carId + '-' + mode + (delay ? '-repeat' : '')
  const { controls, splits } = simulateRun(
    map,
    course,
    vehicles.find((v) => v.id === carId),
    mode,
    12,
  )
  console.log('Drive', carId, mode, controls.length, splits.map(Math.round), 'delay', delay)
  await start()
  await countdown()
  if (delay) {
    await input()
    await frame(delay)
  }
  for (let i = 0; i < controls.length; i += 12) {
    const u = controls[i]
    await input([
      ...(u.gas ? ['w'] : []),
      ...(u.brake ? ['s'] : []),
      ...(u.steer ? [u.steer < 0 ? 'a' : 'd'] : []),
    ])
    await frame(100)
    if (i % 1200 === 0) {
      console.log('ticks', i, await read('raceTime'), await read('raceNext'))
      if (await page.isVisible('#racePanel')) throw Error(await read('raceFinish'))
      assert.equal(await read('raceTime'), time((i / 120) * 1000 + 100 + delay))
    }
    if (i === Math.floor((splits[0] - 1300) / 100) * 12) await shot('gate-' + label)
    if (i === Math.floor((splits.at(-1) - 1200) / 100) * 12) await shot('finish-' + label)
  }
  await input()
  await menu()
  console.log('Finish', await read('raceFinish'), await read('raceMessage'), await read('raceSplits'))
  assert.equal(await read('raceFinish'), time(splits.at(-1) + delay))
  assert.match(await read('raceMessage'), /Saved/)
  for (const split of splits) assert((await read('raceSplits')).includes(time(split + delay)))
  await shot('results-' + label)
}
async function download(id) {
  const waiting = page.waitForEvent('download')
  await click(id)
  return readFileSync(await (await waiting).path())
}
async function choose(id, mode) {
  await click('raceGarage')
  await page.click('[data-vehicle="' + id + '"]')
  await page.click('label:has(#handling' + mode + ')')
  await click('garageDrive')
  await menu()
  assert.equal(await read('raceMode'), mode)
  assert.equal(await page.inputValue('#raceCar'), id)
}
async function upload(buffer) {
  await page.setInputFiles('#raceFile', { name: 'friend.json', mimeType: 'application/json', buffer })
  await menu()
}
try {
  const url = (await once(server.stdout, 'data'))[0].toString().trim().split(' ').pop()
  console.log('Player entry', url)
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  page = await browser.newPage({ viewport: { width: 1080, height: 700 }, acceptDownloads: true })
  await page.route('**/api/racing/v1*', (route) =>
    route.fulfill({ json: { race: new URL(route.request().url()).searchParams.get('race'), scores: [] } }),
  )
  page.on('request', req => {
    const u = new URL(req.url())
    if (u.protocol === 'blob:' || u.protocol === 'data:') return
    if (u.origin !== new URL(url).origin || req.method() !== 'GET') errors.push([req.method(),u.origin])
  })
  page.on('websocket', () => errors.push('unexpected socket'))
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.setDefaultTimeout(15000)
  const base = new Date('2026-12-12T12:00:00Z')
  await page.clock.install({ time: base })
  await page.goto(url)
  await open()
  assert.deepEqual(await rows(), [])
  await shot('menu')
  await page.clock.pauseAt(new Date(+base + 60000))
  await page.context().setOffline(true)
  await drive('s2000', 'arcade')
  const original = await download('raceExport')
  const run = JSON.parse(original)
  console.log('Exported', original.length, 'bytes')
  await page.context().setOffline(false)
  await page.clock.resume()
  await page.reload()
  await open(false, true)
  await page.clock.pauseAt(new Date(+base + 220000))
  assert.equal((await rows()).length, 1)
  assert.equal(await page.inputValue('#raceGhost'), 'auto')
  assert.deepEqual(await download('raceDownload'), original)
  await start()
  assert.match(await read('raceNext'), /Ghost/)
  await countdown()
  await input()
  for (let j = 0; j < 4; j++) await frame(500)
  await shot('personal-ghost')
  await key('r')
  assert.equal(await read('raceSignal'), '3')
  await key('Shift+r')
  await menu()
  assert.match(await read('raceFinish'), /reset/i)
  await choose('frs', 'Arcade')
  assert.deepEqual(await rows(), [])
  await drive('frs', 'arcade')
  assert.equal((await rows()).length, 1)
  await click('raceAll')
  assert.equal((await rows()).length, 2)
  assert.equal(new Set((await rows()).map((s) => s.slice(-8))).size, 2)
  await shot('all-cars')
  await page.selectOption('#raceCar', 's2000')
  assert.equal((await rows()).length, 1)
  assert.match((await rows())[0], /S2000/)
  await page.locator('.raceRow').click()
  await start()
  assert((await read('raceNext')).includes(time(run.timeMs)))
  await key('p')
  await menu()
  assert.match(await read('raceFinish'), /paused/i)
  await page.selectOption('#raceGhost', 'off')
  await start()
  assert.doesNotMatch(await read('raceNext'), /Ghost/)
  await frame(501)
  await menu()
  assert.match(await read('raceFinish'), /interrupt/i)
  await page.selectOption('#raceGhost', 'auto')
  await drive('frs', 'arcade', 400)
  assert.equal(await page.inputValue('#raceCar'), 'frs')
  assert.equal((await rows()).length, 2)
  await click('raceAll')
  assert.equal((await rows()).length, 3)
  assert.equal((await read('raceSplits')).match(/\+0.400/g)?.length, 4)
  console.log('All PB deltas +0.400 with a prior ghost')
  await choose('frs', 'Sim')
  await click('raceAll')
  assert.deepEqual(await rows(), [])
  await upload(original)
  assert.match(await read('raceNote'), /handling/i)
  await drive('frs', 'sim')
  assert.equal((await rows()).length, 1)
  await choose('frs', 'Arcade')
  for (const [data, re] of [
    [Buffer.from('{'), /read/i],
    [Buffer.alloc(160001), /160/],
    [Buffer.from(JSON.stringify({ ...run, courseVersion: 0 })), /course/i],
  ]) {
    await upload(data)
    assert.match(await read('raceNote'), re)
  }
  const track = Buffer.from(run.track, 'base64')
  track.writeUInt32LE(0, 22)
  await upload(Buffer.from(JSON.stringify({ ...run, track: track.toString('base64') })))
  assert.match(await read('raceNote'), /timestamp/)
  await upload(original)
  assert.match(await read('raceNote'), /Unranked/)
  assert.equal(await page.inputValue('#raceGhost'), 'imported')
  await click('raceAll')
  assert.equal((await rows()).length, 3)
  await shot('import')
  await start()
  await countdown()
  await input()
  for (let j = 0; j < 4; j++) await frame(500)
  await shot('friend-ghost')
  for (const view of ['wide', 'hood', 'cockpit', 'chase']) {
    await key('c')
    await frame(100)
    assert.equal(await page.getAttribute('#hud', 'data-camera'), view)
    if (view === 'cockpit') await shot('friend-cockpit')
  }
  await input(['w', 'a'])
  for (let i = 0; i < 80 && !(await read('raceDelta')).includes('invalid'); i++) await frame(100)
  await input()
  assert(await page.isVisible('#raceHud'))
  assert.match(await read('raceNext'), /course|road/i)
  await shot('off-course')
  await key('Escape')
  await menu()
  assert.equal((await rows()).length, 3)
  await start()
  await countdown()
  await input(['s'])
  for (let j = 0; j < 25 && !(await read('raceDelta')).includes('invalid'); j++) await frame(100)
  await input()
  assert(await page.isVisible('#raceHud'))
  assert.match(await read('raceNext'), /wrong way/i)
  await key('Escape')
  await menu()
  await start()
  await key('g')
  await menu()
  assert.match(await read('raceFinish'), /garage/i)
  await click('raceBack')
  await input(['w'])
  await frame(100)
  await frame(100)
  await frame(100)
  await input()
  assert(Number(await read('speed')) > 0)
  await key('m')
  assert(await page.isVisible('#pause'))
  await page.clock.resume()
  await page.reload()
  await open()
  assert.equal((await rows()).length, 2)
  await click('raceAll')
  assert.equal((await rows()).length, 3)
  await choose('frs', 'Sim')
  assert.equal((await rows()).length, 1)
  console.log('Persistent across reload: 2 FR-S Arcade, 1 S2000 Arcade, 1 FR-S Sim')
  await start()
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await menu()
  assert.match(await read('raceFinish'), /focus/i)
  await click('raceBack')
  await page.goto(url + '?test')
  await open(true)
  await start()
  await page.evaluate(() => window.gameTest.inspection(0, 0, 0))
  await menu()
  assert.match(await read('raceFinish'), /position/i)
  assert.equal((await rows()).length, 1)
  assert.deepEqual(errors, [])
  console.log(
    'PASS normal root, four finishes, reload, exact car filters, modes, PB, selected/off/import, invalid runs, free drive',
  )
} catch (error) {
  if (page) {
    console.error(await page.innerText('body').catch(() => ''), errors)
    await shot('failure').catch(() => {})
  }
  throw error
} finally {
  server.kill()
  await browser?.close()
}
