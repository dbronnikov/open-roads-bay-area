import { loadVerges } from './sierraData'
import { loadCorridor, type CorridorMount } from './corridor'
import { classifyHousing } from './multifamily'
import type { ParkingPlan } from './parking'
import type { Lots, Streets } from './map'
import { el } from './hud'
import { prepareCalaveras } from './calaveras'
import { createTerrainStream } from './terrainStream'
import { places } from './places'

const SIERRA_HINT = /sierra|calaveras|ed levin|hillcrest|piedmont|felter|vista/i
const DEFAULT_SPAWN: [number, number] = [-150.18, -89.65]

function resolveQueryPlace(name: string | null): [number, number] | null {
  if (!name) return null
  const q = name.trim().toLowerCase()
  if (!q) return null
  const exact = places.find((p) => p.name.toLowerCase() === q)
  if (exact) return [exact.x, exact.z]
  const partial = places.find(
    (p) => p.name.toLowerCase().includes(q) || (p.aliases?.toLowerCase().includes(q) ?? false),
  )
  return partial ? [partial.x, partial.z] : null
}

function needsEagerSierra(q: URLSearchParams, spawnHint: [number, number] | null): boolean {
  if (q.has('corridor')) return true
  const place = q.get('place')
  if (place && SIERRA_HINT.test(place)) return true
  if (spawnHint && spawnHint[0] > 800) return true
  return false
}

export async function loadCity() {
  const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams()
  const progress = el('loadProgress') as HTMLProgressElement
  const label = el('loadStatus')
  const fractions = new Map<string, number>()
  const weights = { streets: 14, lots: 20, surface: 42, roofs: 12, parking: 5, directory: 2, rail: 5 }
  function update(name: keyof typeof weights, fraction: number) {
    fractions.set(name, weights[name] * fraction)
    const percent = Math.floor(Array.from(fractions.values()).reduce((sum, p) => sum + p, 0))
    // A late response must not overwrite the error announced beside Reload.
    if (progress.hidden || percent === progress.value) return
    progress.value = percent
    label.textContent = 'Loading city  ·  ' + percent + '%'
  }
  async function fetchData(name: keyof typeof weights, ext: string) {
    const r = await fetch('./data/' + name + '.' + ext)
    if (!r.ok || !r.body) throw Error('Could not load ' + name)
    return r
  }
  async function json<T>(name: 'streets' | 'lots' | 'parking' | 'directory' | 'rail'): Promise<T> {
    const data = await (await fetchData(name, 'json')).json()
    update(name, 1)
    return data
  }
  async function binary(name: 'roofs') {
    const r = await fetchData(name, 'bin')
    const bytes = Number(r.headers.get('content-length'))
    let received = 0
    const count = new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
      transform(chunk, controller) {
        received += chunk.byteLength
        if (bytes > 0) update(name, Math.min(0.99, received / bytes))
        controller.enqueue(chunk)
      },
    })
    const stream = r.body!.pipeThrough(count).pipeThrough(new DecompressionStream('gzip'))
    const data = new Uint16Array(await new Response(stream).arrayBuffer())
    update(name, 1)
    return data
  }

  const placeParam = q.get('place')
  const buildingParam = q.get('building')
  const creekParam = q.get('creek')
  const railParam = q.get('rail')
  const knownPlace = resolveQueryPlace(placeParam)
  const eagerSierra = needsEagerSierra(q, knownPlace)

  const streetsPromise = json<Streets>('streets')
  const lotsPromise = json<Lots>('lots')
  const roofsPromise = binary('roofs')
  const parkingPromise = json<ParkingPlan>('parking')
  const directoryPromise = json<NonNullable<Lots['directory']>>('directory')
  const railPromise = json<import('./railTypes').RailData>('rail')

  const getSpawn = async (): Promise<[number, number]> => {
    if (knownPlace) return knownPlace
    if (railParam) {
      if (railParam === 'yard') return [-1745, 420]
      return [-557, 2898]
    }
    if (buildingParam) {
      const lots = await lotsPromise
      const site = lots.buildings.find((b) => b.osmId === Number(buildingParam))
      if (site?.ring.length) {
        let sx = 0
        let sz = 0
        for (const [u, v] of site.ring) {
          sx += u
          sz += v
        }
        return [sx / site.ring.length, sz / site.ring.length]
      }
    }
    if (creekParam) return [-430, 1510]
    return DEFAULT_SPAWN
  }

  const streamPromise = createTerrainStream(getSpawn, (f) => update('surface', f))
  const loadSierra = async (): Promise<CorridorMount> => {
    const [mount] = await Promise.all([loadCorridor('sierra-loop'), loadVerges()])
    return mount
  }
  const sierraPromise = eagerSierra ? loadSierra() : Promise.resolve(null)

  const [streets, lots, stream, roofs, parking, directory, rail, mount] = await Promise.all([
    streetsPromise,
    lotsPromise,
    streamPromise,
    roofsPromise,
    parkingPromise,
    directoryPromise,
    railPromise,
    sierraPromise,
    document.fonts.ready,
  ])

  // Fit Exit 8 only on the runtime copy. The baked graph remains the
  // original OSM projection used by the citywide source audit.
  prepareCalaveras(streets)
  lots.directory = directory
  classifyHousing(lots)
  if (!progress.hidden) label.textContent = 'Preparing streets'
  await new Promise(requestAnimationFrame)
  const grid = stream.grid
  const mergedRoofs = mount ? mount(streets, grid, lots, roofs) : roofs
  return {
    streets,
    lots,
    grid,
    roofs: mergedRoofs,
    parking,
    rail,
    stream,
    corridorLoaded: !!mount,
    loadSierra,
  }
}
