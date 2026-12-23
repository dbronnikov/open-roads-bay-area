import { parseArgs } from 'node:util'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { session, directory, save, stringify } from './measure.mjs'
import { judge } from './compare.mjs'
import { scorecard } from './scorecard.mjs'

const { values: opts } = parseArgs({ options: {
  base: { type: 'string' }, candidate: { type: 'string' }, out: { type: 'string' },
  'sim-v2': { type: 'boolean', default: false },
  'art-only': { type: 'boolean', default: false }, cache: { type: 'string' }, help: { type: 'boolean' },
} })
if (opts.help || !opts.base || ((opts['sim-v2'] || opts['art-only']) && !opts.candidate) || (opts['sim-v2'] && opts['art-only'])) {
  console.error('Node 24 • node scripts/handling-lab/run.mjs --base PATH_TO_V19 [--candidate GAME] [--cache baseline.json] [--art-only | --sim-v2] [--out DIR]')
  process.exit(opts.help ? 0 : 2)
}
const base = directory(opts.base)
const job = await session(base)
try {
  const cached = opts.cache && JSON.parse(readFileSync(opts.cache, 'utf8'))
  const a = await job.run(base, cached)
  const b = opts.candidate && await job.run(directory(opts.candidate), undefined, opts['sim-v2'])
  const status = judge(a, b, opts['art-only'])
  if (opts.out) {
    const write = (name, data) => save(opts.out, name, data)
    write('baseline.json', stringify(a))
    if (b) write('candidate.json', stringify(b))
    write('checks.json', stringify(status))
    write('scorecard.html', scorecard(a, b, status))
    console.log(resolve(opts.out, 'scorecard.html'))
  } else console.log(stringify({ baseline: a, candidate: b, checks: status }))
  console.error(status.pass + ' pass · ' + status.review + ' review · ' + status.hold + ' hold')
  for (const r of status.rows) if (r.status !== 'PASS') console.error(r.key, r.status, ...r.holds, ...r.reviews)
  if (status.hold) process.exitCode = 1
} finally {
  job.close()
}
