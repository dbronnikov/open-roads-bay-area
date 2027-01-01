import { digest, driverName } from '../src/race/driver.ts'
import { exportGhost, MAX_FILE_BYTES } from '../src/race/ghost.ts'
import { vehicles } from '../src/vehicles.ts'
import { rulesKey, validate } from './validate.ts'
import indexHTML from '../dist/index.html'
import creditsHTML from '../dist/credits.html'

const path = '/api/racing/v1'
const lifetime = 30 * 86400 * 1000
const common = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Resource-Policy': 'same-origin' }
const reply = (data, status = 200) => Response.json(data, { status, headers: common })
const fail = (status, error) => reply({ error }, status)
const idPattern = /^[a-f0-9-]{36}$/

// D1 batches execute transactionally. Counters apply before decoding a replay,
// including rejected attempts. Bound the number of counter keys per minute.
async function available(db, owner, now) {
  const minute = Math.floor(now / 60000)
  const inc = `INSERT INTO race_writes(bucket, owner, attempts)
    SELECT ?, ?, 1 WHERE COALESCE((SELECT attempts FROM race_writes WHERE bucket = ? AND owner = '*'),0) <= 120
    ON CONFLICT(bucket, owner) DO UPDATE SET attempts = attempts + 1 RETURNING attempts`
  const [, total, user] = await db.batch([
    db.prepare('DELETE FROM race_writes WHERE bucket < ?').bind(minute - 1),
    db.prepare(inc).bind(minute, '*', minute),
    db.prepare(inc).bind(minute, owner, minute),
  ])
  return total.results[0]?.attempts <= 120 && user.results[0]?.attempts <= 8
}

async function readRun(request) {
  if (!request.body || Number(request.headers.get('content-length')) > MAX_FILE_BYTES) return
  const reader = request.body.getReader()
  let size = 0
  const chunks = []
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > MAX_FILE_BYTES) {
      await reader.cancel()
      return
    }
    chunks.push(value)
  }
  return new Blob(chunks, { type: 'application/json' })
}

