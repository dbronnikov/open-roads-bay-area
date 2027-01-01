import assert from 'node:assert/strict'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { relative, resolve, sep } from 'node:path'
import { build } from 'esbuild'
import { RULES_VERSION } from '../src/race/ghost.ts'
import bakedCourse from './course.json' with { type: 'json' }

const PROJECT_ID = 'appgprj_6b1d80a347748191ae27cd0a9480441c'
const args = process.argv.slice(2)
const reportIdx = args.indexOf('--report')
let reportPath
if (reportIdx !== -1) {
  reportPath = args[reportIdx + 1]
  assert(reportPath, 'Missing path after --report')
  args.splice(reportIdx, 2)
}
const siteArg = args[0]
assert(siteArg, 'Usage: node leaderboard/stage.mjs <site-dir> [--report <static-files.json>]')
assert.equal(RULES_VERSION, 2, 'Expected RULES_VERSION === 2')
assert.equal(bakedCourse.rulesVersion, RULES_VERSION, 'Rebuild leaderboard/course.json for current RULES_VERSION')

const distSrc = resolve('dist')
const root = resolve(siteArg)
const site = (file) => resolve(root, file)
assert(existsSync(site('.openai/hosting.json')), `Missing ${site('.openai/hosting.json')}`)

const existingManifest = JSON.parse(readFileSync(site('.openai/hosting.json'), 'utf8'))
assert.equal(existingManifest.project_id, PROJECT_ID, `Unexpected project_id: ${existingManifest.project_id}`)
const nextManifest = { project_id: PROJECT_ID, d1: 'DB' }

const indexHtml = readFileSync(resolve(distSrc, 'index.html'), 'utf8')
assert(indexHtml.includes('id="raceWorld"') && indexHtml.includes('id="racePublish"'), 'Missing race board markup in dist/index.html')
assert(existsSync(resolve(distSrc, 'credits.html')), 'Missing dist/credits.html')
const entryMatch = indexHtml.match(/src="\.\/(assets\/index-[^"]+\.js)"/)
assert(entryMatch, 'Missing Vite entry script in dist/index.html')
const entry = entryMatch[1]
assert(readFileSync(resolve(distSrc, entry), 'utf8').includes('/api/racing/v1'), `Entry script ${entry} missing /api/racing/v1`)

const surfaceManifestPath = resolve(distSrc, 'data/surface/manifest.json')
assert(existsSync(surfaceManifestPath), 'Missing dist/data/surface/manifest.json (streamed terrain build required)')
assert(existsSync(resolve(distSrc, 'data/surface/seed.bin')), 'Missing dist/data/surface/seed.bin (streamed terrain build required)')
const surfaceManifest = JSON.parse(readFileSync(surfaceManifestPath, 'utf8'))
assert(surfaceManifest && typeof surfaceManifest === 'object', 'Invalid dist/data/surface/manifest.json')

const worker = await build({
  entryPoints: ['leaderboard/worker.js'],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  loader: { '.html': 'text' },
  write: false,
})
const workerBuf = worker.outputFiles[0].contents
const workerText = Buffer.from(workerBuf).toString('utf8')
assert(workerText.includes('/api/racing/v1'), 'Bundled Worker missing /api/racing/v1')
assert(workerText.includes(bakedCourse.id), `Bundled Worker missing course id ${bakedCourse.id}`)
assert(/RULES_VERSION\s*=\s*2\b/.test(workerText) && /rulesVersion\s*:\s*2\b/.test(workerText), 'Bundled Worker missing RULES_VERSION = 2')

// Stage into a clean dist/client tree and remove any legacy v8 static files at dist/.
const siteDist = site('dist')
const tmpClient = site('.tmp-client-stage')
rmSync(tmpClient, { recursive: true, force: true })
mkdirSync(tmpClient, { recursive: true })
const excludedSurfaceBin = existsSync(resolve(distSrc, 'data/surface.bin'))
cpSync(distSrc, tmpClient, {
  recursive: true,
  filter(src) {
    const rel = relative(distSrc, src).split(sep).join('/')
    if (rel === 'data/surface.bin') return false
    if (rel.endsWith('/.DS_Store') || rel === '.DS_Store') return false
    return true
  },
})
assert(!existsSync(resolve(tmpClient, 'data/surface.bin')), 'data/surface.bin must not be staged in dist/client')
assert(existsSync(resolve(tmpClient, 'data/surface/manifest.json')), 'dist/client/data/surface/manifest.json missing after copy')

// Cloudflare Workers Static Assets edge caching headers.
writeFileSync(
  resolve(tmpClient, '_headers'),
  [
    '/assets/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '',
    '/data/surface/manifest.json',
    '  Cache-Control: no-cache',
    '',
    '/data/surface/*.bin',
    '  Cache-Control: public, max-age=31536000, immutable',
    '',
    '/',
    '  Cache-Control: no-cache',
    '',
    '/index.html',
    '  Cache-Control: no-cache',
    '',
    '/credits.html',
    '  Cache-Control: no-cache',
    '',
  ].join('\n'),
)

mkdirSync(siteDist, { recursive: true })
for (const name of readdirSync(siteDist)) {
  if (name === 'client' || name === 'server' || name === '.openai') continue
  rmSync(resolve(siteDist, name), { recursive: true, force: true })
}
rmSync(site('dist/client'), { recursive: true, force: true })
rmSync(site('dist/server'), { recursive: true, force: true })
rmSync(site('dist/.openai'), { recursive: true, force: true })
rmSync(site('drizzle'), { recursive: true, force: true })

cpSync(tmpClient, site('dist/client'), { recursive: true })
rmSync(tmpClient, { recursive: true, force: true })
mkdirSync(site('dist/server'), { recursive: true })
mkdirSync(site('dist/.openai'), { recursive: true })
writeFileSync(site('.openai/hosting.json'), JSON.stringify(nextManifest, null, 2) + '\n')
cpSync('leaderboard/drizzle', site('drizzle'), { recursive: true })
cpSync(site('.openai/hosting.json'), site('dist/.openai/hosting.json'))
cpSync(site('drizzle'), site('dist/.openai/drizzle'), { recursive: true })
writeFileSync(site('dist/server/index.js'), workerBuf)

let totalBytes = 0
const files = {}
for (const f of readdirSync(site('dist/client'), { recursive: true, withFileTypes: true })) {
  if (!f.isFile()) continue
  const full = resolve(f.parentPath, f.name)
  const rel = relative(site('dist/client'), full).split(sep).join('/')
  totalBytes += statSync(full).size
  if (reportPath) files[rel] = createHash('sha256').update(readFileSync(full)).digest('hex')
}
if (reportPath) {
  mkdirSync(resolve(reportPath, '..'), { recursive: true })
  writeFileSync(resolve(reportPath), JSON.stringify(files, null, 2) + '\n')
}
console.log(
  `Staged ${entry}: ${Object.keys(files).length || readdirSync(site('dist/client'), { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).length} client files`,
  `(${(totalBytes / 1024 / 1024).toFixed(2)} MiB),`,
  `${workerBuf.length} byte Worker (RULES_VERSION=${RULES_VERSION}),`,
  excludedSurfaceBin ? 'excluded monolithic data/surface.bin' : 'no monolithic data/surface.bin present',
)
