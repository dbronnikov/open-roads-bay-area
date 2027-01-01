import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = fileURLToPath(new URL('..', import.meta.url))
const args = process.argv.slice(2)
const runVerify = args.includes('--verify')
const step2aOnly = args.includes('--step2a')
const onlyArg = args.find((a) => a.startsWith('--only='))?.slice(7)
const dirArg = args.find((a) => !a.startsWith('--'))
const outDir = resolve(dirArg || resolve(repoRoot, step2aOnly ? '../verification/step2a-arch' : '../verification/step2b-arch'))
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

// Step 2a regression shots (preserved in full when --step2a is passed, core subset in Step 2b)
const step2aShots = [
  { name: 'dusk-spawn.png', query: '?test&traffic=off&car=r34gtr' },
  { name: 'daylight-spawn.png', query: '?test&traffic=off&car=r34gtr&daylight' },
  { name: 'night-spawn.png', query: '?test&traffic=off&car=r34gtr&night' },
  { name: 'dusk-ranch.png', query: '?test&traffic=off&car=r34gtr&building=1137095336' },
  { name: 'daylight-ranch.png', query: '?test&traffic=off&car=r34gtr&daylight&building=1137095336' },
  { name: 'night-ranch.png', query: '?test&traffic=off&car=r34gtr&night&building=1137095336' },
  { name: 'dusk-retail-abel.png', query: '?test&traffic=off&car=r34gtr&building=314942708' },
  { name: 'daylight-retail-abel.png', query: '?test&traffic=off&car=r34gtr&daylight&building=314942708' },
  { name: 'night-retail-abel.png', query: '?test&traffic=off&car=r34gtr&night&building=314942708' },
  { name: 'dusk-retail-town.png', query: '?test&traffic=off&car=r34gtr&building=174702118' },
  { name: 'daylight-retail-calaveras.png', query: '?test&traffic=off&car=r34gtr&daylight&building=39041867' },
  { name: 'dusk-city-hall.png', query: '?test&traffic=off&car=r34gtr&place=Milpitas+City+Hall' },
]

// Step 2b comprehensive architectural + street/parking micro-clutter verification suite
const step2bUrlShots = [
  // Step 2a regression views
  { name: 'daylight-spawn.png', query: '?test&traffic=off&car=r34gtr&daylight' },
  { name: 'daylight-ranch.png', query: '?test&traffic=off&car=r34gtr&daylight&building=1137095336' },
  { name: 'daylight-retail-abel.png', query: '?test&traffic=off&car=r34gtr&daylight&building=314942708' },
]

