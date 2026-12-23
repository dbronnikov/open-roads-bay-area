import { chromium } from 'playwright'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { garageCenter, garageYaw } from '../src/mallGarage.ts'
import { libraryXZ } from '../src/librarySite.ts'
import { drivePlan, start } from './player-garage-plan.mjs'
import { bayLocal } from '../src/playerBay.ts'
const out = process.env.GARAGE_REPORT || '../evidence/impact/'
mkdirSync(out, { recursive: true })
const local = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT: '0' } })
const url = (await once(local.stdout, 'data'))[0].toString().trim().split(' ').pop()
const mall = (u, v) => [
  garageCenter[0] + Math.cos(garageYaw) * u + Math.sin(garageYaw) * v,
  garageCenter[1] - Math.sin(garageYaw) * u + Math.cos(garageYaw) * v,
]
const tests = [
  ['mall', mall(55.5, 9.5), mall(49, 9.5)],
  ['library', libraryXZ(76, -45.23), libraryXZ(69.38, -45.23)],
]
const errors = [],
  results = []
let browser
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({ viewport: { width: 1040, height: 585 } })
  page.on('pageerror', (e) => errors.push(String(e)))
  const snap = (name) => page.screenshot({ path: out + name + '.jpg', quality: 89 })
  const advance = (n) => page.evaluate((n) => gameTest.advance(n), n)
  const inspect = (pose) => page.evaluate((p) => gameTest.inspection(p.x, p.z, p.yaw), pose)
  const load = async (host, id) => {
    await page.goto(host + '?test&car=' + id + '&handling=arcade')
    await page.waitForFunction(() => !!window.gameTest, null, { timeout: 45000 })
    return page.locator('script[type=module][src]').first().getAttribute('src')
  }
  if (process.argv[2]) {
    const old = await load(process.argv[2], 'z3m')
    assert(old.includes('index-Ck0gjcY8.js'), old)
    const initial = await inspect(start)
    await snap('v8-street')
    let previous = '',
      off = false,
      r = initial
    for (const step of drivePlan('z3m', 'arcade').commands) {
      const { keys, n } = step
      for (const k of previous) if (!keys.includes(k)) await page.keyboard.up('Key' + k)
      for (const k of keys) if (!previous.includes(k)) await page.keyboard.down('Key' + k)
      previous = keys
      r = await page.evaluate((n) => gameTest.advance(n, false), n)
      if (!off && r.margin > 1) {
        off = true
        await advance(0)
        await snap('v8-off-road')
      }
      if (r.resets) break
    }
    for (const k of previous) await page.keyboard.up('Key' + k)
    await advance(0)
    await snap('v8-recovery')
    console.log('Live v8 prior behaviour', old, initial.street, off, r.resets, r.meters)
    assert(off && r.resets)
    writeFileSync(
      out + 'v8.json',
      JSON.stringify(
        { entry: old, initial, offroad: off, onRecovery: r, local: bayLocal(r.x, r.z) },
        null,
        2,
      ),
    )
  }
  for (const id of ['z3m', 'r1s']) {
    const build = await load(url, id)
    for (const [name, [x, z], [tx, tz]] of tests) {
      const yaw = Math.atan2(tx - x, z - tz)
      const initial = await inspect({ x, z, yaw })
      await page.keyboard.down('KeyW')
      let min = Infinity,
        impact,
        peak = 0
      for (let i = 0; i < 40; i++) {
        const r = await page.evaluate(() => gameTest.advance(6, false))
        const d = Math.hypot(r.x - tx, r.z - tz)
        min = Math.min(min, d)
        peak = Math.max(peak, r.speed)
        impact = r
        if (r.resets !== initial.resets || r.bumps > initial.bumps) break
      }
      await page.keyboard.up('KeyW')
      await advance(0)
      await snap(name + '-' + id)
      const result = {
        id,
        name,
        build,
        from: [x, z],
        post: [tx, tz],
        peak,
        closest: min,
        bumps: impact.bumps - initial.bumps,
        resets: impact.resets - initial.resets,
        margin: impact.margin,
      }
      console.log(result)
      results.push(result)
    }
  }
  assert.deepEqual(errors, [])
  writeFileSync(out + 'posts.json', JSON.stringify(results, null, 2))
  for (const t of results) assert(t.bumps === 1 && !t.resets && t.closest > (t.id === 'r1s' ? 2.93 : 2.39) && t.closest < 3.6)
} finally {
  await browser?.close()
  local.kill()
}
