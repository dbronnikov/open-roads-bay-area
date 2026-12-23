// From the built game: node scripts/touch-input.mjs [url] [outdir]
// Without a URL the built-in server is used. Only Chrome's native touch path
// supplies game input. The test clock is advanced for short braking runs.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const [first, second] = process.argv.slice(2)
const remote = /^https?:\/\//i.test(first) ? first : null
const out = second || (!remote && first) || 'data/touch-input'
mkdirSync(out, { recursive: true })
const channel =
  process.env.CHANNEL ||
  (existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome') ? 'chrome' : 'chromium')
const result = { channel, cases: [], errors: [], passed: false }
const pads = ['steerLeft', 'steerRight', 'goPad', 'brakePad', 'driftPad']
let browser, server, page
try {
  let base = remote
  if (!base) {
    server = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT: '0' } })
    const [banner] = await Promise.race([
      once(server.stdout, 'data'),
      once(server, 'exit').then(() => {
        throw Error('Loopback server failed to start')
      }),
    ])
    base = banner.toString().trim().split(' ').pop()
    assert.equal(new URL(base).hostname, '127.0.0.1')
  }
  const url = new URL(base)
  if (!url.pathname.endsWith('/')) url.pathname += '/'
  url.hash = ''
  url.search = '?test'
  result.url = url.href
  browser = await chromium.launch({ channel, headless: true })
  result.browser = browser.version()

  for (const [width, height] of [
    [844, 390],
    [640, 360],
  ]) {
    page = await browser.newPage({
      viewport: { width, height },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
    })
    page.on('pageerror', (e) => result.errors.push(String(e)))
    page.on('console', (m) => {
      if (m.type() === 'error') result.errors.push(m.text())
    })
    await page.goto(url.href, { timeout: 60000 })
    await page.locator('#loading').waitFor({ state: 'detached', timeout: 60000 })
    await page.waitForFunction(
      () => window.gameTest?.report && document.documentElement.classList.contains('touch-ui'),
    )
    await page.evaluate(async () => {
      await document.fonts.ready
    })
    const cdp = await page.context().newCDPSession(page)
    const dispatch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
    const advance = (n) => page.evaluate((n) => window.gameTest.advance(n), n)
    const tap = (selector) => page.locator(selector).tap({ timeout: 8000 })

    for (const size of ['default', 'large']) {
      const test = { width, height, size, checks: [], release: 'touchEnd', passed: false }
      result.cases.push(test)
      const tag = width + 'x' + height + '-' + size
      await tap('#touchTools #sizePad')
      await page.locator('#touchSize').waitFor({ state: 'visible' })
      const chosen = size === 'large' ? '#sizeLarge' : '#sizeDefault'
      await tap(chosen)
      for (const id of ['#sizeLarge', '#sizeDefault']) {
        assert.equal(await page.locator(id).getAttribute('aria-pressed'), String(id === chosen), tag + ' ' + id)
      }
      await tap('#sizeDone')
      await page.locator('#touchSize').waitFor({ state: 'hidden' })
      await page.waitForFunction((s) => document.documentElement.dataset.touchSize === s, size, {
        timeout: 3000,
      })
      // Let the dialog close event resume play before reading the pad
      // bounds.
      await page.waitForFunction(() => !window.gameTest.report().paused, null, { timeout: 3000 })
      const bounds = await page.evaluate(
        (ids) =>
          Object.fromEntries(
            ids.map((id) => {
              const { x, y, width, height } = document.getElementById(id).getBoundingClientRect()
              return [id, { x, y, width, height }]
            }),
          ),
        pads,
      )
      test.bounds = bounds
      function contact(id, button, edge) {
        const { x, y, width: w, height: h } = bounds[button]
        return {
          id,
          x: Math.round(x + (edge === 'left' ? 3 : edge === 'right' ? w - 3 : w / 2)),
          y: Math.round(y + (edge === 'top' ? 3 : edge === 'bottom' ? h - 3 : h / 2)),
          radiusX: 3,
          radiusY: 3,
          force: 0.8,
        }
      }
      async function check(label, ...held) {
        const has = (key) => held.includes(key)
        const expected = {
          steer: Number(has('steerRight')) - Number(has('steerLeft')),
          gas: has('goPad') && !has('brakePad'),
          brake: has('brakePad'),
          hand: has('driftPad'),
        }
        // Captured pointer moves may be coalesced to the next frame.
        const sample = await page.evaluate(
          async ({ pads, held, expected }) => {
            const limit = performance.now() + 2000
            while (true) {
              const controls = window.gameTest.report().controls
              const down = pads.filter((id) => document.getElementById(id).classList.contains('down'))
              if (
                (Object.keys(expected).every((k) => controls[k] === expected[k]) &&
                  down.length === held.length &&
                  down.every((id) => held.includes(id))) ||
                performance.now() >= limit
              )
                return { controls, down }
              await new Promise(requestAnimationFrame)
            }
          },
          { pads, held, expected },
        )
        test.checks.push({ label, ...sample })
        assert.deepEqual(sample.controls, expected, tag + ' ' + label + ' inputs')
        assert.deepEqual(sample.down, pads.filter(has), tag + ' ' + label + ' pressed state')
      }
      // On current Chrome a nonempty touchEnd lists just the contact(s)
      // lifting. Some older CDP versions accept only an empty touchEnd.
      // In that case slide that contact clear and record the limitation.
      async function lift(point, ...staying) {
        if (test.release === 'touchEnd') {
          try {
            await dispatch('touchEnd', point)
            return
          } catch (error) {
            if (
              !/must (?:not )?have (?:no |any )?touch points|touch points must be empty|must not (?:contain|include).*touch/i.test(
                error.message,
              )
            )
              throw error
            test.release = 'slide-off fallback'
            console.warn(tag, 'Chrome cannot end a single contact. Checking selective slide-off instead.')
          }
        }
        await dispatch('touchMove', ...staying, { ...point, x: width / 2, y: height / 2 })
      }

      await check('idle')
      const left = contact(1, 'steerLeft', 'left'),
        gas = contact(2, 'goPad', 'right'),
        hand = contact(3, 'driftPad', 'top')
      await dispatch('touchStart', left, gas, hand)
      await check('edge contacts', 'steerLeft', 'goPad', 'driftPad')
      test.screenshot = 'touch-' + tag + '.png'
      await page.screenshot({ path: join(out, test.screenshot), scale: 'css' })
      await lift(hand, left, gas)
      await check('hand lifted', 'steerLeft', 'goPad')
      await lift(left, gas)
      await check('steer lifted', 'goPad')
      const moving = await advance(110)
      assert(moving.speed > 3 && moving.controls.gas, tag + ' throttle')
      await dispatch('touchEnd')
      await check('gas lifted')

      const right = contact(1, 'steerRight', 'right'),
        brake = contact(2, 'brakePad', 'left'),
        hold = contact(3, 'driftPad', 'bottom')
      await dispatch('touchStart', right, brake, hold)
      await check('opposite edges', 'steerRight', 'brakePad', 'driftPad')
      const stopped = await advance(16)
      assert(stopped.speed < moving.speed && stopped.controls.brake && stopped.controls.hand, tag + ' braking')
      test.speed = { before: moving.speed, after: stopped.speed }
      await lift(brake, right, hold)
      await check('brake lifted', 'steerRight', 'driftPad')
      await dispatch('touchCancel')
      await check('remaining contacts cancelled')

      const l = contact(1, 'steerLeft'),
        r = contact(1, 'steerRight'),
        g = contact(2, 'goPad'),
        b = contact(2, 'brakePad'),
        h = contact(3, 'driftPad')
      await dispatch('touchStart', l, g, h)
      await check('centres', 'steerLeft', 'goPad', 'driftPad')
      await dispatch('touchMove', r, b, h)
      await check('slide both thumbs', 'steerRight', 'brakePad', 'driftPad')
      await dispatch('touchMove', r, { ...b, x: width / 2, y: height / 2 }, h)
      await check('slide off pedals', 'steerRight', 'driftPad')
      await dispatch('touchMove', l, g, h)
      await check('slide back', 'steerLeft', 'goPad', 'driftPad')
      await dispatch('touchCancel')
      await check('cancel all three')
      await dispatch('touchStart', g)
      await check('new contact after cancel', 'goPad')
      await dispatch('touchEnd')
      await check('released')
      assert.equal(stopped.bumps + stopped.resets, 0)
      test.passed = true
      console.log(tag, test.checks.length, 'touch and pressed-state checks passed.', test.release)
    }
    await page.close()
  }
  assert.deepEqual(result.errors, [])
  result.passed = true
  console.log('PASS', result.cases.length, 'touch presets and viewports.', out)
} catch (error) {
  result.errors.push(String(error))
  if (page && !page.isClosed())
    await page.screenshot({ path: join(out, 'touch-failure.png'), timeout: 5000 }).catch(() => {})
  throw error
} finally {
  await browser?.close()
  server?.kill()
  writeFileSync(join(out, 'touch-input.json'), JSON.stringify(result, null, 2) + '\n')
}