// Precision detail camera views grouped by lighting preset so each preset only loads once!
const step2bDetailShots = [
  // --- DAYLIGHT ---
  {
    name: 'daylight-industrial-front.png',
    mode: 'daylight',
    cam: [-607.5, 1188.5, 2.8],
    look: [-589.5, 1199.5, 3.4],
    label: 'Tilt-up office-flex front (S Hillview Dr #39041662)',
  },
  {
    name: 'daylight-industrial-docks.png',
    mode: 'daylight',
    cam: [24.0, 1597.0, 2.8],
    look: [11.7, 1584.6, 3.2],
    label: 'Tilt-up rear loading-dock elevation (#39041553)',
  },
  {
    name: 'daylight-apartments-balconies.png',
    mode: 'daylight',
    cam: [-493.2, 2311.4, 4.2],
    look: [-507.0, 2294.9, 6.2],
    label: 'Garden apartments 4-story balconies (Amalfi Loop #1041577151)',
  },
  {
    name: 'daylight-apartments-entry.png',
    mode: 'daylight',
    cam: [199.6, 936.6, 2.8],
    look: [183.3, 948.5, 3.8],
    label: 'Garden apartments entry portal & balconies (Park Victoria #461482867)',
  },
  {
    name: 'daylight-civic-school.png',
    mode: 'daylight',
    cam: [-1614.6, -1932.3, 2.4],
    look: [-1629.2, -1944.3, 2.4],
    label: 'Civic campus low-eave school wing (#642009803)',
  },
  {
    name: 'daylight-civic-church.png',
    mode: 'daylight',
    cam: [-2156.5, -2571.7, 2.8],
    look: [-2174.9, -2571.9, 3.8],
    label: 'Civic campus church sanctuary front (Arizona Ave #1137119602)',
  },
  {
    name: 'daylight-mobile-home.png',
    mode: 'daylight',
    cam: [-2445.5, -2095.5, 2.1],
    look: [-2462.0, -2112.0, 2.1],
    label: 'Mobile-home park street closeup (Via Santa Clara)',
  },
  {
    name: 'daylight-mobile-home-entry.png',
    mode: 'daylight',
    cam: [-2083.5, 3918.5, 2.1],
    look: [-2070.0, 3924.2, 2.0],
    label: 'Mobile-home entry porch, awnings, planter & mailbox (#759942585)',
  },
  {
    name: 'daylight-curbs-yampa.png',
    mode: 'daylight',
    cam: [-2481.1, -3073.1, 4.2],
    look: [-2473.6, -3056.8, 0.5],
    label: 'Curved cul-de-sac 3D curbs (Yampa Ct bulb)',
  },
  {
    name: 'daylight-curbs-rosegarden.png',
    mode: 'daylight',
    cam: [-2004.0, -3218.7, 4.2],
    look: [-1996.9, -3202.2, 0.5],
    label: 'Curved cul-de-sac 3D curbs (Rosegarden Ct bulb)',
  },
  {
    name: 'daylight-furniture-south-main.png',
    mode: 'daylight',
    cam: [-1610.5, 2904.5, 2.0],
    look: [-1619.8, 2904.0, 0.8],
    label: 'Arterial street furniture: bench, bin & bike rack (S Main St)',
  },
  {
    name: 'daylight-furniture-dixon.png',
    mode: 'daylight',
    cam: [-2533.2, -2385.0, 1.9],
    look: [-2537.8, -2396.1, 0.9],
    label: 'Arterial street furniture: bench, bin & news rack (Dixon Landing Rd)',
  },
  {
    name: 'daylight-parking-clutter.png',
    mode: 'daylight',
    cam: [-1117.0, 1131.5, 2.3],
    look: [-1112.0, 1143.8, 1.1],
    label: 'Commercial parking cart corral & CMU dumpster enclosure',
  },

  // --- DUSK ---
  {
    name: 'dusk-industrial-front.png',
    mode: 'dusk',
    cam: [-607.5, 1188.5, 2.8],
    look: [-589.5, 1199.5, 3.4],
    label: 'Tilt-up office-flex front at dusk (#39041662)',
  },
  {
    name: 'dusk-industrial-docks.png',
    mode: 'dusk',
    cam: [24.0, 1597.0, 2.8],
    look: [11.7, 1584.6, 3.2],
    label: 'Tilt-up rear loading-dock elevation at dusk (#39041553)',
  },
  {
    name: 'dusk-apartments-balconies.png',
    mode: 'dusk',
    cam: [-493.2, 2311.4, 4.2],
    look: [-507.0, 2294.9, 6.2],
    label: 'Garden apartments 4-story balconies at dusk (#1041577151)',
  },
  {
    name: 'dusk-civic-school.png',
    mode: 'dusk',
    cam: [-1614.6, -1932.3, 2.4],
    look: [-1629.2, -1944.3, 2.4],
    label: 'Civic campus low-eave school wing at dusk (#642009803)',
  },
  {
    name: 'dusk-mobile-home.png',
    mode: 'dusk',
    cam: [-2445.5, -2095.5, 2.1],
    look: [-2462.0, -2112.0, 2.1],
    label: 'Mobile-home park street closeup at dusk (Via Santa Clara)',
  },
  {
    name: 'dusk-parking-clutter.png',
    mode: 'dusk',
    cam: [-1117.0, 1131.5, 2.3],
    look: [-1112.0, 1143.8, 1.1],
    label: 'Parking-lot cart corral & dumpster enclosure at dusk',
  },

  // --- NIGHT ---
  {
    name: 'night-industrial-front.png',
    mode: 'night',
    cam: [-607.5, 1188.5, 2.8],
    look: [-589.5, 1199.5, 3.4],
    label: 'Tilt-up office-flex front at night (#39041662)',
  },
  {
    name: 'night-apartments-entry.png',
    mode: 'night',
    cam: [199.6, 936.6, 2.8],
    look: [183.3, 948.5, 3.8],
    label: 'Garden apartments entry & balconies at night (#461482867)',
  },
  {
    name: 'night-civic-church.png',
    mode: 'night',
    cam: [-2156.5, -2571.7, 2.8],
    look: [-2174.9, -2571.9, 3.8],
    label: 'Civic campus church front at night (#1137119602)',
  },
  {
    name: 'night-mobile-home.png',
    mode: 'night',
    cam: [-2445.5, -2095.5, 2.1],
    look: [-2462.0, -2112.0, 2.1],
    label: 'Mobile-home park street at night (Via Santa Clara)',
  },
]

