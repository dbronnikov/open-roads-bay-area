import { loadVerges } from './sierraData'
import { loadCorridor } from './corridor'
import { classifyHousing } from './multifamily'
import type { ParkingPlan } from './parking'
import type { Lots, Streets } from './map'
import { el } from './hud'
import { prepareCalaveras } from './calaveras'

export async function loadCity() {
  const progress = el('loadProgress') as HTMLProgressElement
  const label = el('loadStatus')
  const fractions = new Map<string, number>()
  const weights = { streets: 12, lots: 18, surface: 50, roofs: 10, parking: 4, directory: 2, rail: 4 }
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
  async function binary(name: 'surface' | 'roofs') {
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
  const [streets, lots, grid, roofs, parking, directory, rail, mount] = await Promise.all([
    json<Streets>('streets'),
    json<Lots>('lots'),
    binary('surface'),
    binary('roofs'),
    json<ParkingPlan>('parking'),
    json<NonNullable<Lots['directory']>>('directory'),
    json<import('./railTypes').RailData>('rail'),
    loadCorridor('sierra-loop'),
    loadVerges(),
    document.fonts.ready,
  ])
  // Fit Exit 8 only on the runtime copy. The baked graph remains the
  // original OSM projection used by the citywide source audit.
  prepareCalaveras(streets)
  lots.directory = directory
  classifyHousing(lots)
  if (!progress.hidden) label.textContent = 'Preparing streets'
  await new Promise(requestAnimationFrame)
  for (let i = 1; i < grid.length; i++) grid[i] += grid[i - 1]
  return { streets, lots, grid, roofs: mount(streets, grid, lots, roofs), parking, rail }
}
