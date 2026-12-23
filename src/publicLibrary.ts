import type { Batches } from './batch'
import type { Terrain } from './map'
import type { Flat } from './ground'
import type { Block } from './storefronts'
import { libraryModel } from './libraryModel'
import { librarySchool } from './librarySchool'
import { libraryRoof } from './libraryRoof'
import { libraryWings } from './libraryWings'
import { libraryPlaza } from './libraryPlaza'
import { libraryGarage } from './libraryGarage'

export function publicLibrary(batch: Batches, map: Terrain, decor: Flat, block: Block) {
  const m = libraryModel(batch, map, block)
  librarySchool(m)
  libraryRoof(m)
  libraryWings(m)
  libraryPlaza(m, decor)
  libraryGarage(batch, map, decor, block)
  m.paving.build()
  m.stone.build()
  m.glass.build()
}
