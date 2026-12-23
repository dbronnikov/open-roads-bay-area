import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { strict as assert } from 'node:assert'
import { writeFileSync, mkdirSync } from 'node:fs'
import { drivePlan, geometry, start } from './player-garage-plan.mjs'
import { bayHeading, bayPoint, bayLocal, bayImpact, bayFloor } from '../src/playerBay.ts'
const out = process.env.GARAGE_REPORT || '../evidence/player/'
mkdirSync(out, { recursive: true })
const local = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT: '0' } })
const [line] = await once(local.stdout, 'data')
const url = line.toString().trim().split(' ').pop()
const errors = []
const specs = [
  ['z3m', 'arcade', 'chase', 'desktop'],
  ['r1s', 'sim', 'cockpit', 'desktop'],
  ['r1s', 'arcade', 'wide', 'portrait'],
  ['z3m', 'sim', 'cockpit', 'landscape'],
  ['z3m99', 'sim', 'chase', 'desktop'],
  ['z3m99', 'arcade', 'cockpit', 'desktop'],
  ['z3m', 'arcade', 'cockpit', 'desktop'],
  ['r1s', 'arcade', 'chase', 'desktop'],
  ['z3m', 'sim', 'chase', 'desktop'],
  ['r1s', 'sim', 'chase', 'landscape'],
  ['r1s', 'arcade', 'cockpit', 'portrait'],
  ['z3m99', 'arcade', 'chase', 'desktop'],
]
const report = { geometry: geometry(), runs: [], errors }
let browser
try {
  browser = await chromium.launch({ headless: true, channel: process.env.CHANNEL || 'chrome' })
  for (const [idx, [id, mode, view, layout]] of specs.entries()) {
    if (process.argv[2] && !process.argv[2].split(',').includes('' + idx)) continue
    const serial = [id, mode, view, layout].join('-'),
      phone = layout !== 'desktop'
    const { minClearance, commands } = drivePlan(id, mode)
    const viewport = phone
      ? layout === 'portrait'
        ? { width: 390, height: 844 }
        : { width: 844, height: 390 }
      : { width: 1200, height: 675 }
    const p = await browser.newPage({
      viewport,
      hasTouch: phone,
      isMobile: phone,
      deviceScaleFactor: phone ? 2 : 1,
    })
    const cdp = await p.context().newCDPSession(p)
    p.on('pageerror', (e) => errors.push(String(e)))
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    p.on('requestfailed', (r) => errors.push(r.url()))
    p.on('response', (r) => {
      if (r.status() >= 400 || !r.url().startsWith(url)) errors.push(r.url())
    })
    const shot = async (name) =>
      p.screenshot({ path: out + serial + '-' + name + '.jpg', quality: 89, scale: 'css' })
    const get = () => p.evaluate(() => gameTest.report())
    const click = async (selector) => (phone ? p.tap(selector) : p.click(selector))
    const travel = idx === 0 || phone
    await p.goto(
      url +
        '?test&car=' +
        id +
        '&handling=' +
        mode +
        '&view=' +
        view +
        (travel ? '' : '&place=Player%20Garage'),
    )
    await p.waitForFunction(() => window.gameTest)
    if (travel) {
      await click('#nav')
      await click('#search')
      await p.fill('#search', 'player garage')
      const choice = p.locator('#matches').getByRole('button', { name: 'Player Garage', exact: true })
      if (phone) await choice.tap()
      else await choice.click()
      assert(!(await p.locator('#route').isDisabled()))
      await shot('map')
      await click('#travel')
    }
    const initial = await get()
    console.log(serial, 'start', initial.street, initial.playerBay.local, initial.view)
    assert.equal(initial.view, view)
    assert.equal(initial.vehicle, id)
    assert.equal(initial.handling, mode)
    assert.equal(initial.street, 'Grand Teton Drive')
    assert(!initial.parking && !initial.paused && initial.speed === 0 && initial.resets === 0)
    assert(Math.hypot(initial.x - start.x, initial.z - start.z) < 0.001)
    await shot('street')
    const trace = []
    let previous = ''
    const points = {}
    if (phone)
      for (const [k, key] of Object.entries({ W: 'goPad', S: 'brakePad', D: 'steerRight', A: 'steerLeft' })) {
        const b = await p.locator('#' + key).boundingBox()
        points[k] = { x: b.x + b.width / 2, y: b.y + b.height / 2, id: k.charCodeAt(0) }
      }
    const input = async (keys) => {
      if (previous === keys) return
      if (phone) {
        if (previous) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        if (keys)
          await cdp.send('Input.dispatchTouchEvent', {
            type: 'touchStart',
            touchPoints: [...keys].map((k) => points[k]),
          })
      } else {
        for (const k of previous) if (!keys.includes(k)) await p.keyboard.up('Key' + k)
        for (const k of keys) if (!previous.includes(k)) await p.keyboard.down('Key' + k)
      }
      previous = keys
    }
    let lastDraw = 0,
      minMargin = 0,
      maxError = 0
    for (const cmd of commands) {
      await input(cmd.keys)
      const draw = !!cmd.stage || cmd.ticks - lastDraw >= 72
      const r = await p.evaluate(({ n, draw }) => window.gameTest.advance(n, draw), { n: cmd.n, draw })
      const err = Math.hypot(r.x - cmd.x, r.z - cmd.z)
      maxError = Math.max(maxError, err)
      minMargin = Math.max(minMargin, r.margin)
      const [u, v] = r.playerBay.local
      if (draw) {
        lastDraw = cmd.ticks
        const [x, y, z] = r.playerBay.eye
        const [a, b] = bayLocal(x, z)
        assert(
          !bayImpact({ x, z, yaw: 0 }, { length: 0.12, width: 0.12, height: y - bayFloor + 0.11 }),
          'camera clips ' + [a, b, y],
        )
        if (!['hood', 'cockpit'].includes(view))
          for (let j = 1; j < 20; j++) {
            const f = j / 20
            assert(
              !bayImpact(
                { x: x + (r.x - x) * f, z: z + (r.z - z) * f, yaw: 0 },
                { length: 0.04, width: 0.04, height: y - bayFloor + (r.y + 1 - y) * f },
              ),
              'chase to vehicle ray clipped',
            )
          }
      }
      if (cmd.stage) await shot(cmd.stage)
      trace.push({
        tick: cmd.ticks,
        keys: cmd.keys,
        stage: cmd.stage,
        u,
        v,
        meters: r.meters,
        speed: r.speed,
        inside: r.playerBay.inside,
        margin: r.margin,
        bumps: r.bumps,
        resets: r.resets,
        railSteps: r.railSteps,
        eye: draw ? r.playerBay.eye : null,
      })
      if (err > 0.0001 || r.bumps || r.resets || r.railSteps || r.margin > 0) {
        await p.evaluate(() => gameTest.draw())
        await shot('failure')
        console.log('Unexpected', cmd, r)
        throw Error('trajectory or impact')
      }
      if (cmd.stage === 'parked') {
        assert(r.playerBay.inside && r.speed === 0 && r.parking)
        assert.equal(await p.innerText('#street'), 'Parked · Bay 01')
      }
      if (cmd.stage === 'returned')
        assert(!r.parking && r.speed === 0 && r.street === 'Grand Teton Drive' && r.meters > 68)
    }
    const parked = trace.find((t) => t.stage === 'parked')
    const summary = {
      serial,
      pass: true,
      street: 'Grand Teton Drive',
      mapStart: travel,
      phone,
      viewport,
      inside: parked.inside,
      parkedAt: [parked.u, parked.v],
      stoppedSeconds: 4,
      minClearance,
      maxError,
      returned: trace.at(-1),
    }
    console.log(
      'PASS',
      serial,
      Math.round(summary.returned.meters * 10) / 10,
      'm',
      parked.u.toFixed(2),
      parked.v.toFixed(2),
    )
    writeFileSync(out + serial + '.json', JSON.stringify({ summary, trace }, null, 2))
    report.runs.push(summary)
    if (idx === 0) {
      const blocks = []
      for (const [name, u, v, yaw] of [
        ['closed', 5.4, -9, Math.PI / 2],
        ['frame', 2.8, -9, Math.PI / 2],
        ['back', 0, -2, Math.PI / 2],
        ['side', 0, 5, Math.PI],
      ]) {
        const [x, z] = bayPoint(u, v)
        const init = await p.evaluate(({ x, z, yaw }) => gameTest.inspection(x, z, yaw), {
          x,
          z,
          yaw: bayHeading + yaw,
        })
        await input('W')
        const after = await p.evaluate(() => gameTest.advance(265))
        await input('')
        await shot('blocked-' + name)
        const [a, b] = after.playerBay.local
        assert(
          after.bumps > init.bumps &&
            after.resets === init.resets &&
            (name === 'side' ? a > -2.05 : name === 'back' ? b < 7.83 : b < -1.95),
          'collision ' + [name, a, b, after.bumps],
        )
        blocks.push({
          name,
          pass: true,
          u: a,
          v: b,
          bumps: after.bumps - init.bumps,
          resets: after.resets - init.resets,
        })
      }
      report.blocked = blocks
    }
    await p.close()
    assert.deepEqual(errors, [])
    writeFileSync(out + 'summary.json', JSON.stringify(report, null, 2))
  }
} finally {
  await browser?.close()
  local.kill()
  if (errors.length) console.log(errors)
}
