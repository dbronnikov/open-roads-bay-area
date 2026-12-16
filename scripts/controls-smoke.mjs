import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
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
  page.on('pageerror', (e) => errors.push(String(e)))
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
  async function show(node, from, metres, label) {
    const c = controls.find((c) => c.node === node && c.from === from)
    assert(c)
    const pose = await page.evaluate((args) => window.gameTest.approach(...args), [node, from, metres])
    assert(pose.margin < 0 && !pose.paused, JSON.stringify(pose))
    views.push({ label, node, from, metres, street: pose.street })
    if (label !== 'signal-calaveras' && label !== 'signal-return')
      await page.screenshot({ path: label + '.png' })
    return c
  }
  await show(5372825614, 469919762, 14, 'stop-ayer')
  await show(1343838915, 8568492075, 12, 'stop-kennedy')
  const c = await show(3707882185, 8356250176, 10, 'signal-calaveras')
  const cycle = []
  for (const state of ['green', 'yellow', 'red']) {
    let { seconds } = await page.evaluate(() => window.gameTest.report())
    let ticks = 0
    while (
      signalState(c, seconds + ticks * dt) !== state ||
      signalState(c, seconds + ticks * dt + 0.7) !== state
    )
      ticks += 30
    const pose = await page.evaluate((n) => window.gameTest.advance(n + 10), ticks)
    assert.equal(signalState(c, pose.seconds), state)
    cycle.push({ state, seconds: pose.seconds })
    await page.screenshot({ path: 'signal-' + state + '.png' })
  }
  await page.keyboard.press('m')
  const freeze = await page.evaluate(() => window.gameTest.advance(1200, false))
  assert.equal(freeze.seconds, cycle.at(-1).seconds)
  await page.keyboard.press('Escape')
  await show(1703242167, 14103264800, 7, 'signal-jacklin')
  await show(3707882185, 8356250176, 10, 'signal-return')
  assert.deepEqual(
    await page.screenshot(),
    readFileSync('signal-red.png'),
    'Signal view changed after reloading its district',
  )
  await page.setViewportSize({ width: 412, height: 852 })
  await show(5372825614, 469919762, 9, 'stop-phone')
  assert.deepEqual(errors, [])
  const report = { views, cycle, errors }
  writeFileSync('data/controls-browser.json', JSON.stringify(report, null, 2) + '\n')
  console.log(report)
} finally {
  await browser?.close()
  server.kill()
}
