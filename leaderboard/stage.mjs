import assert from 'node:assert/strict'
import { cpSync, mkdirSync, readFileSync, writeFileSync, readdirSync, existsSync, renameSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { build } from 'esbuild'

const root = resolve(process.argv[2])
const site = (file) => resolve(root, file)
const manifest = JSON.parse(readFileSync(site('.openai/hosting.json')))
assert.equal(manifest.project_id, 'appgprj_6b1d80a347748191ae27cd0a9480441c')
assert.equal(manifest.d1, 'DB')
assert(!('static' in manifest))
const index = readFileSync('dist/index.html', 'utf8')
assert(index.includes('id="raceWorld"') && index.includes('id="racePublish"'))
const entry = index.match(/src="\.\/(assets\/index-[^"]+\.js)"/)[1]
assert(readFileSync('dist/' + entry, 'utf8').includes('/api/racing/v1'))
assert(existsSync('dist/data/surface.bin'))
const worker = await build({
  entryPoints: ['leaderboard/worker.js'], bundle:true, format:'esm',
  platform:'browser', target:'es2022', loader:{'.html':'text'}, write:false,
})
mkdirSync(site('dist/server'),{recursive:true})
mkdirSync(site('dist/.openai'),{recursive:true})
if (existsSync(site('dist/client'))) {
  // Only move a previous generated client tree in this release's disposable checkout.
  assert(existsSync(site('dist/client/index.html')))
  renameSync(site('dist/client'), resolve('../previous/client-' + Date.now()))
}
cpSync('dist', site('dist/client'), {recursive:true})
cpSync('leaderboard/drizzle', site('drizzle'), {recursive:true})
cpSync(site('.openai/hosting.json'),site('dist/.openai/hosting.json'))
cpSync(site('drizzle'),site('dist/.openai/drizzle'),{recursive:true})
writeFileSync(site('dist/server/index.js'),worker.outputFiles[0].contents)
const files = {}
for (const f of readdirSync('dist',{recursive:true,withFileTypes:true})) {
  if (!f.isFile()) continue
  const filepath = f.parentPath.slice(4).replace(/^\//,'')
  const name = (filepath ? filepath+'/' : '') + f.name
  files[name]=createHash('sha256').update(readFileSync('dist/'+name)).digest('hex')
}
writeFileSync('../verification/static-files.json',JSON.stringify(files,null,2))
console.log(entry, Object.keys(files).length, 'files', worker.outputFiles[0].contents.length, 'byte Worker')
