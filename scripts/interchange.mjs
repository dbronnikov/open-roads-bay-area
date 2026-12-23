// Chrome acceptance run against either prebuilt distribution. The executable game,
// map interactions, driving controller, surface/level tests and chase view are unmodified.
// Only the separate aerial page swaps a camera in a Playwright response interceptor.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const edition = process.argv[2]
assert(['baseline', 'preview'].includes(edition), 'node tests/interchange.mjs baseline|preview')
const stage = process.argv[3] || 'all'
assert(['all', 'drive', 'live', 'aerial'].includes(stage))
const root = fileURLToPath(new URL('../', import.meta.url))
const project = root
const dist = project + 'dist/'
const folder = root + '../verification/interchange/'
mkdirSync(folder, { recursive: true })
const digest = (filename) => createHash('sha256').update(readFileSync(filename)).digest('hex')
const index = readdirSync(dist + 'assets').find((x) => /^index-.*\.js$/.test(x))
const records = {
  edition,
  stage,
  distribution: {
    entry: index,
    sha256: digest(dist + 'assets/' + index),
    streetHash: digest(dist + 'data/streets.json'),
  },
  viewport: { width: 1440, height: 900 },
  controls: [],
  routes: [],
  screenshots: [],
  errors: [],
  failed: [],
  outside: [],
}
const save = () =>
  writeFileSync(
    folder + (stage === 'all' ? 'report' : stage) + '.json',
    JSON.stringify(records, null, 2) + '\n',
  )
const round = (n, p = 2) => +n.toFixed(p)
const pose = ({ way, street, x, y, z, deck, yaw, meters, speed }) => ({
  way,
  street,
  deck,
  x: round(x),
  y: round(y),
  z: round(z),
  yaw: round(yaw, 4),
  meters: round(meters),
  speed: round(speed),
})
const streets = JSON.parse(readFileSync(dist + 'data/streets.json'))
// The Sierra region is loaded before the player opens the full map.
const region = JSON.parse(readFileSync(dist + 'data/regions/sierra-loop.json'))
const extent = [...streets.points, ...Object.values(region.nodes), ...region.roads.flatMap(row=>row[3])].reduce(
  ([l, t, r, b], [x, z]) => [Math.min(l, x), Math.min(t, z), Math.max(r, x), Math.max(b, z)],
  [Infinity, Infinity, -Infinity, -Infinity],
)

// Uppercase = incoming direction, lowercase = outgoing direction. Every pin is
// beyond its ramp junction. 'throughN' is on the main road before the C/D remerge.
const positions = {
  S: [-565, -904, 552389449],
  N: [-46, 831, 28396119],
  E: [-683, 192, 393490080],
  W: [-70, 2, 4336096],
  s: [-67, 842, 552389451],
  n: [-511, -758, 1547347719],
  e: [-104, 29, 416991701],
  w: [-686, 176, 157811555],
  throughN: [-475, -548, 552389448],
  short: [-420.65, 14.91, 93631240],
  bridge: [-451, 124, 366811609],
}
const movements = [
  // Entry, target, required way(s) in traversal order, bridge expected, chase shots [id, x, z].
  [
    'S',
    's',
    [51383539],
    51383539,
    [
      ['southbound-approach', -442, -149],
      ['southbound-deck', -390, 76],
    ],
  ],
  [
    'S',
    'e',
    [8926663, 93631240, 93631330, 8927438],
    93631330,
    [
      ['southbound-sign', -553, -835],
      ['southbound-exit', -535, -730],
      ['southbound-fork', -513, -539],
      ['southwest-loop', -398, 214],
    ],
  ],
  ['S', 'w', [8926663, 360947468], null, [['westbound-connector', -533, 76]]],
  ['N', 'throughN', [51383538], 51383538, [['northbound-deck', -341, 128]]],
  [
    'N',
    'e',
    [8923507, 360947417],
    null,
    [
      ['northbound-sign', -52, 819],
      ['northbound-exit', -69, 779],
    ],
  ],
  ['N', 'w', [8923507, 93630953, 93631297, 8926661], 93631297, [['northeast-loop', -316, -14]]],
  [
    'E',
    'e',
    [366811609, 125343963],
    null,
    [
      ['eastbound-underpass', -454, 124],
      ['eastbound-crossing', -392, 107],
      ['beneath-decks', -369, 101],
    ],
  ],
  ['E', 's', [8927038], null, [['southbound-connector', -554, 171]]],
  [
    'E',
    'n',
    [8927440, 93631297, 93631290],
    93631297,
    [
      ['southeast-loop', -268, 157],
      ['northbound-collector', -334, 104],
    ],
  ],
  ['W', 'w', [4336096, 157811555], null, [['westbound-underpass', -293, 62]]],
  [
    'W',
    's',
    [8926666, 93631330, 93631344],
    93631330,
    [
      ['northwest-loop', -469, 9],
      ['southbound-collector', -414, 54],
    ],
  ],
  ['W', 'n', [8923997], null, [['northbound-connector', -249, 4]]],
]
// Repeat the southwest loop from its own launch point. The older edition
// has no shortcut. Pick the same point on that distribution's map.
const shortcut = [
  'short',
  'e',
  [93631240, 93631330, 8927438, 366811609],
  93631330,
  [
    ['loop-deck', -403, 83],
    ['loop-entry', -389, 128],
    ['loop-descent', -427, 222],
    ['loop-return', -468, 154],
    ['loop-under', -397, 109, 366811609],
  ],
]
const id = (from, to) =>
  from === 'short' ? 'shortcut' : from + 'B-' + (to === 'throughN' ? 'N' : to.toUpperCase()) + 'B'