const errors = []
const failed = []
const telemetry = { desktop: [], mobile: [], driveVerify: [] }
let browser

function attachErrorListeners(page) {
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
}

async function hideChrome(page) {
  await page.evaluate(() => {
    const hud = document.getElementById('hud')
    if (hud) hud.hidden = true
    const preview = document.getElementById('preview')
    if (preview) preview.hidden = true
  })
}

try {
  browser = await chromium.launch({ channel: process.env.CHANNEL || channel, headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
  attachErrorListeners(page)

  // 1. URL-driven shots (Step 2a full suite or Step 2a regression subset)
  const urlShots = (step2aOnly ? step2aShots : step2bUrlShots).filter((s) => !onlyArg || s.name.includes(onlyArg))
  for (const shot of urlShots) {
    await page.goto(baseUrl + shot.query, { waitUntil: 'load' })
    await page.waitForSelector('#loading', { state: 'detached', timeout: 30000 })
    await page.evaluate(() => {
      localStorage.removeItem('open-roads.weather')
      return document.fonts.ready
    })
    await page.waitForTimeout(350)
    await page.evaluate(() => window.gameTest.draw())
    await page.waitForTimeout(100)
    await hideChrome(page)
    const outPath = resolve(outDir, shot.name)
    await page.screenshot({ path: outPath })
    const info = await page.evaluate(() => {
      const r = window.gameTest.report()
      return { calls: r.render.calls, triangles: r.render.triangles, street: r.street }
    })
    telemetry.desktop.push({ shot: shot.name, ...info })
    console.log(`Captured ${shot.name} (${info.street}, calls=${info.calls}, tris=${info.triangles})`)
  }

  // 2. Step 2b precision detail shots grouped by lighting mode
  if (!step2aOnly) {
    for (const mode of ['daylight', 'dusk', 'night']) {
      const group = step2bDetailShots.filter((s) => s.mode === mode && (!onlyArg || s.name.includes(onlyArg)))
      if (!group.length) continue
      const suffix = mode === 'daylight' ? '&daylight' : mode === 'night' ? '&night' : ''
      await page.goto(baseUrl + '?test&traffic=off&car=r34gtr' + suffix, { waitUntil: 'load' })
      await page.waitForSelector('#loading', { state: 'detached', timeout: 30000 })
      await page.evaluate(() => {
        localStorage.removeItem('open-roads.weather')
        return document.fonts.ready
      })
      await hideChrome(page)

      for (const shot of group) {
        const [cx, cz, ch] = shot.cam
        const [tx, tz, th] = shot.look
        const dx = tx - cx
        const dz = tz - cz
        const len = Math.max(0.01, Math.hypot(dx, dz))
        // Park player car 14m behind camera so it stays out of frame while keeping full nearby cell LOD active
        const carX = cx - (dx / len) * 14
        const carZ = cz - (dz / len) * 14
        const carYaw = Math.atan2(dx, -dz)

        await page.evaluate(
          async ([x, z, hx, hz, yaw]) => {
            await window.gameTest.ensureRegion(x, z)
            window.gameTest.inspection(hx, hz, yaw)
          },
          [tx, tz, carX, carZ, carYaw],
        )
        await page.waitForTimeout(220)
        await page.evaluate(
          ([x, z, h, lx, lz, lh, mag]) => {
            window.gameTest.draw()
            window.gameTest.detail(x, z, h, lx, lz, lh, mag)
          },
          [cx, cz, ch, tx, tz, th, shot.mag ?? 1],
        )
        await page.waitForTimeout(80)
        await hideChrome(page)
        await page.screenshot({ path: resolve(outDir, shot.name) })
        const info = await page.evaluate(() => {
          const r = window.gameTest.report()
          return { calls: r.render.calls, triangles: r.render.triangles, street: r.street }
        })
        telemetry.desktop.push({ shot: shot.name, label: shot.label, ...info })
        console.log(`Captured ${shot.name} [${shot.label}] (calls=${info.calls}, tris=${info.triangles})`)
      }
    }
  } else {
    // Step 2a rooftop overview shots
    for (const [label, q] of [
      ['daylight-rooftops-abel.png', '?test&traffic=off&car=r34gtr&daylight&building=314942708'],
      ['dusk-rooftops-abel.png', '?test&traffic=off&car=r34gtr&building=314942708'],
    ]) {
      await page.goto(baseUrl + q, { waitUntil: 'load' })
      await page.waitForSelector('#loading', { state: 'detached', timeout: 30000 })
      await page.evaluate(() => localStorage.removeItem('open-roads.weather'))
      await page.locator('#viewNow').click()
      await page.waitForTimeout(300)
      await page.evaluate(() => window.gameTest.draw())
      await hideChrome(page)
      await page.waitForTimeout(150)
      await page.screenshot({ path: resolve(outDir, label) })
      const info = await page.evaluate(() => {
        const r = window.gameTest.report()
        return { calls: r.render.calls, triangles: r.render.triangles, street: r.street }
      })
      telemetry.desktop.push({ shot: label, ...info })
      console.log(`Captured ${label} (${info.street}, calls=${info.calls}, tris=${info.triangles})`)
    }
  }

  if (runVerify) {
    // 3. Deep driving & collision safety verification across all 6 archetypes + curbs + parking clutter
    const driveTests = [
      { label: 'Ayer St residential + curbs', query: '?test&traffic=off&handling=arcade&car=r34gtr', ticks: 300, minMeters: 15 },
      { label: 'Lacey Dr california-ranch', query: '?test&traffic=off&handling=arcade&car=r34gtr&building=1137095336', ticks: 260, minMeters: 12, leavePreview: true },
      { label: 'Abel Plaza strip-retail lot', query: '?test&traffic=off&handling=arcade&car=r34gtr&building=314942708', ticks: 180, minMeters: 6, leavePreview: true },
      { label: 'S Hillview Dr tilt-up-industrial', query: '?test&traffic=off&handling=arcade&car=r34gtr&building=39041662', ticks: 200, minMeters: 8, leavePreview: true },
      { label: 'Park Victoria garden-apartments', query: '?test&traffic=off&handling=arcade&car=r34gtr&building=461482867', ticks: 200, minMeters: 8, leavePreview: true },
      { label: 'Arizona Ave civic-campus church', query: '?test&traffic=off&handling=arcade&car=r34gtr&building=1137119602', ticks: 200, minMeters: 8, leavePreview: true },
      { label: 'Via Santa Clara mobile-home park', query: '?test&traffic=off&handling=arcade&car=r34gtr', hop: [-2453.47, -2107.69, 2.979], ticks: 200, minMeters: 8 },
    ]
    for (const dt of driveTests) {
      await page.goto(baseUrl + dt.query, { waitUntil: 'load' })
      await page.waitForSelector('#loading', { state: 'detached', timeout: 30000 })
      if (dt.leavePreview) {
        const driveBtn = page.locator('#driveNow')
        if (await driveBtn.isVisible()) await driveBtn.click()
      }
      if (dt.hop) {
        await page.evaluate(async ([x, z, yaw]) => {
          await window.gameTest.ensureRegion(x, z)
          window.gameTest.inspection(x, z, yaw)
        }, dt.hop)
      }
      // Ensure ahead streaming chunks are resident before stepping deterministic drive physics
      await page.evaluate(async () => {
        const r = window.gameTest.report()
        await window.gameTest.ensureRegion(r.x + Math.sin(r.yaw) * 45, r.z - Math.cos(r.yaw) * 45)
        window.gameTest.draw()
      })
      await page.keyboard.down('w')
      const res = await page.evaluate((n) => window.gameTest.advance(n), dt.ticks)
      await page.keyboard.up('w')
      if (res.meters < dt.minMeters || res.bumps !== 0 || res.resets !== 0) {
        throw new Error(
          `Drive verify FAILED for ${dt.label}: meters=${res.meters.toFixed(2)}, bumps=${res.bumps}, resets=${res.resets}, margin=${res.margin.toFixed(2)}`,
        )
      }
      telemetry.driveVerify.push({
        label: dt.label,
        meters: +res.meters.toFixed(1),
        bumps: res.bumps,
        resets: res.resets,
        street: res.street,
      })
      console.log(
        `Drive verify PASSED (${dt.label}): ${res.meters.toFixed(1)}m, bumps=${res.bumps}, resets=${res.resets}, street=${res.street}`,
      )
    }

    // 4. Multi-cell streaming + LOD swap + cell destroy roundtrip across all 6 archetypes
    await page.goto(baseUrl + '?test&traffic=off&car=r34gtr', { waitUntil: 'load' })
    await page.waitForSelector('#loading', { state: 'detached', timeout: 30000 })
    const hops = [
      [-611, 1196, 1.3],   // tilt-up-industrial
      [-507, 2311, 0.2],   // garden-apartments
      [-1615, -1932, 0.4], // civic-campus
      [-2445, -2095, 2.3], // mobile-home
      [-2110, 716, 0.2],   // strip-retail
      [-150, -90, 1.32],   // california-ranch spawn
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
    console.log('Streaming & LOD cell roundtrip verify PASSED (all 6 archetypes).')

    // 5. Mobile draw-call & triangle telemetry pass (390x844 @ 2x touch viewport)
    const mobilePage = await browser.newPage({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    })
    attachErrorListeners(mobilePage)
    await mobilePage.goto(baseUrl + '?test&traffic=off&car=r34gtr&daylight', { waitUntil: 'load' })
    await mobilePage.waitForSelector('#loading', { state: 'detached', timeout: 30000 })
    const mobileSpots = [
      { label: 'spawn-ayer', x: -150, z: -90, yaw: 1.32 },
      { label: 'retail-abel', x: -2110, z: 716, yaw: 0.2 },
      { label: 'industrial-hillview', x: -615, z: 1195, yaw: 1.34 },
      { label: 'apartments-park-victoria', x: 202, z: 942, yaw: -1.3 },
      { label: 'civic-school', x: -1615, z: -1932, yaw: -2.7 },
      { label: 'mobile-home-park', x: -2446, z: -2096, yaw: -2.4 },
    ]
    for (const spot of mobileSpots) {
      const info = await mobilePage.evaluate(
        async ([x, z, yaw]) => {
          await window.gameTest.ensureRegion(x, z)
          window.gameTest.inspection(x, z, yaw)
          window.gameTest.draw()
          const r = window.gameTest.report()
          return { calls: r.render.calls, triangles: r.render.triangles, street: r.street }
        },
        [spot.x, spot.z, spot.yaw],
      )
      telemetry.mobile.push({ spot: spot.label, ...info })
      console.log(`Mobile telemetry [${spot.label}] (${info.street}): calls=${info.calls}, tris=${info.triangles}`)
    }
    await mobilePage.close()
  }

  if (!onlyArg) {
    writeFileSync(resolve(outDir, 'telemetry.json'), JSON.stringify(telemetry, null, 2) + '\n')
  }

  if (errors.length || failed.length) {
    console.error('Errors during capture:', { errors, failed })
    process.exitCode = 1
  }
} finally {
  await browser?.close()
  proc.kill()
}
