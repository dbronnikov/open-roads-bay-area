// Run after npm run build. Set HANDBRAKE_SHOTS to a directory for optional captures.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const channel =
  process.env.CHANNEL ||
  (existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome') ? 'chrome' : 'chromium')
const server = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT: '0' } })
const errors = []
const snapshot = async (page, name) => {
  if (process.env.HANDBRAKE_SHOTS)
    await page.screenshot({ path: join(process.env.HANDBRAKE_SHOTS, name + '.png'), scale: 'css' })
}
const step = (page, n = 0) => page.evaluate((t) => window.gameTest.advance(t), n)
let browser
try {
  const [banner] = await once(server.stdout, 'data')
  const url = banner.toString().trim().split(' ').pop()
  assert.equal(new URL(url).hostname, '127.0.0.1')
  browser = await chromium.launch({ channel, headless: true })
  async function open(width, height, mobile, query = '?test') {
    const page = await browser.newPage({
      viewport: { width, height },
      deviceScaleFactor: mobile ? 2 : 1,
      isMobile: mobile,
      hasTouch: mobile,
    })
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    await page.goto(url + query)
    await page.locator('#loading').waitFor({ state: 'detached', timeout: 60000 })
    await page.evaluate(async () => {
      await document.fonts.ready
    })
    // Check hidden dialogs too, while allowing internal identifiers like driftPad.
    const labels = await page.evaluate(() =>
      Array.from(document.querySelectorAll('button, #guide, footer, [aria-label], [title]'), (e) =>
        [e.textContent, e.title, e.getAttribute('aria-label')].join(' '),
      ).join('\n'),
    )
    assert.doesNotMatch(labels, /\bdrift\b/i)
    return page
  }
  const phone = await open(390, 844, true)
  const cdp = await phone.context().newCDPSession(phone)
  const pad = phone.getByRole('button', { name: 'Handbrake', exact: true })
  assert.equal(await pad.getAttribute('aria-keyshortcuts'), 'Space')
  assert.equal((await pad.textContent()).trim(), 'Handbrake')
  async function touch(type, ...buttons) {
    const touchPoints = await Promise.all(
      buttons.map(async (button, id) => {
        const box = await button.boundingBox()
        assert(box)
        return { x: box.x + box.width / 2, y: box.y + box.height / 2, id: id + 1 }
      }),
    )
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  }
  for (const [width, height] of [
    [390, 844],
    [844, 390],
    [320, 568],
    [568, 320],
  ]) {
    await phone.setViewportSize({ width, height })
    await phone.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [width, height])
    await step(phone)
    await snapshot(phone, 'handbrake-' + width)
    const layout = await pad.evaluate((el) => {
      const rect = el.getBoundingClientRect()
      const label = el.querySelector('span').getBoundingClientRect()
      const icon = el.querySelector('svg').getBoundingClientRect()
      const others = Array.from(document.querySelectorAll('#dash,#hud button')).filter(
        (o) => o !== el && o.getBoundingClientRect().width,
      )
      const overlaps = others
        .filter((o) => {
          const r = o.getBoundingClientRect()
          return r.left < rect.right && r.right > rect.left && r.top < rect.bottom && r.bottom > rect.top
        })
        .map((o) => o.id)
      const inside = rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight
      const fits =
        label.left > icon.right &&
        label.right <= rect.right - 2 &&
        icon.left >= rect.left + 2 &&
        label.top >= rect.top &&
        label.bottom <= rect.bottom
      const visible = el.contains(
        document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2),
      )
      return {
        inside,
        fits,
        visible,
        overlaps,
        width: rect.width,
        height: rect.height,
        padding: rect.right - label.right,
      }
    })
    console.log('Handbrake at', width, height, layout)
    assert(layout.inside && layout.fits && layout.visible && layout.height >= 44 && layout.width >= 44)
    assert.deepEqual(layout.overlaps, [])
    await touch('touchStart', pad)
    assert.equal((await step(phone, 5)).controls.hand, true)
    assert(await pad.evaluate((e) => e.classList.contains('down')))
    await touch('touchEnd')
    assert.equal((await step(phone, 5)).controls.hand, false)
    assert(!(await pad.evaluate((e) => e.classList.contains('down'))))
    await touch('touchStart', phone.locator('#goPad'), phone.locator('#steerRight'), pad)
    assert.deepEqual((await step(phone)).controls, { gas: true, brake: false, steer: 1, hand: true })
    await touch('touchCancel')
    assert.deepEqual((await step(phone)).controls, { gas: false, brake: false, steer: 0, hand: false })
  }
  await phone.close()

  for (const handling of ['arcade', 'sim']) {
    const page = await open(1440, 900, false, '?test&handling=' + handling)
    assert(await page.locator('#pedals').isHidden())
    assert.match(await page.innerText('#guide'), /Space\s*Handbrake/i)
    await snapshot(page, 'handbrake-desktop')
    await page.keyboard.press('m')
    await page.locator('#sheet footer').waitFor({ state: 'visible' })
    assert.match(await page.innerText('#sheet footer'), /Space\s+Handbrake/i)
    await page.keyboard.press('Escape')
    await page.keyboard.down('w')
    const drive = await step(page, 205)
    assert.equal(drive.handling, handling)
    await page.keyboard.down('Space')
    const braking = await step(page, 55)
    assert(braking.controls.hand && !braking.controls.brake && braking.controls.gas)
    assert(braking.speed < drive.speed - 0.5)
    await page.keyboard.up('Space')
    const release = await step(page, 65)
    assert(!release.controls.hand && release.controls.gas)
    assert(release.speed > braking.speed + 0.5)
    assert.equal(release.resets + release.bumps, 0)
    await page.keyboard.up('w')
    console.log(handling, 'speed before, during and after Space', drive.speed, braking.speed, release.speed)
    await page.close()
  }

  // Check actual animation-frame play with the test API disabled.
  const live = await open(1440, 900, false, '')
  assert(await live.evaluate(() => !window.gameTest))
  const mph = async (above) =>
    live.waitForFunction(
      (t) =>
        t > 0
          ? Number(document.querySelector('#speed').textContent) >= t
          : Number(document.querySelector('#speed').textContent) <= -t,
      above,
    )
  await live.keyboard.down('w')
  await mph(10)
  await live.keyboard.down('Space')
  await mph(-4)
  await live.keyboard.up('Space')
  await mph(10)
  await live.keyboard.up('w')
  await live.close()
  assert.deepEqual(errors, [])
  console.log('Handbrake touch, cancellation, keyboard, help and real-time release checks passed.')
} finally {
  await browser?.close()
  server.kill()
}
