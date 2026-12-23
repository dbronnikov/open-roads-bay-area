import { type Terrain, bucket, put } from './map.ts'
import type { TrafficControl } from './controls.ts'
import hardware from './generated/roadHardware.json' with { type: 'json' }
import sites from './generated/meterSites.json' with { type: 'json' }

export const meters = sites
export const assets = hardware
// Only the generated survey can issue displayable objects. A copied game
// rule, a new speed limit or a plausible looking loose object cannot.
const originals = new Set(
  hardware.faces.filter(
    (f) =>
      Number.isSafeInteger(f.id) &&
      f.id !== 0 &&
      Number.isFinite(f.x) && Number.isFinite(f.z) &&
      f.face >= 0 && f.face < 360 &&
      !!f.legend &&
      !!f.asOf &&
      ['city', 'osm', 'kartaview'].includes(f.source) &&
      (f.source !== 'osm' || f.code === 'R2-1') &&
      Number.isFinite(f.face) &&
      f.size.length === 2 &&
      f.size.every((n) => n > 0),
  ),
)
// Freeze the issued points and the input arrays so another part of the
// game cannot add hardware or change its location after the audit.
for (const row of [...hardware.ordinary, ...hardware.lights]) Object.freeze(row)
for (const site of sites) {
  for (const point of [site.bar, site.left, site.right]) if (point) Object.freeze(point)
  Object.freeze(site)
}
Object.freeze(sites)
Object.freeze(hardware.ordinary)
Object.freeze(hardware.lights)
Object.freeze(hardware.faces)
Object.freeze(hardware)
for (const f of originals) {
  Object.freeze(f.size)
  Object.freeze(f)
}
const issuedHeads = new WeakSet<TrafficControl>()
export const eligibleHead = (c: TrafficControl) => issuedHeads.has(c)
export const eligible = (item: (typeof hardware.faces)[number]) => originals.has(item)
export type SurveyFace = (typeof hardware.faces)[number]
type District = { faces: SurveyFace[]; lights: number[][]; heads: TrafficControl[] }
const installed = new WeakMap<Terrain, Map<number, District>>()
export function survey(map: Terrain) {
  const cached = installed.get(map)
  if (cached) return cached
  const bins = new Map<number, District>()
  function district(x: number, z: number) {
    const key = bucket(x, z)
    if (!bins.has(key)) bins.set(key, { faces: [], lights: [], heads: [] })
    return bins.get(key)!
  }
  function addHead(c: TrafficControl) {
    issuedHeads.add(c)
    district(c.x, c.z).heads.push(c)
  }
  for (const f of hardware.faces) if (eligible(f)) district(f.x, f.z).faces.push(f)
  for (const light of hardware.lights) district(light[1], light[2]).lights.push(light)
  // Preserve source controls for routing, right of way and diagnostics. The tile index
  // drives road paint. Hardware has its own index and requires installation evidence.
  const controls = map.data.controls ?? []
  const stops = hardware.faces.filter((f) => eligible(f) && f.code === 'R1-1')
  map.controlTiles.clear()
  function paint(c: TrafficControl) {
    put(map.controlTiles, bucket(c.x, c.z), c)
  }
  for (const c of controls) {
    if (c.meter || c.group === 3982999679) continue
    if (c.kind === 'stop') {
      const match = stops.find(
        (f) =>
          Math.cos(c.heading - ((f.face + 180) * Math.PI) / 180) > 0.9 &&
          Math.hypot(f.x - c.x, f.z - c.z) < 12,
      )
      // Keep the existing crossing, even when a STOP post isn't documented.
      paint({ ...c, asset: match?.id })
    } else paint(c)
  }
  for (const pole of hardware.ordinary) {
    const c = controls.find(
      (c) =>
        c.kind === 'signal' &&
        !c.meter &&
        c.node === pole.node &&
        c.from === pole.from &&
        c.group === pole.group,
    )
    if (!c) continue
    addHead({ ...c, x: pole.x, z: pole.z, reach: pole.reach, asset: pole.id })
  }
  // These replace the old OSM branch meters and cloverMeters() once. The two
  // Calaveras bars and bases are the geometry pass's own measurements.
  for (const site of sites) {
    let line = true
    for (const [i, p] of [site.left, site.right].entries()) {
      if (!p) continue
      const c: TrafficControl = {
        kind: 'signal',
        meter: true,
        asset: site.key,
        collector: site.mount === 'gantry' ? 'gantry' : 'post',
        node: site.key,
        from: i,
        group: site.key,
        phase: 0,
        source: 'aerial',
        lanes: site.lanes,
        meterLane: i === 0 ? 0 : site.lanes - 1,
        heading: (site.bearing * Math.PI) / 180,
        reach: site.reach ?? 0,
        x: p[0],
        z: p[1],
        inactive: !site.enabled,
        bar: line && site.bar ? [site.bar[0], site.bar[1], site.bar[2]] : undefined,
      }
      line = false
      if (c.bar) paint(c)
      addHead(c)
    }
  }
  installed.set(map, bins)
  return bins
}