const urlFor = (place) => '?place=' + encodeURIComponent(place).replaceAll('%20', '+')
const errors = records.errors
let browser, origin
const launcher = spawn(process.execPath, ['scripts/serve.mjs'], {
  cwd: project,
  env: { ...process.env, PORT: '0' },
})
async function pageFor() {
  const page = await browser.newPage({ viewport: records.viewport, deviceScaleFactor: 1 })
  page.setDefaultTimeout(40000)
  page.on('pageerror', (err) => errors.push(String(err)))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  page.on('requestfailed', (req) => {
    // An interrupted response while navigating away is not a missing asset.
    if (req.failure()?.errorText !== 'net::ERR_ABORTED')
      records.failed.push([req.url(), req.failure()?.errorText])
  })
  page.on('response', (res) => {
    if (res.status() >= 400) records.failed.push([res.url(), res.status()])
  })
  page.on('request', (req) => {
    if (/^https?:/.test(req.url()) && new URL(req.url()).origin !== new URL(origin).origin)
      records.outside.push(req.url())
  })
  return page
}
async function start(page, name, test = true) {
  const query = urlFor(name) + (test ? '&test' : '')
  await page.goto(origin + query, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#loading', { state: 'detached', timeout: 60000 })
  await page.evaluate(() => document.fonts.ready)
  const label = await page.textContent('#street')
  console.log(query, label)
  return label
}
async function photo(page, name, detail = {}) {
  await page.screenshot({ path: folder + name + '.jpg', type: 'jpeg', quality: 94 })
  records.screenshots.push({ file: name + '.jpg', ...detail })
}
async function live() {
  const page = await pageFor()
  try {
    for (const place of [
      'Calaveras Loop Ramp',
      'I-680 South',
      'I-680 North',
      ...(edition === 'preview' ? ['I-680 Calaveras'] : []),
    ]) {
      const street = await start(page, place, false)
      assert(await page.evaluate(() => window.gameTest === undefined))
      if (place === 'Calaveras Loop Ramp') assert.match(street, /9B.*880 South/)
      else if (place !== 'I-680 Calaveras') assert.equal(street, place)
      else assert.match(street, /680|Calaveras|237|Exit 8/)
      await page.keyboard.down('w')
      await page.waitForFunction(() => Number(document.querySelector('#speed').textContent) >= 10)
      await page.keyboard.up('w')
      const mph = Number(await page.textContent('#speed'))
      const heading = await page.textContent('#meta')
      records.controls.push({ url: urlFor(place), street, heading, mph })
      if (place === 'Calaveras Loop Ramp' || place === 'I-680 Calaveras') {
        await photo(page, place === 'Calaveras Loop Ramp' ? 'control-880' : 'shortcut-680', {
          view: 'normal game',
          place,
        })
      }
      save()
    }
  } finally {
    await page.close()
  }
}
async function pick(page, key) {
  const [x, z] = positions[key]
  await page.keyboard.press('m')
  await page.locator('#big').waitFor()
  // Wheel zoom about an integer canvas point; compensate for rounding
  // in the final click. This uses the shipped map's regular event handlers.
  const pin = await page.evaluate(
    ({ extent, x, z }) => {
      const canvas = document.querySelector('#big')
      document.getElementById('fit').click()
      const { left, top } = canvas.getBoundingClientRect()
      const w = canvas.clientWidth,
        h = canvas.clientHeight
      const [l, t, r, b] = extent
      const full = Math.min((w - 95) / (r - l), (h - 85) / (b - t))
      const u = (x - (l + r) / 2) * full + w / 2,
        v = (z - (t + b) / 2) * full + h / 2 - 10
      const ax = Math.round(u + left),
        ay = Math.round(v + top)
      // Chromium rounds offsetX/Y when the map starts on a fractional
      // CSS pixel. Use the same wheel pivot as the map at every zoom.
      let px = u, py = v, scale = full
      function track(e) {
        const next = Math.min(scale * Math.exp(0.6), 3.25)
        px = e.offsetX + (px - e.offsetX) * next / scale
        py = e.offsetY + (py - e.offsetY) * next / scale
        scale = next
      }
      canvas.addEventListener('wheel', track)
      for (let i = 0; i < 8 && scale < 3.25; i++) {
        canvas.dispatchEvent(
          new WheelEvent('wheel', {
            bubbles: true,
            cancelable: true,
            clientX: ax,
            clientY: ay,
            deltaY: -200,
          }),
        )
      }
      canvas.removeEventListener('wheel', track)
      return { u: left + px, v: top + py }
    },
    { extent, x, z },
  )
  await page.mouse.click(pin.u, pin.v)
  assert(
    await page.locator('#selection').isVisible(),
    'No map choice for ' + key + ' at ' + JSON.stringify(pin),
  )
  return page.textContent('#placeName')
}
async function position(page, key) {
  const label = await pick(page, key)
  await page.click('#travel')
  const p = await page.evaluate(() => gameTest.report())
  const [x, z, way] = positions[key]
  assert.equal(p.way, way, key + ' map start at ' + JSON.stringify({ label, ...pose(p) }))
  assert(Math.hypot(p.x - x, p.z - z) < 4, key + ' misplaced ' + JSON.stringify(pose(p)))
  return p
}
async function drive() {
  const page = await pageFor()
  await start(page, 'I-680 South')
  await page.keyboard.press('h')
  assert(await page.locator('#hud').isHidden())
  for (const [from, to, required, deck, shots] of [...movements, shortcut]) {
    const name = id(from, to)
    let entry
    if (name === 'shortcut') {
      await start(page, edition === 'preview' ? 'I-680 Calaveras' : 'I-680 South')
      await page.keyboard.press('h')
      entry =
        edition === 'preview' ? await page.evaluate(() => gameTest.report()) : await position(page, from)
      const [x, z, way] = positions.short
      assert.equal(entry.way, way, 'wrong shortcut start ' + JSON.stringify(entry))
      assert(Math.hypot(entry.x - x, entry.z - z) < 4 && !entry.deck && entry.margin < 0)
    } else entry = await position(page, from)
    if (name === 'shortcut')
      await photo(page, 'loop-start', { view: 'chase', route: name, pose: pose(entry) })
    const target = await pick(page, to)
    if (to === 'e' || to === 'w') assert.equal(target, 'East Calaveras Boulevard')
    else assert.match(target, /Sinclair|680/)
    assert(await page.locator('#route').isEnabled(), name + ' route unavailable')
    if (name === 'shortcut') {
      await page.click('#locate')
      await photo(page, 'atlas', { view: 'map', route: name })
    }
    await page.click('#route')
    const points = await page.evaluate(() => gameTest.followRoute())
    const cue = (await page.textContent('#cue')).trim().replace(/^(\d+ m)/, '$1 · ')
    const row = { name, target, points, cue, entry: pose(entry), required, expectedDeck: deck, checks: [] }
    if (name === 'shortcut') records.shortcut = row
    else records.routes.push(row)
    let state
    do {
      state = await page.evaluate(
        ({ entry, shots, first }) => {
          const g = window.gameTest
          if (first) {
            window.qa = {
              ways: [],
              decks: [],
              maxMargin: -Infinity,
              maxStep: 0,
              maxUpDown: 0,
              fastest: 0,
              hit: [],
              prev: entry,
              log: [],
            }
          }
          const q = window.qa
          let s, shot
          do {
            s = g.replay(1, false)
            if (q.ways.at(-1) !== s.way) q.ways.push(s.way)
            if (s.deck && q.decks.at(-1) !== s.way) q.decks.push(s.way)
            const dy = Math.abs(s.y - q.prev.y)
            if (dy > q.maxUpDown) {
              q.maxUpDown = dy
              q.worstY = { way: s.way, from: q.prev.way, x: s.x, z: s.z, y: s.y, before: q.prev.y }
            }
            q.maxStep = Math.max(q.maxStep, Math.hypot(s.x - q.prev.x, s.z - q.prev.z))
            q.maxMargin = Math.max(q.maxMargin, s.margin)
            q.fastest = Math.max(q.fastest, s.speed)
            if (s.ticks % 60 === 0 || s.way !== q.prev.way || s.complete)
              q.log.push([
                s.ticks,
                +s.x.toFixed(2),
                +s.z.toFixed(2),
                +s.y.toFixed(2),
                s.way,
                +s.speed.toFixed(2),
              ])
            q.prev = s
            for (const [file, x, z, way] of shots) {
              if ((!way || way === s.way) && !q.hit.includes(file) && Math.hypot(x - s.x, z - s.z) < 6) {
                q.hit.push(file)
                shot = file
                break
              }
            }
          } while (
            !s.complete &&
            s.ticks < 18000 &&
            s.resets === entry.resets &&
            s.bumps === entry.bumps &&
            !shot
          )
          const done = !shot || s.complete
          g.draw()
          if (done) {
            const { prev, ...metrics } = q
            return { done, shot, s, metrics }
          }
          return { done, shot, s }
        },
        { entry, shots, first: !state },
      )
      if (state.shot) await photo(page, state.shot, { view: 'chase', route: name, pose: pose(state.s) })
    } while (!state.done)
    const { s, metrics } = state
    const { ways, decks, maxStep, maxUpDown, maxMargin, worstY, fastest, hit, log } = metrics
    writeFileSync(
      folder + name + '.csv',
      'ticks,x,z,y,way,metres_per_second\n' + log.map((a) => a.join(',')).join('\n') + '\n',
    )
    Object.assign(row, {
      ways,
      decks,
      maxStep: round(maxStep, 4),
      maxUpDown: round(maxUpDown, 4),
      worstY,
      maxMargin: round(maxMargin, 3),
      fastest: round(fastest),
      hit,
      end: pose(s),
      complete: s.complete,
      distance: round(s.meters - entry.meters),
      bumps: s.bumps - entry.bumps,
      ...(s.railSteps === undefined ? {} : {
        railSteps: s.railSteps - entry.railSteps,
        railHits: s.railHits - entry.railHits,
      }),
      resets: s.resets - entry.resets,
      seconds: round(s.seconds),
      ticks: s.ticks,
      distanceToGoal: round(s.distanceToGoal),
    })
    const check = (result, msg) => {
      if (!result) row.checks.push(msg)
    }
    check(hit.length === shots.length, 'missing screenshot')
    check(s.complete && s.speed === 0 && s.distanceToGoal < 2, 'did not arrive')
    check(!row.bumps && !row.resets, 'impact or recovery')
    if ('railSteps' in row) check(row.railSteps === 0 && row.railHits === 0, 'unexpected rail contact')
    check(maxMargin <= 0, 'left mapped pavement')
    check(maxStep < 0.25, 'horizontal step >= 25 cm')
    check(maxUpDown < 0.06, 'vertical step >= 6 cm')
    check(s.way === positions[to][2], 'wrong destination way')
    check(decks.length === (deck ? 1 : 0) && (!deck || decks[0] === deck), 'wrong deck')
    let next = 0
    for (const way of ways) if (way === required[next]) next++
    check(next === required.length, 'required way missing or out of order')
    console.log(
      name,
      row.distance + 'm',
      decks,
      'max dy',
      row.maxUpDown,
      row.checks,
      'missed photos',
      shots.map((a) => a[0]).filter((k) => !hit.includes(k)),
    )
    save()
  }
  // A destination past the northbound remerge is ambiguous on a distance-only
  // graph. Observe GPS's preferred way separately from the NB through replay.
  await position(page, 'N')
  await pick(page, 'n')
  await page.click('#route')
  records.northboundGPS = (await page.textContent('#cue')).trim().replace(/^(\d+ m)/, '$1 · ')
  console.log('NB destination after remerge', records.northboundGPS)
  if (edition === 'preview') {
    assert.match(records.northboundGPS, /Stay on I-680 North/)
    // Exercise map search separately from the deep link and the route to Calaveras.
    await page.keyboard.press('m')
    await page.fill('#search', 'I-680 Calaveras')
    await page.press('#search', 'Enter')
    assert.equal(await page.textContent('#placeName'), 'I-680 Calaveras')
    await page.click('#travel')
    const p = await page.evaluate(() => gameTest.report())
    assert.equal(p.way, positions.short[2])
    assert(Math.hypot(p.x - records.shortcut.entry.x, p.z - records.shortcut.entry.z) < 0.1)
    records.mapShortcut = pose(p)
  }
  await page.close()
}
// Aerial photography uses the same draw function after pinning the car to
// Calaveras. No lighting, clipping planes, scene objects or fog are modified.
async function aerial() {
  const page = await pageFor()
  await page.addInitScript(() => {
    window.__photoCamera = (camera) => {
      const cfg = window.__aerial
      if (!cfg) return
      camera.position.set(...cfg.from)
      camera.lookAt(...cfg.to)
      camera.fov = cfg.fov
      camera.updateProjectionMatrix()
      window.__photoApplied = true
    }
  })
  await page.route('**/assets/' + index, async (route) => {
    const response = await route.fetch()
    const source = await response.text()
    const pattern = /([\w$]+)\.updateProjectionMatrix\(\),([\w$]+)\.passBy\(/
    const body = source.replace(pattern, '$1.updateProjectionMatrix(),window.__photoCamera($1),$2.passBy(')
    if (body === source) errors.push('Cannot install aerial camera')
    await route.fulfill({ response, body })
  })
  await start(page, 'I-680 South')
  await page.keyboard.press('h')
  await position(page, 'bridge')
  for (const [name, from, to, fov] of [
    ['overhead', [-371, 174, 94], [-371, 12, 93.95], 97],
    ['oblique', [-546, 139, 285], [-355, 16, 76], 57],
    ['southwest', [-476, 64, 238], [-419, 16, 163], 55],
    ['span', [-305, 49, 159], [-377, 18, 91], 48],
  ]) {
    assert(
      await page.evaluate(
        (cfg) => {
          window.__photoApplied = false
          window.__aerial = cfg
          gameTest.draw()
          return window.__photoApplied
        },
        { from, to, fov },
      ),
    )
    await photo(page, name, { view: 'aerial', from, to, fov })
    save()
  }
  await page.close()
}
try {
  launcher.stderr.pipe(process.stderr)
  const [banner] = await Promise.race([
    once(launcher.stdout, 'data'),
    once(launcher, 'close').then(() => {
      throw Error('Local game server failed to bind')
    }),
  ])
  origin = banner.toString().trim().split(' ').pop()
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  records.browser = 'Google Chrome ' + browser.version()
  if (stage === 'all' || stage === 'drive') await drive()
  if (stage === 'all' || stage === 'aerial') await aerial()
  if (stage === 'all' || stage === 'live') await live()
  if (stage === 'all' || stage === 'drive') {
    assert.equal(records.routes.length, 12)
    assert.deepEqual(records.shortcut.checks, [])
  }
  assert.deepEqual([records.errors, records.outside, records.failed], [[], [], []])
  assert.deepEqual(
    records.routes.filter((r) => r.checks.length).map((r) => [r.name, r.checks]),
    [],
  )
  records.passed = true
} catch (error) {
  records.passed = false
  records.issue = String(error)
  throw error
} finally {
  save()
  await browser?.close()
  launcher.kill()
}
