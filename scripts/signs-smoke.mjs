import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { signalState } from '../src/controls.ts'
import { dt } from '../src/drive.ts'
const { controls } = JSON.parse(readFileSync('dist/data/streets.json', 'utf8'))
const errors = [],
  views = []
const channel = existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
  ? 'chrome'
  : 'chromium'
const server = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT: '0' } })
let browser
try {
  const [banner] = await Promise.race([
    once(server.stdout, 'data'),
    once(server, 'exit').then(() => {
      throw Error('Server failed')
    }),
  ])
  const url = banner.toString().trim().split(' ').pop()
  browser = await chromium.launch({ channel: process.env.CHANNEL || channel, headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
  page.on('pageerror', (e) => errors.push(String(e)) && console.error(e))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('requestfailed', (r) => errors.push(r.url()))
  page.on('request', (r) => {
    if (/^https?:/.test(r.url()) && !r.url().startsWith(url)) errors.push(r.url())
  })
  await page.goto(url + '?test')
  await page.waitForSelector('#loading', { state: 'detached', timeout: 45000 })
  await page.keyboard.press('h')
  const out = process.argv[2] || 'data/sign-views'
  mkdirSync(out, { recursive: true })
  const signs = JSON.parse(readFileSync('dist/data/sign-survey.json')).signs
  const sites = JSON.parse(readFileSync('src/generated/meterSites.json'))
  const drives = [],
    timing = [],
    meterChecks = []
  const run = (fn, ...params) => page.evaluate(([fn, args]) => window.gameTest[fn](...args), [fn, params])
  const shots = async (label) => {
    const state = await run('report')
    await page.screenshot({ path: out + '/' + label + '.png' })
    views.push({
      label,
      street: state.street,
      x: state.x,
      z: state.z,
      seconds: state.seconds,
      calls: state.render.calls,
      triangles: state.render.triangles,
    })
    console.log(label, state.render.calls, state.render.triangles)
  }
  const drive = async (label, n = 150) => {
    const start = await run('report')
    await page.keyboard.down('w')
    const end = await run('advance', n)
    await page.keyboard.up('w')
    const metres = Math.hypot(end.x - start.x, end.z - start.z)
    const result = {
      label,
      metres,
      bumps: end.bumps - start.bumps,
      resets: end.resets - start.resets,
      margin: end.margin,
      street: end.street,
    }
    console.log(result)
    assert(metres > 1 && result.bumps === 0 && result.resets === 0 && end.margin < 0, JSON.stringify(result))
    drives.push(result)
  }
  async function state(c, asset, expected, heads) {
    const start = await run('report')
    let ticks = 0
    while (
      !expected.every(
        (s, i) =>
          signalState(c, start.seconds + ticks * dt, i) === s &&
          signalState(c, start.seconds + ticks * dt + 0.12, i) === s,
      )
    ) {
      ticks += 6
      assert(ticks * dt < 110)
    }
    const { seconds } = await run('advance', ticks + 3)
    const lamps = (await run('signalInspection')).filter((a) => a.asset === asset)
    assert.equal(lamps.length, heads, JSON.stringify(lamps))
    for (const l of lamps) assert.equal(l.state, expected[l.lane])
    timing.push({ asset, seconds, lamps })
  }
  const c = controls.find((c) => c.node === 3707882185 && c.from === 8356250176)
  await run('approach', c.node, c.from, 16)
  await drive('Park Victoria / Calaveras')
  await run('approach', c.node, c.from, 10)
  for (const tone of ['green', 'yellow', 'red']) {
    await state(c, 6652, [tone], 1)
    await shots('intersection-' + tone)
  }
  async function ramp(key, label) {
    const site = sites.find((s) => s.key === key)
    const yaw = (site.bearing * Math.PI) / 180,
      [x, z] = site.bar
    const pose = (d, u) =>
      run(
        'inspection',
        x - Math.sin(yaw) * d + Math.cos(yaw) * u,
        z + Math.cos(yaw) * d + Math.sin(yaw) * u,
        yaw,
      )
    const meter = { meter: true, group: key, lanes: site.lanes }
    await pose(17, 1.64)
    await drive(label)
    await pose(6.5, 1.54)
    for (const [name, colors] of [
      ['left', ['green', 'red']],
      ['hold', ['red', 'red']],
      ['right', ['red', 'green']],
    ]) {
      await state(meter, key, colors, key === -739 ? 4 : 2)
      await shots(label + '-' + name)
    }
    if (key === -799) {
      await run('detail', -441.85, -424.45, 2.2, -443.8, -434.6, 6.1, 1.46)
      await shots('each-lane')
      await run('detail', -442.68, -429.0, 2.75, -443.8, -434.6, 6.06, 3.5)
      await shots('meter-legend')
      await run('detail', -434.5, -400.6, 1.5, -431.43, -409.62, 1.824, 3.5)
      await shots('stop-here-on-red')
    }
    if (key === -739) {
      await run('detail', -201.6, 584.5, 1.6, -201, 594, 2.5, 1.4)
      await shots('southbound-post')
    }
    const before = await run('report')
    await page.keyboard.press('m')
    const paused = await run('advance', 900, false)
    assert.equal(paused.seconds, before.seconds)
    await page.keyboard.press('Escape')
  }
  await ramp(-799, 'calaveras-north')
  await ramp(-739, 'calaveras-south')
  // Stream every metered entry. Check the actual instanced lamp buffers
  // after moving across town, including a dark site and a three-lane arm.
  for (const site of sites) {
    const [x, z] = site.bar ?? site.right
    const yaw = (site.bearing * Math.PI) / 180
    await run('inspection', x - 10 * Math.sin(yaw), z + 10 * Math.cos(yaw), yaw)
    const expected = site.enabled
      ? site.mount === 'gantry'
        ? site.lanes - Number(site.key === -906)
        : (Number(!!site.left) + Number(!!site.right)) * (site.key === -739 ? 2 : 1)
      : 0
    const take = async () => {
      const lamps = (await run('signalInspection')).filter((l) => l.asset === site.key)
      assert.equal(lamps.length, expected, JSON.stringify([site.key, lamps]))
      assert(lamps.every((l) => l.state !== 'yellow'))
      const green = new Set(lamps.filter((l) => l.state === 'green').map((l) => l.lane))
      assert(green.size <= 1)
      return lamps
    }
    const before = await take()
    await run('advance', Math.round(1.5 / dt))
    const after = await take()
    meterChecks.push({ key: site.key, before, after })
    if (site.key === -8711) {
      await drive('McCarthy / WB 237')
      await shots('mccarthy')
    }
    if (site.key === -8802) await shots('single-lane')
    if (site.key === -8804) await shots('three-lanes')
    if (site.key === -876) await shots('jacklin-dark')
  }
  async function detail(id, label, th = 2.51, magnification = 3.8) {
    const f = signs.find((f) => f.id === id)
    assert(f)
    const { x, z } = f,
      h = ((f.face - 180) * Math.PI) / 180,
      s = Math.sin(h),
      c = Math.cos(h)
    const u = id === 3367 ? -8.7 : f.side === 'left' ? 2.7 : -2.7
    await run('inspection', x - s * 18 + c * u, z + c * 18 + s * u, h)
    await run('detail', x - s * 8 + c * u, z + c * 8 + s * u, 1.62, x, z, th, magnification)
    await shots(label)
  }
  await detail(1674, 'ayer-speed')
  await detail(1579, 'park-victoria-stop')
  await detail(3367, 'calaveras-westbound', 2.592, 4.5)
  await detail(3371, 'calaveras-eastbound', 2.592, 3.5)
  await detail(5542818, 'meter-on')
  await detail(5542833, 'warning', 2.99, 2.68)
  await detail(5542842, 'merge', 2.78, 2.82)
  await detail(3525, 'radar', 2.975, 2.6)
  await detail(3875, 'curve-advisory', 3.174, 2.3)
  await detail(2698, 'street-blades', 3.18, 2.48)
  await detail(4064, 'pedestrian', 2.93, 2.45)
  await detail(1655, 'school-zone', 2.927, 2.76)
  await run('approach', c.node, c.from, 10)
  const perf = await page.evaluate(async () => {
    const times = []
    for (let frame = 0; frame < 25; frame++) {
      await new Promise(requestAnimationFrame)
      const start = performance.now()
      window.gameTest.advance(2)
      times.push(performance.now() - start)
    }
    times.shift()
    times.sort((a, b) => a - b)
    return {
      metric: 'Headless Chromium CPU frame submission ms, 24 warm frames, two simulation ticks each',
      median: times[12],
      p95: times[22],
      renderer: window.gameTest.report().render,
    }
  })
  await page.setViewportSize({ width: 412, height: 852 })
  await run('approach', 5372825614, 469919762, 9)
  await shots('ayer-mobile')
  assert.deepEqual(errors, [])
  const report = { views, timing, drives, meterChecks, perf, errors }
  writeFileSync(out + '/browser.json', JSON.stringify(report, null, 2) + '\n')
  console.log(perf)
} finally {
  await browser?.close()
  server.kill()
}
