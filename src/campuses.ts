import type { Batches } from './batch'
import type { Terrain, Lot } from './map'
import type { Flat } from './ground'
import type { Block } from './storefronts'
import { campusBuildings, john, weller } from './campusSites'
import { model } from './campusGeometry'
import { elementary, milpitas } from './campusSchools'
import { parkVictoria, saintJohn } from './campusChurches'

import { beresford } from './stratfordBeresford'
import { greatMall } from './stratfordGreatMall'

// Match only the selected outlines in the baked city. No changes to
// the road graph, underlying roof buffer, parking data or directory.
export function campuses(
  batch: Batches,
  map: Terrain,
  buildings: Lot[],
  roofs: Uint16Array,
  decor: Flat,
  block: Block,
) {
  const lots = new Map(buildings.filter((b) => campusBuildings.has(b.osmId)).map((b) => [b.osmId, b]))
  const site = () => model(batch, map, decor, block)
  const school = site(),
    primary = site(),
    parish = site(),
    baptist = site()
  function add(id: number, build: (m: ReturnType<typeof model>, lot: Lot) => void) {
    const lot = lots.get(id)
    if (!lot) return
    const m = site()
    build(m, lot)
    m.finish()
  }
  add(39041853, beresford)
  add(157809688, greatMall)
  milpitas(school, lots)
  elementary(primary, lots.get(weller)!)
  saintJohn(parish, lots.get(john)!, roofs)
  parkVictoria(baptist, lots, roofs)
  for (const m of [school, primary, parish, baptist]) m.finish()
}
