import { Batches } from './batch'
import type { Flat } from './ground'
import type { Lots, Terrain } from './map'
import type { Block } from './storefronts'
import { townBank } from './townBank'
import { townRestaurant } from './townRestaurant'
export { restaurantPalm } from './townRestaurant'

// Keep each small site in one existing scenery cell. Sharing City Hall's
// box instance list stretches its culling sphere across the restaurant,
// pulling thousands of unrelated parts into the westbound view.
function site(core: Batches, x: number, z: number) {
  const cell = core.cell(x, z)
  class Site extends Batches {
    override cell() {
      return cell
    }
    override put(form: string, color: string) {
      const key = 'town.' + form
      if (!this.parts.has(key)) this.parts.set(key, this.parts.get(form)!)
      super.put(key, color)
    }
  }
  return new Site(core)
}

export function townFrontages(batch: Batches, map: Terrain, lots: Lots, decor: Flat, block: Block) {
  townBank(site(batch, -1397, 322), map, lots, decor, block)
  townRestaurant(site(batch, -1160.89, 269.72), map, lots, decor, block)
}
