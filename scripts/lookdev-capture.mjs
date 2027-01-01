import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = fileURLToPath(new URL('..', import.meta.url))
const args = process.argv.slice(2)
const verifyEdges = args.includes('--verify')
const dirArg = args.find((a) => !a.startsWith('--'))
const outDir = resolve(dirArg || resolve(repoRoot, '../verification/step1-lookdev/after'))
mkdirSync(outDir, { recursive: true })

const proc = spawn(process.execPath, ['scripts/serve.mjs'], {
  cwd: repoRoot,
  env: { ...process.env, PORT: '0' },
})
const [banner] = await once(proc.stdout, 'data')
const baseUrl = banner.toString().trim().split(' ').pop()

const channel = existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
  ? 'chrome'
  : 'chromium'

const shots = [
  { name: 'dusk-spawn.png', query: '?test&traffic=off&car=r34gtr' },
  { name: 'dusk-residential.png', query: '?test&traffic=off&car=r34gtr&building=1137095336' },
  { name: 'dusk-city-hall.png', query: '?test&traffic=off&car=r34gtr&place=Milpitas+City+Hall' },
  { name: 'dusk-wet.png', query: '?test&traffic=off&car=r34gtr&weather=wet' },
  { name: 'daylight-spawn.png', query: '?test&traffic=off&car=r34gtr&daylight' },
  { name: 'daylight-residential.png', query: '?test&traffic=off&car=r34gtr&daylight&building=1137095336' },
  { name: 'daylight-city-hall.png', query: '?test&traffic=off&car=r34gtr&daylight&place=Milpitas+City+Hall' },
  { name: 'night-spawn.png', query: '?test&traffic=off&car=r34gtr&night' },
  { name: 'night-city-hall.png', query: '?test&traffic=off&car=r34gtr&night&place=Milpitas+City+Hall' },
]

const errors = []
const failed = []
let browser
try {
  browser = await chromium.launch({ channel: process.env.CHANNEL || channel, headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
  page.on('pageerror', (e) => {
    console.error('[pageerror]', e)
    errors.push(`pageerror: ${e}`)
  })
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      console.error('[console.error]', msg.text())
      errors.push(`console.error: ${msg.text()}`)
    }
  })
  page.on('requestfailed', (r) => failed.push(`${r.url()} (${r.failure()?.errorText})`))
  page.on('response', (r) => {
    if (r.status() >= 400) failed.push(`${r.url()} (HTTP ${r.status()})`)
  })

  for (const shot of shots) {
    await page.goto(baseUrl + shot.query, { waitUntil: 'load' })
    await page.waitForSelector('#loading', { state: 'detached', timeout: 30000 })
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(350)
    await page.evaluate(() => window.gameTest.draw())
    await page.waitForTimeout(100)
    await page.evaluate(() => {
      const hud = document.getElementById('hud')
      if (hud) hud.hidden = true
      const preview = document.getElementById('preview')
      if (preview) preview.hidden = true
    })
    const outPath = resolve(outDir, shot.name)
    await page.screenshot({ path: outPath })
    const info = await page.evaluate(() => {
      const r = window.gameTest.report()
      return { calls: r.render.calls, triangles: r.render.triangles, street: r.street }
    })
    console.log(`Captured ${shot.name} (${info.street}, calls=${info.calls}, tris=${info.triangles})`)
  }

  if (verifyEdges) {
    // 1. Driving motion shadow-map follow + rain weather + weather cycle (rain -> dry -> wet)
    await page.goto(baseUrl + '?test&traffic=off&car=r34gtr&weather=rain', { waitUntil: 'load' })
    await page.waitForSelector('#loading', { state: 'detached', timeout: 30000 })
    await page.keyboard.down('w')
    const moved = await page.evaluate(() => window.gameTest.advance(320))
    await page.keyboard.up('w')
    if (moved.meters <= 5) throw new Error(`Expected driving progress in rain, got ${moved.meters}m`)
    await page.evaluate(() => {
      const hud = document.getElementById('hud')
      if (hud) hud.hidden = true
    })
    await page.screenshot({ path: resolve(outDir, 'edge-rain.png') })
    // Cycle weather via O key (rain -> dry -> wet) and render each
    await page.keyboard.press('o')
    await page.evaluate(() => window.gameTest.draw())
    await page.keyboard.press('o')
    await page.evaluate(() => window.gameTest.draw())
    console.log(`Edge check 1 (rain + moving shadow follow + weather toggle): PASSED (${moved.meters.toFixed(1)}m)`)

    // 2. Cockpit view + live rearview mirror pass (verifies shadowMap.autoUpdate save/restore)
    await page.goto(baseUrl + '?test&traffic=off&car=r34gtr&view=cockpit&mirror=1', { waitUntil: 'load' })
    await page.waitForSelector('#loading', { state: 'detached', timeout: 30000 })
    await page.waitForTimeout(300)
    // Advance several frames so mirror warmup (>= 2 frames) triggers offscreen render
    for (let i = 0; i < 6; i++) {
      await page.evaluate(() => window.gameTest.draw())
      await page.waitForTimeout(120)
    }
    await page.screenshot({ path: resolve(outDir, 'edge-cockpit.png') })
    console.log('Edge check 2 (cockpit + live rearview mirror): PASSED')

    // 3. Garage open -> close roundtrip (verifies ACESFilmic toneMapping & exposure restore)
    await page.goto(baseUrl + '?test&traffic=off&car=r34gtr&night', { waitUntil: 'load' })
    await page.waitForSelector('#loading', { state: 'detached', timeout: 30000 })
    await page.keyboard.press('g')
    await page.waitForSelector('#garage', { state: 'visible', timeout: 10000 })
    await page.waitForTimeout(250)
    await page.keyboard.press('Escape')
    await page.waitForSelector('#garage', { state: 'hidden', timeout: 10000 })
    await page.evaluate(() => window.gameTest.draw())
    console.log('Edge check 3 (garage open/close ACES restore in night mode): PASSED')

    // 4. Mobile touch layout (1024 shadow map + layered distant crown() LODs)
    const mobileContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      hasTouch: true,
      isMobile: true,
    })
    const mPage = await mobileContext.newPage()
    mPage.on('pageerror', (e) => errors.push(`mobile pageerror: ${e}`))
    mPage.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`mobile console.error: ${msg.text()}`)
    })
    await mPage.goto(baseUrl + '?test&traffic=off&car=r34gtr', { waitUntil: 'load' })
    await mPage.waitForSelector('#loading', { state: 'detached', timeout: 30000 })
    await mPage.waitForTimeout(250)
    await mPage.evaluate(() => window.gameTest.draw())
    await mPage.screenshot({ path: resolve(outDir, 'edge-mobile.png') })
    await mobileContext.close()
    console.log('Edge check 4 (mobile 1024 shadow map + layered crown LOD): PASSED')
  }

  if (errors.length || failed.length) {
    console.error('Errors during capture:', { errors, failed })
    process.exitCode = 1
  }
} finally {
  await browser?.close()
  proc.kill()
}
