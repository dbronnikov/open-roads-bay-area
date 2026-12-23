// Consume only R1-1 assets from the signs audit. Recheck each point against
// the original City export and this build's geometry before admitting it.
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Terrain } from '../src/map.ts'
import { prepareCalaveras } from '../src/calaveras.ts'
import assert from 'node:assert/strict'
const json = file => JSON.parse(readFileSync(file))
const city = new Map(json(process.argv[2]).map(r => [r.attributes.OBJECTID, r]))
const audit = json(process.argv[3])
const streets = json('public/data/streets.json')
const raw = gunzipSync(readFileSync('public/data/surface.bin'))
const grid = new Uint16Array(raw.buffer, raw.byteOffset, raw.byteLength/2)
for (let i=1;i<grid.length;i++) grid[i]+=grid[i-1]
prepareCalaveras(streets)
const map = new Terrain(streets,grid,json('public/data/parking.json'))
const stops = streets.controls.filter(c => c.kind === 'stop')
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z)
const records = []
for (const sign of audit.signs) {
  if (sign.source !== 'city' || sign.code !== 'R1-1' || sign.legend !== 'STOP') continue
  const asset = city.get(sign.id)
  const a = asset?.attributes
  if (a?.SIGNSTYLE !== 'Stop' || a.SIGNTYPE !== 'Reg' || !a.FACING || a.CONST_TYPE !== '2" Round Pole') continue
  const {x:lon, y:lat} = asset.geometry
  const x = +((lon - streets.origin[0]) * streets.mx).toFixed(2)
  const z = +((streets.origin[1] - lat) * streets.mz).toFixed(2)
  assert.equal(x,sign.x)
  assert.equal(z,sign.z)
  if (map.closest(x,z).margin < 0.35 || map.parking?.contains(x,z)) continue
  const matches = stops.filter(c => distance(c,sign)<=5 &&
    Math.cos(c.heading - sign.face*Math.PI/180)<-0.92)
  if (matches.length !== 1) continue
  const {node, from} = matches[0]
  if (records.some(p=>p.node===node && p.from===from || distance(p,sign)<1)) continue
  records.push({asset:a.OBJECTID, code:sign.code, x, z, face:sign.face, node, from})
}
console.log('Confirmed city STOP points matched to unique approaches', records.length)
assert(records.length>0)
writeFileSync('src/generated/physicalStops.json',JSON.stringify(records)+'\n')
writeFileSync('public/data/physical-stops.manifest.json',JSON.stringify({
  source:audit.sources.city, attribution:'City of Milpitas, Traffic Signs view', asOf:audit.asOf,
  note:'Only regulatory Stop assets on round poles, outside driveable surfaces, with one matching approach within five metres. Coordinates use the game projection. Face angle is approximate, clockwise from north. Sizes are illustrative. No inferred plaques.',
  records
},null,2)+'\n')
