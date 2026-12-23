import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync, mkdirSync, realpathSync, statfsSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { registerHooks } from 'node:module'
import { loadWorld, worldFiles } from './world.mjs'
import { engine } from './tests.mjs'

export const baseSHA = '887be30bfa3511cacf576391e578f1a800938f8a'
export const directory = path => pathToFileURL(realpathSync(path) + '/')
const hash = body => createHash('sha256').update(body).digest('hex')
const hashes = (root, files) => Object.fromEntries([...files].sort().map(path => [path, hash(readFileSync(new URL(path, root)))]))
export const stringify = value => JSON.stringify(value, null, 2) + '\n'
export function save(out, name, body) {
  const folder = resolve(out)
  mkdirSync(folder, { recursive: true })
  const { bavail, bsize } = statfsSync(folder)
  assert(bavail * bsize > 20 * 1024 ** 3 + Buffer.byteLength(body), 'Less than 20 GiB free')
  assert(Buffer.byteLength(body) < 10 * 1024 ** 2, 'Unexpected report size')
  writeFileSync(resolve(folder, name), body)
}

export function verifyBase(base) {
  const git = (...args) => execFileSync('git', ['--no-optional-locks', ...args], { cwd: base, encoding: 'utf8' }).trim()
  assert.equal(realpathSync(git('rev-parse', '--show-toplevel')), realpathSync(base), 'Expected game Git root')
  return git('rev-parse', 'HEAD')
}

export async function session(base) {
  const headSHA = verifyBase(base)
  const sources = new Map()
  // Record every actual runtime TS dependency, including new candidate helpers.
  const hook = registerHooks({
    load(url, context, next) {
      if (url.startsWith('file:') && url.endsWith('.ts')) sources.set(url, hash(readFileSync(new URL(url))))
      return next(url, context)
    },
  })
  const fixture = hashes(base, worldFiles)
  const testFiles = ['measure.mjs', 'tests.mjs', 'world.mjs']
  const lab = hashes(import.meta.url, testFiles)
  const world = await loadWorld(base)
  const localSources = root => Object.fromEntries([...sources].filter(([url]) => url.startsWith(root.href))
    .map(([url, sha]) => [url.slice(root.href.length), sha]).sort(([a], [b]) => a.localeCompare(b)))
  const worldSources = localSources(base)
  const engineSources = root => Object.fromEntries(Object.entries(localSources(root))
    .filter(([path]) => root.href !== base.href || !(path in worldSources)))
  async function run(root, saved, preview = false) {
    const { vehicles, measure } = await engine(root, preview)
    const manifest = { baseSHA: headSHA, node: process.version, lab, fixture, world: worldSources,
      engine: engineSources(root), sim: preview ? 'preview/simV2.ts#SimV2' : 'src/drive.ts#Car', route: world.route }
    if (saved) {
      assert.deepEqual(saved.manifest, manifest, 'Cached v19 source, test or runtime has changed')
      assert.equal(hash(JSON.stringify(saved.rows)), saved.digest, 'Changed v19 result file')
      assert.deepEqual(saved.rows.map(r => r.id + '/' + r.mode), vehicles.flatMap(v => [v.id + '/arcade', v.id + '/sim']))
      return saved
    }
    const rows = []
    for (const spec of vehicles) {
      for (const mode of ['arcade', 'sim']) rows.push(measure(spec, mode, world))
      console.error(spec.id, '·', rows.length + '/' + vehicles.length * 2)
    }
    assert.deepEqual(hashes(root, Object.keys(manifest.engine)), manifest.engine, 'Engine changed while testing')
    assert.deepEqual(hashes(import.meta.url, testFiles), lab, 'Harness changed while testing')
    verifyBase(base)
    return { manifest, rows, digest: hash(JSON.stringify(rows)) }
  }
  return { run, close: () => hook.deregister() }
}