async function endpoint(request, url, db) {
  const origin = request.headers.get('origin')
  if ((origin && origin !== url.origin) || request.headers.get('sec-fetch-site') === 'cross-site')
    return fail(403, 'Use the in-game board.')
  const key = request.headers.get('x-mah-driver') || ''
  if (key && !/^[a-f0-9]{64}$/.test(key)) return fail(400, 'Invalid driver key.')
  const owner = key ? await digest('owner/' + key) : ''
  const q = url.searchParams, mode = q.get('handling')
  if (!['arcade', 'sim'].includes(mode)) return fail(400, 'Choose Arcade or Sim.')
  const { segmentId, courseVersion, rulesVersion } = rulesKey
  const race = [segmentId, courseVersion, rulesVersion, mode].join('/')
  if (q.get('race') !== race) return fail(409, 'Course or rules changed. Reload the game.')
  const now = Date.now(), cutoff = now - lifetime
  const id = url.pathname.slice(path.length + 1)
  if (url.pathname !== path && !idPattern.test(id)) return fail(404, 'Unknown race.')
  if (request.method === 'GET' && id) {
    const saved = await db.prepare(`SELECT g.replay FROM race_ghosts g JOIN race_scores s ON g.id = s.id
      WHERE s.id = ? AND s.race = ? AND s.shared = 1 AND s.posted > ?`).bind(id, race, cutoff).first('replay')
    if (!saved) return fail(404, 'Ghost unavailable. Refresh the board.')
    return new Response(new Uint8Array(saved), { headers: { ...common, 'Content-Type': 'application/json' } })
  }
  if (request.method === 'GET') {
    const car = q.get('car') || ''
    if (car && !vehicles.some(v => v.id === car)) return fail(400, 'Unknown car.')
    const args = car ? [owner, race, cutoff, car] : [owner, race, cutoff]
    // Include the owner's ranks even below the first 50 so removal never
    // depends on how many other drivers have posted since.
    const { results } = await db.prepare(`WITH ranked AS (
      SELECT id, car AS carId, elapsed AS timeMs, driver, shared, owner = ? AS mine,
        row_number() OVER (ORDER BY elapsed, posted, id) AS place
      FROM race_scores WHERE race = ? AND posted > ? ${car ? 'AND car = ?' : ''}
    ) SELECT * FROM ranked WHERE place <= 50 OR mine = 1 ORDER BY place`).bind(...args).all()
    return reply({ race, scores: results, verified: false })
  }
  if (!owner) return fail(401, 'This browser needs a driver key.')
  if (request.method === 'DELETE' && id) {
    const deleted = await db.prepare('DELETE FROM race_scores WHERE id = ? AND owner = ? AND race = ? RETURNING id')
      .bind(id, owner, race).first()
    return deleted ? reply({ removed: true }) : fail(404, 'Post unavailable to this driver.')
  }
  if (request.method !== 'POST' || id) return fail(405, 'Unsupported operation.')
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json')
    return fail(415, 'Expected a recorded run.')
  const shared = q.get('ghost') === '1' ? 1 : 0
  if (!(await available(db, owner, now))) return fail(429, 'Too many posts. Try again in a minute.')
  const file = await readRun(request)
  if (!file) return fail(413, 'Run exceeds 160 KB.')
  let run
  try { run = await validate(file, mode) }
  catch { return fail(422, 'This run failed the course or timing checks.') }
  const { carId, timeMs } = run.score
  const row = crypto.randomUUID(), driver = await driverName(key), hash = await digest(run.track)
  // The WHERE checks run under the same write lock as replacement. A faster
  // post replaces exactly this browser's car record and cascades the old ghost.
  const statements = [
    db.prepare('DELETE FROM race_scores WHERE posted <= ?').bind(cutoff),
    db.prepare(`INSERT OR REPLACE INTO race_scores (id,race,car,elapsed,posted,driver,owner,digest,shared)
      SELECT ?,?,?,?,?,?,?,?,?
      WHERE NOT EXISTS (SELECT 1 FROM race_scores WHERE digest = ?)
        AND NOT EXISTS (SELECT 1 FROM race_scores WHERE race = ? AND car = ? AND owner = ? AND elapsed <= ?)
        AND ((SELECT count(*) FROM race_scores) < 2000
          OR EXISTS (SELECT 1 FROM race_scores WHERE race = ? AND car = ? AND owner = ?))
      RETURNING id`).bind(row, race, carId, timeMs, now, driver, owner, hash, shared,
        hash, race, carId, owner, timeMs, race, carId, owner),
  ]
  if (shared) {
    statements.push(db.prepare('INSERT INTO race_ghosts(id, replay) SELECT id, ? FROM race_scores WHERE id = ?')
      .bind(await exportGhost(run).arrayBuffer(), row))
  }
  const [, saved] = await db.batch(statements)
  if (!saved.results.length) {
    const best = await db.prepare('SELECT elapsed FROM race_scores WHERE race = ? AND car = ? AND owner = ?')
      .bind(race, carId, owner).first()
    if (best && best.elapsed <= timeMs) return fail(409, 'You already have this time or a faster one for this car.')
    const duplicate = await db.prepare('SELECT id FROM race_scores WHERE digest = ?').bind(hash).first()
    return duplicate ? fail(409, 'That replay has already been posted.') : fail(503, 'Board full. Try again later.')
  }
  return reply({ id: row, driver }, 201)
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (url.pathname === path || url.pathname.startsWith(path + '/')) {
      try { return await endpoint(request, url, env.DB) }
      catch { return fail(503, 'Public board unavailable. Try again later.') }
    }
    // Preserve both navigation URLs if the host routes HTML through the
    // Worker. The game assets are ordinary files in dist/client.
    if (['/', '/index.html', '/credits', '/credits.html'].includes(url.pathname)) {
      return new Response(url.pathname.startsWith('/credits') ? creditsHTML : indexHTML,
        { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' } })
    }
    if (!env.ASSETS) return new Response('Not found', { status: 404 })
    const response = await env.ASSETS.fetch(request)
    if (!response.ok) return response
    let cacheControl
    if (url.pathname.startsWith('/assets/')) cacheControl = 'public, max-age=31536000, immutable'
    else if (url.pathname === '/data/surface/manifest.json') cacheControl = 'no-cache'
    else if (/^\/data\/surface\/[^/]+\.bin$/.test(url.pathname))
      cacheControl = url.searchParams.has('v') ? 'public, max-age=31536000, immutable' : 'public, max-age=86400'
    if (!cacheControl) return response
    const headers = new Headers(response.headers)
    headers.set('Cache-Control', cacheControl)
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
  },
}
