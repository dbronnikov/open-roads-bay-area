import { isDeepStrictEqual } from 'node:util'
import { checks } from './tests.mjs'

// Columns on the driver card. Tolerances are absolute changes from v19 Sim.
// A rail distance loss or smaller road margin matters in one direction only.
export const metrics = [
  ['0–60', 's', r => r.straight?.t60, 2, 0.35],
  ['60–0', 'm', r => r.straight?.brakeM, 1, 3],
  ['Turn-in', 'ms', r => r.right?.onsetMs, 0, 50],
  ['Turn', '°', r => r.right?.yaw, 1, 4],
  ['Lift', 'mph', r => r.straight?.lift5, 1, 3],
  ['Rail', 'm', r => r.scrape?.along, 1, 10, 'loss'],
  ['Rail exit', 'm', r => r.scrape?.exit, 2],
  ['Mile error', 'mm', r => r.mile?.[0]?.error * 1000, 1],
  ['Edge', 'm', r => r.sierra?.minEdge, 2, 0.5, 'loss'],
  ['Bay offset', 'cm', r => r.park && Math.max(...r.park.map(p => Math.abs(p.u))) * 100, 1, 10, 'gain'],
]
const other = [
  ['Settling time', 's', r => r.right?.settleS, 2, 0.25, 'gain'],
  ['Lateral acceleration', 'g', r => r.right?.g, 2, 0.12],
  ['Sierra slip', '°', r => r.sierra?.maxSlip, 1, 4, 'gain'],
  ['Sierra time', 's', r => r.sierra?.seconds, 1, 15],
  ['Reverse delay', 'ms', r => r.park?.[0]?.delay * 1000, 0, 50],
]
export const windows = [...metrics, ...other].filter(m => m[4] !== undefined)
export const key = r => r.id + '/' + r.mode

export function judge(base, candidate, artOnly = false) {
  const prior = new Map(base.rows.map(r => [key(r), r]))
  const current = new Map((candidate ?? base).rows.map(r => [key(r), r]))
  const rows = []
  for (const id of new Set([...prior.keys(), ...current.keys()])) {
    const a = prior.get(id), b = current.get(id)
    const holds = [], reviews = []
    if (!b) holds.push('Missing shipped car or mode')
    else {
      holds.push(...checks(b))
      if (b.sierra?.minEdge < 1) reviews.push('Less than 1 m to pavement edge' +
        (b.sierra ? ' at ' + Math.round(b.sierra.worstAt) + ' m' : ''))
      if (b.sierra?.wheelOutTicks > 0) reviews.push('Estimated wheel over edge by ' +
        b.sierra.worstWheelOver.toFixed(2) + ' m at ' + Math.round(b.sierra.wheelAt) + ' m')
      if (!a) reviews.push('New car • local times only')
      else if (candidate) {
        if (a.name !== b.name || a.drive !== b.drive || a.hp !== b.hp) reviews.push('Identity, drive or power changed')
        const fields = [...new Set([...Object.keys(a.tuning), ...Object.keys(b.tuning)])]
          .filter(field => !isDeepStrictEqual(a.tuning[field], b.tuning[field]))
        if (fields.length) (artOnly ? holds : reviews).push('Vehicle settings changed • ' + fields.join(', '))
        if (a.mode === 'arcade' || artOnly) {
          const changed = ['straight', 'left', 'right', 'scrape', 'mile', 'sierra', 'park']
            .filter(test => !isDeepStrictEqual(a[test], b[test]))
          if (changed.length) holds.push((a.mode === 'arcade' ? 'Arcade' : 'Sim') + ' changed • ' + changed.join(', '))
        } else {
          for (const [name, unit, get, places, limit, direction] of windows) {
            const delta = get(b) - get(a)
            const magnitude = direction === 'gain' ? delta : direction === 'loss' ? -delta : Math.abs(delta)
            if (magnitude > limit) reviews.push(name + ' ' + (delta > 0 ? '+' : '') + delta.toFixed(places) + ' ' + unit)
          }
        }
      }
    }
    if (candidate && a) holds.push(...checks(a).map(message => 'v19 • ' + message))
    rows.push({ key: id, status: holds.length ? 'HOLD' : reviews.length ? 'REVIEW' : 'PASS', holds, reviews,
      changed: !isDeepStrictEqual(a, b), added: !a, removed: !b })
  }
  const count = status => rows.filter(r => r.status === status).length
  return { artOnly, pass: count('PASS'), review: count('REVIEW'), hold: count('HOLD'),
    added: rows.filter(r => r.added).length, changed: rows.filter(r => r.changed).length, rows }
}
