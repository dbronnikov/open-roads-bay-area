import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { stations } from '../src/stations.ts'
let browser
const issues = [],
  visits = []
try {
  const url = 'https://milpitas-after-hours.neighborlyfolio130.chatgpt.site/'
  const channel = existsSync('/Applications/Google Chrome.app') ? 'chrome' : 'chromium'
  browser = await chromium.launch({ channel: process.env.CHANNEL || channel })
  const page = await browser.newPage({ viewport: { width: 1360, height: 820 } })
  page.setDefaultTimeout(12000)
  page.on('pageerror', (e) => issues.push(String(e)))
  page.on('console', (m) => {
    if (m.type() === 'error') {
      issues.push(m.text())
      console.error(m.text())
    }
  })
  page.on('response', (r) => {
    if (r.status() >= 400 || !r.url().startsWith(url)) issues.push(r.url())
  })
  const get = () => page.evaluate(() => window.gameTest.report())
  const advance = (ticks) => page.evaluate((n) => window.gameTest.advance(n), ticks)
  const press = (key) => page.keyboard.press(key)
  const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
  const screenshot = async (id, map = false) => {
    if (!map) await press('h')
    await page.screenshot({ path: '../verification/public/commerce-' + id + '.jpg', quality: 91 })
    if (!map) await press('h')
  }
  const start = async (name) => {
    await page.goto(url + '?test&place=' + encodeURIComponent(name))
    await page.locator('#loading').waitFor({ state: 'detached', timeout: 30000 })
    return get()
  }
  const home = await start('Home Depot')
  assert(dist(home, { x: -1409.5, z: 2233.65 }) < 0.1)
  await screenshot('depot')
  const visit = async (name, id, gas) => {
    await press('m')
    await page.locator('#pause').waitFor({ state: 'visible' })
    if (gas) {
      await page.getByRole('button', { name: 'Fuel', exact: true }).click()
      assert.equal(await page.locator('#matches button').count(), stations.length)
    } else await page.fill('#search', name)
    const chosen = page.locator('#matches').getByRole('button', { name, exact: true })
    await chosen.first().click()
    if (id === 'koi' || id === 'marathon') await screenshot(id + '-map', true)
    if (!(await page.isEnabled('#route'))) issues.push(name + ' no route')
    await page.click('#travel')
    const initial = await get()
    const idle = await advance(480)
    if (id === 'koi' || id === 'north' || id === 'hashi' || id === 'mall')
      assert.equal(await page.locator('#street').innerText(), name)
    if (id) await screenshot(id)
    if (
      dist(initial, idle) > 0.02 ||
      idle.bumps !== initial.bumps ||
      idle.resets !== initial.resets ||
      idle.margin >= 0
    )
      issues.push(name + ' bad start')
    if (visits.length<7) {
      assert(initial.parking && idle.parking && initial.margin<0, name)
    }
    if (gas && (!initial.parking || dist(initial, gas) > 0.1 || initial.street !== name))
      issues.push(name + ' missed pump')
    await page.keyboard.down('w')
    const driving = await advance(gas ? 125 : 80)
    await page.keyboard.up('w')
    if (dist(driving, initial) < 1 || driving.bumps !== idle.bumps || driving.resets !== idle.resets)
      issues.push(name + ' obstructed')
    await press('r')
    const reset = await advance(3)
    if (visits.length<7) {
      assert(driving.parking && driving.margin<0 && reset.parking && reset.speed===0 && dist(reset,driving)<10, name)
    }
    if (gas && dist(reset, initial) > 0.2) issues.push(name + ' failed reset')
    console.log(
      name,
      initial.x.toFixed(1),
      initial.z.toFixed(1),
      initial.street,
      dist(driving, initial).toFixed(2),
      issues.length,
    )
    visits.push({
      name,
      x: initial.x,
      z: initial.z,
      parking: initial.parking,
      travel: dist(driving, initial),
    })
  }
  for (const pair of [
    ['Great Mall', 'great-mall'],
    ['Great Mall Garage', 'garage'],
    ['Great Mall South', 'south'],
    ['The Home Depot', 'depot-lot'],
    ['Ocean Supermarket', 'ocean'],
    ['Marina Grocery', 'marina'],
    ['Safeway', 'safeway'],
    ['Koi Palace', 'koi'],
    ['Tandoori Pizza', 'victoria'],
    ['Sea Wagyu House', 'town'],
    ['Nike Factory Store', 'mall'],
    ['Northwood Plaza', 'north'],
    ['Hashi Market', 'hashi'],
    ['Foothill Square', 'foothill'],
  ])
    await visit(...pair)
  for (const [i, s] of stations.entries())
    await visit(s.name, { 0: 'marathon', 6: 'chevron', 12: 'rotten' }[i], s)
  assert.deepEqual(issues, [])
  writeFileSync('../verification/public/commerce-browser.json', JSON.stringify({ visits, issues }, null, 2) + '\n')
} finally {
  if (browser) await browser.close()

}
