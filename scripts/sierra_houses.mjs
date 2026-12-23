// Run with Node 24 from the preview. Reuse the game's exact setback,
// fallback mesh and binary encoding without touching the city bake.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { architecture } from './architecture.mjs'
import { decodeRoof } from '../src/roof.ts'

const root = resolve(import.meta.dirname, '..')
const input = resolve(root, '../inputs/roads')
const base = resolve(root, 'public/data')
const out = resolve(base, 'regions')
const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const { region, sha256, attribution } = read(resolve(input, 'manifest.json'))
assert.equal(region, 'sierra-loop')
function features(file) {
  const path = resolve(input, file)
  assert.equal(createHash('sha256').update(readFileSync(path)).digest('hex'), sha256[file])
  const layer = read(path)
  assert.equal(layer.region, region)
  return layer.features
}
const streets = read(resolve(base, 'streets.json'))
const grid = new Uint16Array(gunzipSync(readFileSync(resolve(base, 'surface.bin'))).buffer)
for (let i = 1; i < grid.length; i++) grid[i] += grid[i - 1]
const { origin: [lon, lat], mx, mz, bounds, points, profiles } = streets
const { x, z, size, nx, nz, step } = bounds
assert.equal(grid.length, (nx * size / step + 1) * (nz * size / step + 1))
const round = (v) => Math.round(v * 100) / 100
const project = ([u, v]) => [round((u - lon) * mx), round((lat - v) * mz)]
const existing = new Set(read(resolve(base, 'lots.json')).buildings.map(b => b.osmId))
const buildings = features('buildings.geojson').map(({ properties, geometry }) => {
  const { id: osmId, tags, levels, height } = properties
  assert(!existing.has(osmId))
  existing.add(osmId)
  assert.equal(geometry.type, 'Polygon')
  assert.equal(geometry.coordinates.length, 1)
  const [outline] = geometry.coordinates
  assert.deepEqual(outline[0], outline.at(-1))
  const ring = outline.slice(0, -1).map(project)
  assert(ring.every(([u,v]) => x < u && u < x + nx*size && z < v && v < z + nz*size))
  return { osmId, type: tags.building, levels, height, ring }
})

// Build a temporary road index solely for setbacks. Account for both sides
// of each median even when only the northbound route is in use.
const added = new Set()
for (const file of ['route.geojson', 'piedmont-south.geojson']) {
  for (const {properties: {id: way, tags}, geometry} of features(file)) {
    if (added.has(way) || !['Sierra Road', 'Piedmont Road'].includes(tags.name)) continue
    added.add(way)
    const chain = geometry.coordinates.map(p => points.push([...project(p), 0]) - 1)
    const dir = tags.oneway === 'yes'
    const width = dir ? Math.max(5.3, Number(tags.lanes || 1) * 3.15 + 1)
                      : tags.name === 'Piedmont Road' ? 13.4 : 12.6
    profiles.push({ way, name: tags.name, width, dir, chain })
  }
}

// architecture() uses project-relative read and output paths. Give it a
// disposable working directory with copies of only the files it consumes.
function bake() {
  const cwd = process.cwd()
  const scratch = mkdtempSync(resolve(input, '.architecture-'))
  try {
    process.chdir(scratch)
    for (const dir of ['src/generated', 'data', 'public/data']) mkdirSync(dir, {recursive:true})
    for (const key of ['lidar', 'roof-shapes', 'roof-colors', 'canopy']) {
      const manifest = 'data/' + key + '-manifest.json'
      copyFileSync(resolve(root, manifest), manifest)
      if (key === 'canopy') continue
      const source = 'src/generated/' + key + '.json'
      copyFileSync(resolve(root, source), source)
    }
    const summary = architecture(buildings, streets, grid)
    return { encoded:readFileSync('public/data/roofs.bin'), summary }
  } finally {
    process.chdir(cwd)
    rmSync(scratch, {recursive:true})
  }
}

const { encoded, summary } = bake()
const roofs = new Uint16Array(gunzipSync(encoded).buffer)
let offset = 0
for (const b of buildings) {
  assert.equal(b.fallback, offset)
  assert(Number.isFinite(b.base))
  const {perimeter, points, indices} = decodeRoof(b, roofs)
  assert(perimeter >= 3 && points.length >= perimeter && indices.length >= 3)
  assert(points.every(p => p.every(Number.isFinite) && p[1] > b.base))
  assert(indices.every(i => i < points.length))
  offset += 3 + 3 * points.length + indices.length
}
assert.equal(offset, roofs.length)
const layer = {
  region, attribution, buildings, roofWords: roofs.length,
  source: sha256['buildings.geojson'],
  modeled: summary.modeled, adjusted: summary.adjusted,
  taggedHeights: buildings.filter(b => b.height !== undefined).length,
  method: 'OSM building exteriors and tagged heights where available. Procedural roofs. Bases use the median corner height of the city terrain. Roof offsets are local 16-bit word indices.',
}
mkdirSync(out, {recursive:true})
writeFileSync(resolve(out, region + '.houses.json'), JSON.stringify(layer))
writeFileSync(resolve(out, region + '.roofs.bin'), encoded)
console.log(region, summary.modeled, 'buildings,', summary.adjusted, 'setbacks,', roofs.length, 'roof words')
