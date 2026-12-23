// From the game root after npm run build. Screenshots stay in the specified directory.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { campusSites } from '../src/campusSites.ts'
const output = process.argv[2] || 'campus-check'
mkdirSync(output, { recursive: true })
const server = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT: '0' } })
const issues = [],
  visits = []
let browser
try {
  const [banner] = await Promise.race([
    once(server.stdout, 'data'),
    once(server, 'exit').then(() => {
      throw Error('Server failed')
    }),
  ])
  const url = banner.toString().trim().split(' ').pop()
  browser = await chromium.launch({
    channel: process.env.CHANNEL || (existsSync('/Applications/Google Chrome.app') ? 'chrome' : 'chromium'),
  })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
  page.setDefaultTimeout(30000)
  page.on('pageerror', (e) => issues.push(String(e)))
  page.on('console', (m) => {
    if (m.type() === 'error') issues.push(m.text())
  })
  page.on('response', (r) => {
    if (r.status() >= 400 || !r.url().startsWith(url)) issues.push(r.url())
  })
  const advance = (n) => page.evaluate((n) => window.gameTest.advance(n), n)
  const key = (k) => page.keyboard.press(k)
  const grab = async (id) => {
    await key('h')
    await page.screenshot({ path: output + '/' + id + '.jpg', quality: 94 })
    await key('h')
  }
  const open = async (path) => {
    await page.goto(url + path)
    await page.locator('#loading').waitFor({ state: 'detached', timeout: 90000 })
  }
  await open('?test')
  for (const [i, site] of campusSites.entries()) {
    const slug = ['milpitas', 'weller', 'john', 'victoria'][i] ?? String(site.id)
    await key('m')
    await page.fill('#search', site.name)
    await page.locator('#matches').getByRole('button', { name: site.name, exact: true }).click()
    assert(await page.isEnabled('#route'), site.name + ' unreachable')
    if (i === 0) await page.screenshot({ path: output + '/map.jpg', quality: 93 })
    await page.click('#viewBuilding')
    assert.equal(await page.textContent('#viewName'), site.name)
    await grab(slug)
    assert.equal(await page.textContent('#viewNow'), site.alternate?.label ?? 'See the block')
    await page.click('#viewNow')
    assert.equal(await page.textContent('#viewNow'), 'Street level')
    await grab(slug + (site.alternate ? '-street' : '-block'))
    await page.click('#driveNow')
    const start = await advance(0)
    assert(
      !start.paused &&
        start.margin < -1 &&
        !start.parking &&
        Math.hypot(start.x - site.x, start.z - site.z) < 4,
    )
    await grab(slug + '-drive')
    await page.keyboard.down('w')
    const end = await advance(i < 2 ? 375 : 170)
    await page.keyboard.up('w')
    const metres = Math.hypot(end.x - start.x, end.z - start.z)
    assert(
      metres > 3 && end.bumps === start.bumps && end.resets === start.resets && end.margin < 0,
      site.name + ' blocked',
    )
    await key('m')
    await page.fill('#search', site.name)
    await page.locator('#matches').getByRole('button', { name: site.name, exact: true }).click()
    await page.click('#travel')
    const direct = await advance(0)
    assert(
      !direct.paused &&
        Math.hypot(direct.x - start.x, direct.z - start.z) < 0.1 &&
        Math.abs(direct.yaw - start.yaw) < 0.01,
      site.name + ' mismatched starts',
    )
    visits.push({
      slug,
      name: site.name,
      id: site.id,
      eye: site.eye,
      aim: site.aim,
      fov: site.fov,
      street: start.street,
      x: start.x,
      z: start.z,
      yaw: start.yaw,
      metres,
      bumps: end.bumps,
      resets: end.resets,
      render: start.render,
    })
    console.log(slug, start.street, metres.toFixed(2), 'm', issues)
  }
  if (!process.env.FAST) {
    await open('?test&place=' + encodeURIComponent(campusSites[0].name))
    assert.equal((await advance(0)).street, 'Escuela Parkway')
    await page.setViewportSize({ width: 390, height: 844 })
    await open('?test&building=' + campusSites[3].id)
    assert.equal(await page.textContent('#viewName'), campusSites[3].name)
    await page.screenshot({ path: output + '/portrait.jpg', quality: 93 })
    await page.click('#driveNow')
    await page.setViewportSize({ width: 1440, height: 900 })
    // Last visit is the normal, real-time root without the gameTest hook.
    await open('')
    await key('m')
    await page.fill('#search', 'Weller')
    await page.locator('#matches').getByRole('button', { name: campusSites[1].name, exact: true }).click()
    await page.click('#travel')
    await page.locator('#pause').waitFor({ state: 'hidden' })
    assert.equal(await page.textContent('#street'), 'Boulder St')
    await page.keyboard.down('w')
    await page.waitForTimeout(750)
    await page.keyboard.up('w')
    await page.screenshot({ path: output + '/realtime.jpg', quality: 93 })
  }
  assert.deepEqual(issues, [])
  writeFileSync(
    output + '/browser.json',
    JSON.stringify(
      { chrome: browser.version(), viewport: [1440, 900], visits, issues, full: !process.env.FAST },
      null,
      2,
    ) + '\n',
  )
} finally {
  await browser?.close()
  server.kill()
}
