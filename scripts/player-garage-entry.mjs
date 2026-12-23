// Plain game root, no test API. Use controlled browser time to repeat
// keyboard holds across machines with different rendering speeds.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, writeFileSync } from 'node:fs'
import { drivePlan } from './player-garage-plan.mjs'
const out = process.env.GARAGE_REPORT || '../evidence/entry/'
mkdirSync(out, { recursive: true })
const server = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT: '0' } })
const url = (await once(server.stdout, 'data'))[0].toString().trim().split(' ').pop()
const errors = [],
  entries = []
let browser
try {
  const run = drivePlan('z3m', 'arcade')
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const p = await browser.newPage({ viewport: { width: 1100, height: 625 } })
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('requestfailed', (r) => errors.push(r.url()))
  p.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url())
  })
  const shot = async (stage) => p.screenshot({ path: out + stage + '.jpg', quality: 91 })
  const press = (k) => p.keyboard.press(k)
  await p.clock.install()
  await p.goto(url)
  await p.waitForSelector('#loading', { state: 'detached', timeout: 45000 })
  assert(!(await p.evaluate(() => !!window.gameTest)))
  assert.equal(await p.textContent('#street'), 'Ayer St')
  await press('g')
  await p.click('[data-vehicle="z3m"]')
  await p.click('#garageDrive')
  await press('m')
  await p.fill('#search', 'Player Garage')
  await p.getByRole('button', { name: 'Player Garage', exact: true }).click()
  await p.click('#route')
  await p.waitForSelector('#cue', { state: 'visible' })
  await shot('directions')
  await press('m')
  await p.fill('#search', 'garage')
  await p.getByRole('button', { name: 'Player Garage', exact: true }).click()
  await shot('selection')
  await p.clock.pauseAt(new Date(await p.evaluate(() => Date.now() + 2000)))
  await p.click('#travel', { force: true })
  assert.equal(await p.textContent('#street'), 'Grand Teton Dr')
  await shot('street')
  let held = '',
    ms = 0
  for (const { keys, ticks, stage } of run.commands) {
    for (const k of held) if (!keys.includes(k)) await p.keyboard.up('Key' + k)
    for (const k of keys) if (!held.includes(k)) await p.keyboard.down('Key' + k)
    held = keys
    const until = Math.round((ticks * 1000) / 120)
    while (ms < until) {
      const step = Math.min(100, until - ms)
      await p.clock.fastForward(step)
      ms += step
    }
    if (stage) {
      const status = await p.evaluate(() =>
        ['street', 'speed', 'toast'].map((id) => document.getElementById(id).textContent),
      )
      console.log(stage, ms, ...status)
      entries.push({ stage, ms, status })
      await shot(stage)
      if (stage === 'parked') assert.deepEqual(status.slice(0, 2), ['Parked · Bay 01', '0'])
      if (stage === 'returned') assert.deepEqual(status.slice(0, 2), ['Grand Teton Dr', '0'])
    }
  }
  assert.deepEqual(errors, [])
  writeFileSync(
    out + 'root.json',
    JSON.stringify(
      {
        path: '/',
        entry: 'Ayer St > G > Z3 M > M > Player Garage > Set route > M > Player Garage > Start here',
        entries,
        errors,
      },
      null,
      2,
    ),
  )
} finally {
  await browser?.close()
  server.kill()
}
