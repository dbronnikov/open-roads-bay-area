// Run from this checkout after npm run build. For a matched stock comparison,
// pass "baseline /path/to/unmodified/project" (its dist/ must already exist).
// No source injection or pose writes. The in-game driver issues only normal
// digital input to main.step, the collision/terrain/vehicle loop at 120 Hz.
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { resolve, relative } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const mode = process.argv[2] || 'loop'
assert(['city', 'baseline', 'loop', 'gps', 'map', 'live'].includes(mode))
const city = mode === 'city' || mode === 'baseline'
const cwd = resolve(process.argv[3] || (mode === 'baseline' ? '../verification/baseline' : '.'))
const out = resolve('../verification')
mkdirSync(out, { recursive: true })
const reportFile = out + '/' + mode + '-drive.json'
const checksum = createHash('sha256')
const root = resolve(cwd, 'dist')
let bytes = 0
for (const file of readdirSync(root, { recursive: true }).sort()) {
  const full = resolve(root, file)
  if (statSync(full).isFile()) {
    const body = readFileSync(full)
    bytes += body.length
    checksum.update(file + '\n').update(body)
  }
}
const viewport = { width: 1280, height: 800 }
const info = {
  mode,
  build: { source: relative(out, root), bytes, sha256: checksum.digest('hex') },
  viewport,
  deviceScaleFactor: 1,
  stepHz: 120,
  method:
    'Browser gameTest.replay(1,false) digital controls with normal physics, every tick recorded for discontinuities. Periodic rendered checkpoints. No pose changes after initial spawn.',
  errors: [],
  failed: [],
  external: [],
  files: [],
  routes: [],
  checkpoints: [],
  screenshots: [],
}
const server = spawn(process.execPath, ['scripts/serve.mjs'], { cwd, env: { ...process.env, PORT: '0' } })
server.stderr.pipe(process.stderr)
let browser
try {
  const [banner] = await once(server.stdout, 'data')
  const url = banner.toString().trim().split(' ').pop()
  const origin = new URL(url).origin
  browser = await chromium.launch({ channel: process.env.CHANNEL || 'chrome', headless: true })
  info.browser = browser.version()
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1, serviceWorkers: 'block' })
  page.setDefaultTimeout(30000)
  page.on('pageerror', (e) => info.errors.push(String(e)))
  page.on('console', (msg) => {
    if (msg.type() === 'error') info.errors.push(msg.text())
  })
  page.on('requestfailed', (r) => info.failed.push([r.url(), r.failure()?.errorText]))
  page.on('response', (r) => {
    if (r.status() >= 400) info.failed.push([r.url(), r.status()])
  })
  page.on('websocket', (s) => info.external.push(s.url()))
  await page.route('**/*', (r) => {
    const u = new URL(r.request().url())
    if (/^https?:/.test(u.protocol) && u.origin !== origin) {
      info.external.push(u.href)
      return r.abort()
    }
    if (u.origin === origin && !info.files.includes(u.pathname)) info.files.push(u.pathname)
    return r.continue()
  })
  const save = async (label) => {
    const path = mode + '-' + label + '.png'
    await page.screenshot({ path: out + '/' + path })
    info.screenshots.push(path)
  }
  const get = () => page.evaluate(() => window.gameTest.report())
  const startName = 'Sierra Vista Loop'
  const summitName = 'Sierra Road Summit'
  const preserveName = 'Sierra Vista Preserve'
  const targets = mode === 'gps' ? [preserveName, summitName, 'Piedmont Road', startName] : []
  // Independent OSM control points are geographic positions, never spawn targets.
  // Track the closest live vehicle sample to each over the uninterrupted drive.
  let checkpoints = []
  let gridBoundary
  if (!city) {
    const base = JSON.parse(readFileSync(resolve(root, 'data/streets.json')))
    gridBoundary = base.bounds.x + base.bounds.nx * base.bounds.size
    const osm = JSON.parse(readFileSync(resolve(out, '../inputs/roads/source.json')))
    checkpoints = [
      [65548748, 'East Calaveras to Calaveras'],
      [65548827, 'Former turnaround'],
      [65548834, 'Calaveras to Felter'],
      [65652879, 'Felter to Sierra'],
      [3151837517, 'Preserve east frontage'],
      [3065771774, 'Road near high point'],
      [3151837509, 'Preserve west frontage'],
      [1111269601, 'Sierra to Piedmont'],
      [4170405705, 'Piedmont city tie-in'],
      [65447190, 'Piedmont to East Calaveras'],
    ].map(([id, name]) => {
      const [lon, lat] = osm.nodes[id]
      return { id, name, x: (lon - base.origin[0]) * base.mx, z: (base.origin[1] - lat) * base.mz }
    })
  }
  const select = async (name) => {
    if (!(await page.locator('#pause').isVisible())) await page.keyboard.press('m')
    await page.fill('#search', name)
    await page.locator('#matches').getByRole('button', { name, exact: true }).click()
    assert.equal(await page.textContent('#placeName'), name)
    assert(await page.isEnabled('#route'), 'No route available to ' + name)
  }
  const gps = async (name) => {
    const before = await get()
    await select(name)
    const label = await page.textContent('#placeInfo')
    await page.click('#route')
    const points = await page.evaluate(() => window.gameTest.followRoute())
    const after = await get()
    assert.deepEqual([before.x, before.z, before.y, before.meters], [after.x, after.z, after.y, after.meters])
    info.routes.push({ name, label, points })
  }
  await page.goto(
    mode === 'live' ? url : url + '?test' + (mode === 'gps' ? '&place=' + encodeURIComponent(startName) : ''),
  )
  await page.waitForSelector('#loading', { state: 'detached', timeout: 60000 })
  await page.evaluate(() => document.fonts.ready)
  info.renderer = await page.evaluate(() => {
    const gl = document.querySelector('#scene').getContext('webgl2')
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
  })
  if (mode === 'loop' || mode === 'live') {
    await select(startName)
    await save('selection')
    await page.click('#travel')
    assert(await page.isVisible('#cue'), 'No loop guidance at launch')
  }
  if (mode !== 'live') {
    info.start = await get()
    console.log('Start', info.start.street, info.start.x, info.start.z, info.renderer)
    if (!city && mode !== 'map') assert.equal(info.start.street, 'East Calaveras Boulevard')
  }
  if (mode === 'live') {
    info.method =
      'Normal animation clock with ArrowUp key events through Playwright. Startup and initial acceleration only.'
    assert(await page.evaluate(() => window.gameTest === undefined))
    const hud = () =>
      page.evaluate(() => ({
        street: document.querySelector('#street').textContent,
        mph: Number(document.querySelector('#speed').textContent),
        compass: document.querySelector('#meta').textContent,
        cue: document.querySelector('#cue span').dataset.key,
      }))
    info.start = await hud()
    assert.equal(info.start.street, 'E Calaveras Blvd')
    assert.equal(info.start.mph, 0)
    await page.keyboard.down('ArrowUp')
    await page.waitForFunction(() => Number(document.querySelector('#speed').textContent) >= 25)
    await page.keyboard.up('ArrowUp')
    info.end = await hud()
    await save('accelerating')
    assert(info.end.mph >= 22)
    assert.notEqual(info.start.cue, info.end.cue)
    await page.keyboard.press('m')
    await page.waitForSelector('#pause', { state: 'visible' })
    await save('route')
  } else if (mode === 'map') {
    await page.keyboard.press('m')
    info.method = 'Map search, fit and compact layout screenshots. No vehicle test in this mode.'
    await save('overview')
    await select(startName)
    info.routes.push({ name: startName, label: await page.textContent('#placeInfo') })
    await save('loop')
    await select(summitName)
    info.routes.push({ name: summitName, label: await page.textContent('#placeInfo') })
    await save('summit')
    await page.click('#fit')
    await save('route')
    await select(preserveName)
    info.routes.push({ name: preserveName, label: await page.textContent('#placeInfo') })
    await save('preserve')
    // Keep the same car in place, then open the compact UI with the fitted extent.
    await page.keyboard.press('Escape')
    await page.setViewportSize({ width: 390, height: 844 })
    await page.keyboard.press('m')
    await page.waitForFunction(() => document.documentElement.classList.contains('touch-ui'))
    await save('phone')
    await select(summitName)
    await save('phone-summit')
    assert(await page.isVisible('#route'))
    await page.keyboard.press('Escape')
    await page.setViewportSize({ width: 844, height: 390 })
    await page.keyboard.press('m')
    await save('landscape')
  } else {
    if (city) await gps('McCarthy Boulevard')
    else if (mode === 'gps') await gps('Felter Road')
    else {
      const points = await page.evaluate(() => window.gameTest.followRoute())
      assert(points > 800, 'Loop was replaced with a shortcut')
      info.routes.push({ name: startName, points, action: 'Search and Start here, then followRoute' })
    }
    const intervals = city ? 240 : 0
    const sample = await page.evaluate(
      async ({ measured, checkpoints, gridBoundary }) => {
        const game = window.gameTest
        const data = (window.si = {
          transitions: [],
          heights: [],
          maxStep: 0,
          maxRise: 0,
          largestInconsistency: 0,
          maxY: -Infinity,
          minY: Infinity,
          maxMargin: -Infinity,
          ticks: 0,
          peak: null,
          decks: [],
          failures: [],
          offRoadTicks: 0,
          terrainCrossings: [],
          cues: [],
          stoppedInMiddle: 0,
          checkpoints,
        })
        let prev = game.report(),
          nextTrace = 0
        function tick() {
          const r = game.replay(1, false)
          const distance = Math.hypot(r.x - prev.x, r.z - prev.z),
            rise = Math.abs(r.y - prev.y)
          const residual = Math.abs(distance - Math.abs(r.speed) / 120)
          const sample = {
            street: r.street,
            way: r.way,
            x: r.x,
            z: r.z,
            y: r.y,
            meters: r.meters,
            speed: r.speed,
          }
          data.ticks++
          if (r.speed === 0 && r.meters > 20 && r.meters < 24700) data.stoppedInMiddle++
          if (
            !Number.isFinite(distance + rise + residual + r.margin) ||
            r.bumps ||
            r.resets ||
            Math.abs(r.seconds * 120 - r.ticks) > 1e-6 ||
            residual > 1e-6
          )
            data.failures.push({ sample, distance, rise, residual, resets: r.resets, bumps: r.bumps })
          if (gridBoundary != null && prev.x < gridBoundary !== r.x < gridBoundary) {
            data.terrainCrossings.push({
              gridBoundary,
              before: [prev.x, prev.z, prev.y],
              after: sample,
              distance,
              rise,
              residual,
            })
          }
          for (const p of checkpoints) {
            const sq = (r.x - p.x) ** 2 + (r.z - p.z) ** 2
            if (sq < 225 && sq < (p.distanceSquared ?? Infinity)) {
              p.distanceSquared = sq
              p.distance = Math.sqrt(sq)
              p.nearest = sample
            }
            if (sq < 225) {
              p.maxRise = Math.max(p.maxRise ?? 0, rise)
              p.maxStep = Math.max(p.maxStep ?? 0, distance)
              p.maxResidual = Math.max(p.maxResidual ?? 0, residual)
            }
          }
          if (r.deck && !data.decks.includes(r.way)) data.decks.push(r.way)
          if (r.street !== data.transitions.at(-1)?.street) data.transitions.push(sample)
          if (r.meters >= nextTrace) {
            data.heights.push(sample)
            nextTrace += 10
          }
          if (r.y > data.maxY) {
            data.maxY = r.y
            data.peak = sample
          }
          data.minY = Math.min(data.minY, r.y)
          if (r.margin > data.maxMargin) {
            data.maxMargin = r.margin
            data.worstMargin = sample
          }
          if (r.margin > 0) data.offRoadTicks++
          data.maxStep = Math.max(data.maxStep, distance)
          if (rise > data.maxRise) {
            data.maxRise = rise
            data.worstRise = { sample, distance }
          }
          data.largestInconsistency = Math.max(data.largestInconsistency, residual)
          prev = r
          return r
        }
        window.siRun = (n) => {
          let r
          for (let j = 0; j < n; j++) {
            r = tick()
            if (r.complete || data.failures.length) break
          }
          game.draw()
          const cue = document.getElementById('cue')
          const guidance = cue.hidden ? '' : cue.querySelector('span').dataset.key
          const destination = guidance?.replace(/^[0-9.]+ k?m /, '')
          if (destination !== data.cues.at(-1)?.destination)
            data.cues.push({ destination, guidance, meters: r.meters })
          return { ...r, failures: data.failures.length, peakY: data.maxY }
        }
        if (!measured) return
        // Fixed trajectory for the timing run. Use wall-clock RAF intervals,
        // including draw, simulation, compositor scheduling and GPU contention.
        const times = []
        const raf = () => new Promise((resolve) => requestAnimationFrame(() => resolve(performance.now())))
        let then = await raf()
        for (let i = 0; i < measured + 60; i++) {
          tick()
          tick()
          game.draw()
          const now = await raf()
          if (i >= 60) times.push(now - then)
          then = now
        }
        times.sort((a, b) => a - b)
        return {
          method:
            'requestAnimationFrame interval in ms after 60 warmup frames, two physics steps per rendered frame',
          count: times.length,
          meanMs: times.reduce((a, b) => a + b, 0) / times.length,
          medianMs: times[Math.floor(times.length / 2)],
          p95Ms: times[Math.floor(times.length * 0.95)],
          maxMs: times.at(-1),
          end: game.report(),
        }
      },
      { measured: intervals, checkpoints, gridBoundary },
    )
    if (sample) {
      info.timing = sample
      console.log('RAF ms', sample.medianMs, sample.p95Ms)
    }
    if (!city) await save('start')
    const seen = new Set()
    let end
    let nextLog = 0
    for (let j = 0; j < 3000; j++) {
      end = await page.evaluate(() => window.siRun(240))
      if (end.meters >= nextLog || end.complete || end.failures) {
        const { x, z, y, street, meters, speed, margin, way, index } = end
        info.checkpoints.push({ x, z, y, street, meters, speed, margin, way, index })
        console.log(Math.round(meters) + ' m', street, 'height', y.toFixed(1), 'margin', margin.toFixed(1))
        nextLog += 1000
      }
      if (end.failures) break
      if (!city) {
        const mark = async (key, where) => {
          if (where && !seen.has(key)) {
            seen.add(key)
            await save(key)
          }
        }
        for (const [id, label] of [
          [65548827, 'tie-in'],
          [3151837517, 'preserve-east'],
          [3065771774, 'overlook'],
          [3151837509, 'preserve-west'],
          [4170405705, 'rejoin'],
        ]) {
          const p = checkpoints.find((t) => t.id === id)
          await mark(label, Math.hypot(end.x - p.x, end.z - p.z) < 20)
        }
        if (Math.abs(end.x - gridBoundary) < 20)
          await mark('terrain-' + end.street.split(' ')[0].toLowerCase(), true)
        await mark('felter', end.street === 'Felter Road')
        await mark('sierra', end.street === 'Sierra Road')
        await mark('descent', end.street === 'Sierra Road' && end.peakY - end.y > 70)
        await mark('piedmont', end.street === 'Piedmont Road')
      }
      if (end.complete) {
        info.routes.at(-1).arrival = {
          x: end.x,
          z: end.z,
          y: end.y,
          street: end.street,
          way: end.way,
          speed: end.speed,
          odometer: end.meters,
          distanceToGoal: end.distanceToGoal,
        }
        if (!targets.length) break
        if (targets[0] === 'Piedmont Road') await save('summit')
        if (targets[0] === summitName) await save('preserve')
        await gps(targets.shift())
      }
    }
    info.end = end
    info.run = await page.evaluate(() => window.si)
    info.run.seconds = info.run.ticks / 120
    info.gapToStart = Math.hypot(end.x - info.start.x, end.z - info.start.z)
    const trace = info.run.heights
    delete info.run.heights
    info.traceFile = mode + '-trace.json'
    writeFileSync(out + '/' + info.traceFile, JSON.stringify(trace) + '\n')
    console.log('Finish', {
      meters: end.meters,
      bumps: end.bumps,
      resets: end.resets,
      peak: info.run.maxY,
      maxRise: info.run.maxRise,
      offRoadTicks: info.run.offRoadTicks,
    })
    await save('finish')
    assert(
      end.complete && end.distanceToGoal < 2 && end.speed === 0 && !end.bumps && !end.resets && !end.failures,
      JSON.stringify(end),
    )
    assert(Math.abs(info.run.seconds - (await get()).seconds) < 1e-6)
    if (city) {
      assert(info.run.decks.includes(157811615))
      assert.equal(end.street, 'McCarthy Boulevard')
      if (mode === 'city') {
        const b = JSON.parse(readFileSync(resolve(out, 'baseline-drive.json')))
        const t = JSON.parse(readFileSync(resolve(out, b.traceFile)))
        info.matched = {
          identicalTraceAt10m: JSON.stringify(t) === JSON.stringify(trace),
          identicalTicks: b.run.ticks === info.run.ticks,
          distanceDelta: end.meters - b.end.meters,
          byteDelta: info.build.bytes - b.build.bytes,
          sameBrowserAndRenderer: info.browser === b.browser && info.renderer === b.renderer,
          baselineTiming: b.timing,
        }
        assert(
          info.matched.identicalTraceAt10m && info.matched.identicalTicks && !info.matched.distanceDelta,
          'City drive changed',
        )
      }
    } else {
      if (mode === 'loop') {
        assert.equal(info.run.stoppedInMiddle, 0, 'Stopped during the continuous loop')
        assert(await page.isHidden('#cue'), 'Loop guidance still active at finish')
        const cues = info.run.cues.map((o) => o.destination)
        for (const name of ['Felter Road', 'Sierra Road', 'Piedmont Road', 'East Calaveras Boulevard'])
          assert(cues.includes(name), 'Missing guidance for ' + name)
      }
      assert(info.gapToStart < 4)
      assert.deepEqual(
        info.run.terrainCrossings.map((c) => c.after.street),
        ['Felter Road', 'Sierra Road'],
      )
      assert(info.run.offRoadTicks === 0, 'Shoulder crossing')
      let last = 0
      for (const p of info.run.checkpoints) {
        assert(p.distance <= 4, 'Missed waypoint ' + p.name)
        assert(p.nearest.meters > last, 'Incorrect visit order ' + p.name)
        last = p.nearest.meters
      }
      assert(info.run.maxRise < 0.12, 'Check vertical seam ' + JSON.stringify(info.run.worstRise))
      const required = [
        'East Calaveras Boulevard',
        'Calaveras Road',
        'Felter Road',
        'Sierra Road',
        'Piedmont Road',
        'East Calaveras Boulevard',
      ]
      for (const t of info.run.transitions) if (required[0] === t.street) required.shift()
      assert.equal(required.length, 0, 'Missing roads ' + JSON.stringify(required))
      assert(info.run.ticks > 120 * 1000 && Math.abs(end.meters - 24783) < 30, 'Unexpected loop length')
    }
  }
  assert.deepEqual([info.external, info.failed, info.errors], [[], [], []])
  info.pass = true
} catch (e) {
  info.pass = false
  info.failure = String(e)
  console.error(info.failure, info.errors, info.failed)
  process.exitCode = 1
} finally {
  writeFileSync(reportFile, JSON.stringify(info, null, 2) + '\n')
  server.kill()
  await browser?.close()
}
