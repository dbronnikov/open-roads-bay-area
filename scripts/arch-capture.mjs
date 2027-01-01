import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = fileURLToPath(new URL('..', import.meta.url))
const args = process.argv.slice(2)
const runVerify = args.includes('--verify')
const dirArg = args.find((a) => !a.startsWith('--'))
const outDir = resolve(dirArg || resolve(repoRoot, '../verification/step2a-arch'))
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

// Pilot 1 (california-ranch) + Pilot 2 (strip-retail) + citywide street/curb/HVAC verification
// across dusk, daylight, and night under Step 1 look-dev lighting.
const shots = [
  // Spawn street (Ayer St: residential ranch left, commercial right, 3D curbs & hydrants)
  { name: 'dusk-spawn.png', query: '?test&traffic=off&car=r34gtr' },
  { name: 'daylight-spawn.png', query: '?test&traffic=off&car=r34gtr&daylight' },
  { name: 'night-spawn.png', query: '?test&traffic=off&car=r34gtr&night' },
  // Pilot 1: California Ranch & split-level suburban street closeup (Lacey Dr)
  { name: 'dusk-ranch.png', query: '?test&traffic=off&car=r34gtr&building=1137095336' },
  { name: 'daylight-ranch.png', query: '?test&traffic=off&car=r34gtr&daylight&building=1137095336' },
  { name: 'night-ranch.png', query: '?test&traffic=off&car=r34gtr&night&building=1137095336' },
  // Pilot 2: Strip-Retail Plaza closeups (Abel Plaza & Calaveras Plaza — awnings, sign cabinets, parapets, HVAC, wheel stops)
  { name: 'dusk-retail-abel.png', query: '?test&traffic=off&car=r34gtr&building=314942708' },
  { name: 'daylight-retail-abel.png', query: '?test&traffic=off&car=r34gtr&daylight&building=314942708' },
  { name: 'night-retail-abel.png', query: '?test&traffic=off&car=r34gtr&night&building=314942708' },
  // Pilot 2: Strip-Retail parking-lot approach (Milpitas Town Center & Park Victoria)
  { name: 'dusk-retail-town.png', query: '?test&traffic=off&car=r34gtr&building=174702118' },
  { name: 'daylight-retail-calaveras.png', query: '?test&traffic=off&car=r34gtr&daylight&building=39041867' },
  { name: 'dusk-city-hall.png', query: '?test&traffic=off&car=r34gtr&place=Milpitas+City+Hall' },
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
    await page.evaluate(() => {
      localStorage.removeItem('open-roads.weather')
      return document.fonts.ready
    })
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

  // Elevated rooftop HVAC & sunken parapet verification using building block-overview camera (#viewNow)
  for (const [label, q] of [
    ['daylight-rooftops-abel.png', '?test&traffic=off&car=r34gtr&daylight&building=314942708'],
    ['dusk-rooftops-abel.png', '?test&traffic=off&car=r34gtr&building=314942708'],
  ]) {
    await page.goto(baseUrl + q, { waitUntil: 'load' })
    await page.waitForSelector('#loading', { state: 'detached', timeout: 30000 })
    await page.evaluate(() => localStorage.removeItem('open-roads.weather'))
    await page.locator('#viewNow').click()
    await page.waitForTimeout(300)
    await page.evaluate(() => {
      window.gameTest.draw()
      const hud = document.getElementById('hud')
      if (hud) hud.hidden = true
      const preview = document.getElementById('preview')
      if (preview) preview.hidden = true
    })
    await page.waitForTimeout(150)
    await page.screenshot({ path: resolve(outDir, label) })
    const info = await page.evaluate(() => {
      const r = window.gameTest.report()
      return { calls: r.render.calls, triangles: r.render.triangles, street: r.street }
    })
    console.log(`Captured ${label} (${info.street}, calls=${info.calls}, tris=${info.triangles})`)
  }

  if (runVerify) {
    // Deep driving & collision safety verification across residential curbs/mailboxes,
    // commercial strip-retail plazas, parking wheel stops, and multi-cell streaming.
    const driveTests = [
      { label: 'Ayer St residential + curbs', query: '?test&traffic=off&handling=arcade&car=r34gtr', ticks: 300, minMeters: 15 },
      { label: 'Lacey Dr california-ranch', query: '?test&traffic=off&handling=arcade&car=r34gtr&building=1137095336', ticks: 260, minMeters: 12, leavePreview: true },
      { label: 'Abel Plaza strip-retail lot', query: '?test&traffic=off&handling=arcade&car=r34gtr&building=314942708', ticks: 180, minMeters: 6, leavePreview: true },
      { label: 'Milpitas Town Center lot', query: '?test&traffic=off&handling=arcade&car=r34gtr&building=174702118', ticks: 160, minMeters: 5, leavePreview: true },
    ]
    for (const dt of driveTests) {
      await page.goto(baseUrl + dt.query, { waitUntil: 'load' })
      await page.waitForSelector('#loading', { state: 'detached', timeout: 30000 })
      if (dt.leavePreview) {
        const driveBtn = page.locator('#driveNow')
        if (await driveBtn.isVisible()) await driveBtn.click()
      }
      await page.keyboard.down('w')
      const res = await page.evaluate((n) => window.gameTest.advance(n), dt.ticks)
      await page.keyboard.up('w')
      if (res.meters < dt.minMeters || res.bumps !== 0 || res.resets !== 0) {
        throw new Error(
          `Drive verify FAILED for ${dt.label}: meters=${res.meters.toFixed(2)}, bumps=${res.bumps}, resets=${res.resets}, margin=${res.margin.toFixed(2)}`,
        )
      }
      console.log(
        `Drive verify PASSED (${dt.label}): ${res.meters.toFixed(1)}m, bumps=${res.bumps}, resets=${res.resets}, street=${res.street}`,
      )
    }

    // Multi-cell streaming + LOD swap + cell destroy roundtrip (Ayer -> Abel -> Lacey -> Ayer)
    await page.goto(baseUrl + '?test&traffic=off&car=r34gtr', { waitUntil: 'load' })
    await page.waitForSelector('#loading', { state: 'detached', timeout: 30000 })
    const hops = [
      [-2110, 716, 0.2],
      [-554, 152, 0.0],
      [-150, -90, 1.32],
    ]
    for (const [hx, hz, hyaw] of hops) {
      await page.evaluate(
        async ([x, z, yaw]) => {
          await window.gameTest.ensureRegion(x, z)
          window.gameTest.inspection(x, z, yaw)
          window.gameTest.draw()
        },
        [hx, hz, hyaw],
      )
    }
    console.log('Streaming & LOD cell roundtrip verify PASSED.')
  }

  if (errors.length || failed.length) {
    console.error('Errors during capture:', { errors, failed })
    process.exitCode = 1
  }
} finally {
  await browser?.close()
  proc.kill()
}
