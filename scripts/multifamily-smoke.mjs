// Run in a built app, after npm run build. Pass a dedicated screenshot folder.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const [, , output, reference] = process.argv
assert(output, 'node scripts/multifamily-smoke.mjs <output> [before-folder]')
mkdirSync(output, { recursive: true })
const cases = [
  ['hemlock', 1206321633, true],
  ['hemlock-east', 1206321634],
  ['heights', 1137104008, true],
  ['driftwood', 1137104009],
  ['court', 1137104005],
  ['selwyn', 1201070255, true],
  ['fiesta-side', 1201070254],
  ['west', 39041863],
  ['lacey', 1137095336],
  ['fiesta-market', 39041752],
]
const env = { ...process.env, PORT: '0' }
const server = spawn('npm', ['start', '--silent'], { env, detached: true })
server.stderr.pipe(process.stderr)
const channel = process.env.CHANNEL ?? (existsSync('/Applications/Google Chrome.app') ? 'chrome' : 'chromium')
const issues = [],
  visits = []
const viewport = { width: 1440, height: 900 }
let browser
try {
  const url = (await once(server.stdout, 'data'))[0].toString().trim().split(' ').pop()
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/$/)
  browser = await chromium.launch({ channel })
  const page = await browser.newPage({ viewport })
  page.on('pageerror', (e) => issues.push(String(e)))
  page.on('console', (m) => {
    if (m.type() === 'error') issues.push(m.text())
  })
  page.on('response', (r) => {
    if (r.status() >= 400 || !r.url().startsWith(url)) issues.push(r.url())
  })
  page.on('requestfailed', (r) => issues.push(r.url()))
  const capture = (name) => page.screenshot({ path: join(output, name + '.jpg'), quality: 93 })
  const start = async (q) => {
    await page.goto(url + '?' + q)
    await page.locator('#loading').waitFor({ state: 'detached', timeout: 60000 })
    await page.locator('#preview').waitFor({ state: 'visible' })
  }
  const before = reference && JSON.parse(readFileSync(join(reference, 'browser.json')))
  for (const [name, id, drive] of cases) {
    await start('test&building=' + id)
    const { x, z, yaw, street, margin, render, bumps, resets } = await page.evaluate(() =>
      window.gameTest.report(),
    )
    const pose = { x, z, yaw, street }
    const title = await page.innerText('#viewName')
    const visit = { name, title, id, pose, margin, triangles: render.triangles, calls: render.calls }
    console.log(name, id, street, render.calls, render.triangles)
    if (before) {
      const old = before.visits.find((v) => v.id === id)
      assert.deepEqual(old.pose, pose, name + ' changed pose')
      assert.deepEqual(before.viewport, viewport)
      visit.addedTriangles = render.triangles - old.triangles
      visit.addedCalls = render.calls - old.calls
    }
    assert(margin < 0)
    await page.keyboard.press('h')
    await capture(name)
    if (before) {
      const same = readFileSync(join(output, name + '.jpg')).equals(
        readFileSync(join(reference, name + '.jpg')),
      )
      const control = ['lacey', 'west', 'fiesta-market'].includes(name)
      assert.equal(same, control, name + ' screenshot check')
      visit.sameImage = same
      if (!control) assert.match(title, /townhouses|apartments/i)
    }
    await page.keyboard.press('h')
    if (drive) {
      await page.click('#viewNow')
      await page.keyboard.press('h')
      await capture(name + '-block')
      await page.keyboard.press('h')
      await page.click('#viewNow')
      await page.click('#driveNow')
      await page.keyboard.down('w')
      const next = await page.evaluate(() => window.gameTest.advance(240))
      await page.keyboard.up('w')
      visit.driveMetres = Math.hypot(next.x - x, next.z - z)
      assert(visit.driveMetres > 8 && next.bumps === bumps && next.resets === resets && next.margin < 0)
      if (before) assert.equal(visit.driveMetres, before.visits.find((v) => v.id === id).driveMetres)
      await capture(name + '-drive')
    }
    visits.push(visit)
  }
  // Regular entry, without test hooks, at a phone viewport.
  await page.setViewportSize({ width: 412, height: 869 })
  await start('building=1206321633')
  await capture('phone')
  await page.click('#driveNow')
  await page.locator('#preview').waitFor({ state: 'hidden' })
  assert.deepEqual(issues, [])
  writeFileSync(
    join(output, 'browser.json'),
    JSON.stringify({ channel, version: browser.version(), viewport, visits, issues }, null, 2) + '\n',
  )
} finally {
  if (browser) await browser.close()
  if (server.exitCode == null) process.kill(-server.pid, 'SIGTERM')
}
