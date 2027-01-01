import type { Batches } from './batch'
import type { Merchant } from './commerce'
import type { Flat } from './ground'
import type { Lots, Terrain } from './map'
import type { Block } from './storefronts'

// Shared registry populated by core landmark models (observedSites,
// townBank, townRestaurant, dixonRestaurant) before storefront infill runs.
export const modeledSuites = new WeakSet<Merchant>()

export type RegionBounds = readonly [minX: number, minZ: number, maxX: number, maxZ: number]

export function distToBounds(x: number, z: number, [minX, minZ, maxX, maxZ]: RegionBounds) {
  const dx = x < minX ? minX - x : x > maxX ? x - maxX : 0
  const dz = z < minZ ? minZ - z : z > maxZ ? z - maxZ : 0
  return Math.hypot(dx, dz)
}

export function cellIntersectsBounds(key: number, stride: number, [minX, minZ, maxX, maxZ]: RegionBounds, pad = 20) {
  const half = stride / 2
  const i = ((((key + half) % stride) + stride) % stride) - half
  const j = (key - i) / stride
  const x0 = i * 192 - pad
  const z0 = j * 192 - pad
  return x0 <= maxX && x0 + 192 + pad * 2 >= minX && z0 <= maxZ && z0 + 192 + pad * 2 >= minZ
}

export interface CoreBuildArgs {
  scene: import('three').Scene
  map: Terrain
  lots: Lots
  roofs: Uint16Array
  batch: Batches
  decor: Flat
  block: Block
}

export type BuildingsMod = {
  architecture: typeof import('./houses').buildings
  storefronts: typeof import('./shopfronts').storefronts
  southMain: typeof import('./southMain').southMain
  mainStreetAprons: typeof import('./southMain').mainStreetAprons
  freewayPlan: typeof import('./freeway').freewayPlan
  roadPanel: typeof import('./roadPanels').roadPanel
}

export type CentralStreetsMod = {
  canton: typeof import('./streetscape/canton').canton
  onCanton: typeof import('./streetscape/canton').onCanton
  replaced: typeof import('./streetscape/canton').replaced
  ashland: typeof import('./streetscape/ashland').ashland
  ashlandFront: typeof import('./streetscape/ashland').ashlandFront
  gadsdenShaft: typeof import('./streetscape/gadsden').gadsdenShaft
  gadsdenVerge: typeof import('./streetscape/gadsden').gadsdenVerge
  berryessaInlet: typeof import('./berryessaInlet').berryessaInlet
  inletTree: typeof import('./berryessaInlet').inletTree
}

export type NorthSuburbsMod = {
  jacklinWalk: typeof import('./streetscape/jacklinWalk').jacklinWalk
  stemelBend: typeof import('./streetscape/stemelBend').stemelBend
  evans: typeof import('./streetscape/evans').evans
  evansDuplicate: typeof import('./streetscape/evans').evansDuplicate
  kennedy: typeof import('./streetscape/kennedy').kennedy
  kennedyCrown: typeof import('./streetscape/kennedy').kennedyCrown
}

export type SouthTransitMod = {
  berryessa: typeof import('./berryessa').berryessa
  montagueCreek: typeof import('./montagueCreek').montagueCreek
  montagueVerge: typeof import('./montagueCreek').montagueVerge
  piper: typeof import('./streetscape/piper').piper
  piperCell: typeof import('./streetscape/piper').piperCell
  piperTree: typeof import('./streetscape/piper').piperTree
  olympicWalk: typeof import('./streetscape/olympicWalk').olympicWalk
  olympicCrown: typeof import('./streetscape/olympicWalk').olympicCrown
  dempsey: typeof import('./streetscape/dempsey').dempsey
  dempseyLowPlant: typeof import('./streetscape/dempsey').dempseyLowPlant
  playerBayModel: typeof import('./playerBayModel').playerBayModel
}

export type WestI880Mod = {
  coyoteBank: typeof import('./coyoteBank').coyoteBank
  hammond: typeof import('./hammond').hammond
  hammondVerge: typeof import('./hammond').hammondVerge
  starlite: typeof import('./starlite').starlite
  southAbel: typeof import('./streetscape/southAbel').southAbel
  abelRoot: typeof import('./streetscape/southAbel').abelRoot
  pines: typeof import('./streetscape/pines').pines
  pinesFront: typeof import('./streetscape/pinesTrees').pinesFront
  serraWalk: typeof import('./streetscape/serraWalk').serraWalk
}

export type WestNorthwestMod = {
  dixonLanding: typeof import('./dixon').dixonLanding
  milmontDetails: typeof import('./milmontBridge').milmontDetails
  curtner: typeof import('./streetscape/curtner').curtner
  curtnerApron: typeof import('./streetscape/curtner').curtnerApron
  curtnerVerge: typeof import('./streetscape/curtner').curtnerVerge
  sunnyhills: typeof import('./streetscape/sunnyhills').sunnyhills
}

export type EastSierraMod = {
  pinard: typeof import('./pinard').pinard
  landessEast: typeof import('./landessEast').landessEast
  landessCrown: typeof import('./landessEast').landessCrown
  yosemite: typeof import('./streetscape/yosemite').yosemite
  yosemiteDuplicate: typeof import('./streetscape/yosemite').yosemiteDuplicate
  yosemiteExtension: typeof import('./streetscape/yosemiteLights').yosemiteExtension
  yosemiteLight: typeof import('./streetscape/yosemiteLights').yosemiteLight
}

export type SierraFoothillsMod = {
  sierraVerges: typeof import('./sierraVerges').sierraVerges
  felterRidge: typeof import('./felterRidge').felterRidge
  riseRoad: typeof import('./riseRoad').riseRoad
  lowerSierra: typeof import('./lowerSierra').lowerSierra
  piedmont: typeof import('./piedmont').piedmont
}

export type CoreLibraryMod = {
  publicLibrary: typeof import('./publicLibrary').publicLibrary
  onMainWalk: typeof import('./streetscape/mainWalk').onMainWalk
  mainLight: typeof import('./streetscape/mainLights').mainLight
  northMain: typeof import('./streetscape/northMain').northMain
}

export type CoreLandmarksMod = {
  landmarks: typeof import('./landmarks').landmarks
  mallBoards: typeof import('./mallBoards').mallBoards
  townFrontages: typeof import('./townFrontages').townFrontages
  restaurantPalm: typeof import('./townFrontages').restaurantPalm
  observedSites: typeof import('./observedSites').observedSites
  campuses: typeof import('./campuses').campuses
  corners: typeof import('./corners').corners
  retail: typeof import('./retail').retail
  fuel: typeof import('./fuel').fuel
}

export type DistrictId =
  | 'core-buildings'
  | 'core-landmarks'
  | 'core-library'
  | 'central-streets'
  | 'north-suburbs'
  | 'south-transit'
  | 'west-i880'
  | 'west-northwest'
  | 'east-sierra'
  | 'sierra-foothills'

export type DistrictModules = {
  'core-buildings'?: BuildingsMod
  'core-landmarks'?: CoreLandmarksMod
  'core-library'?: CoreLibraryMod
  'central-streets'?: CentralStreetsMod
  'north-suburbs'?: NorthSuburbsMod
  'south-transit'?: SouthTransitMod
  'west-i880'?: WestI880Mod
  'west-northwest'?: WestNorthwestMod
  'east-sierra'?: EastSierraMod
  'sierra-foothills'?: SierraFoothillsMod
}

export type DistrictEntry = {
  id: DistrictId
  // null bounds = always needed (e.g. cell buildings / shared landmarks)
  bounds: RegionBounds | null
  // Optional corridor gate (sierra-loop only)
  corridor?: string
}

export const DISTRICT_REGISTRY: readonly DistrictEntry[] = [
  { id: 'core-buildings', bounds: null },
  { id: 'core-landmarks', bounds: null },
  { id: 'central-streets', bounds: [-1600, -350, 1250, 450] },
  { id: 'core-library', bounds: [-2200, 100, -1850, 550] },
  { id: 'north-suburbs', bounds: [-1350, -1450, 1050, -350] },
  { id: 'south-transit', bounds: [-950, 1000, 1100, 3100] },
  { id: 'west-i880', bounds: [-3700, 400, -1500, 3000] },
  { id: 'west-northwest', bounds: [-3600, -3200, -1950, -300] },
  { id: 'east-sierra', bounds: [725, -2000, 5500, 2500] },
  { id: 'sierra-foothills', bounds: [780, -2500, 5500, 2500], corridor: 'sierra-loop' },
]

// Default async prefetch margin beyond visible cell radius.
export const PREFETCH_MARGIN = 900
export const STARTUP_PRELOAD_MARGIN = 750

const loaded: DistrictModules = {}
const inflight = new Map<DistrictId, Promise<void>>()

async function fetchDistrict(id: DistrictId): Promise<void> {
  switch (id) {
    case 'core-buildings': {
      const [h, sf, sm, fw, rp] = await Promise.all([
        import('./houses'),
        import('./shopfronts'),
        import('./southMain'),
        import('./freeway'),
        import('./roadPanels'),
      ])
      loaded['core-buildings'] = {
        architecture: h.buildings,
        storefronts: sf.storefronts,
        southMain: sm.southMain,
        mainStreetAprons: sm.mainStreetAprons,
        freewayPlan: fw.freewayPlan,
        roadPanel: rp.roadPanel,
      }
      break
    }
    case 'core-landmarks': {
      const [lm, mb, tf, os, cp, cn, rt, fl] = await Promise.all([
        import('./landmarks'),
        import('./mallBoards'),
        import('./townFrontages'),
        import('./observedSites'),
        import('./campuses'),
        import('./corners'),
        import('./retail'),
        import('./fuel'),
      ])
      loaded['core-landmarks'] = {
        landmarks: lm.landmarks,
        mallBoards: mb.mallBoards,
        townFrontages: tf.townFrontages,
        restaurantPalm: tf.restaurantPalm,
        observedSites: os.observedSites,
        campuses: cp.campuses,
        corners: cn.corners,
        retail: rt.retail,
        fuel: fl.fuel,
      }
      break
    }
    case 'core-library': {
      const [pl, mw, ml, nm] = await Promise.all([
        import('./publicLibrary'),
        import('./streetscape/mainWalk'),
        import('./streetscape/mainLights'),
        import('./streetscape/northMain'),
      ])
      loaded['core-library'] = {
        publicLibrary: pl.publicLibrary,
        onMainWalk: mw.onMainWalk,
        mainLight: ml.mainLight,
        northMain: nm.northMain,
      }
      break
    }
    case 'central-streets': {
      const [ct, al, gd, bi] = await Promise.all([
        import('./streetscape/canton'),
        import('./streetscape/ashland'),
        import('./streetscape/gadsden'),
        import('./berryessaInlet'),
      ])
      loaded['central-streets'] = {
        canton: ct.canton,
        onCanton: ct.onCanton,
        replaced: ct.replaced,
        ashland: al.ashland,
        ashlandFront: al.ashlandFront,
        gadsdenShaft: gd.gadsdenShaft,
        gadsdenVerge: gd.gadsdenVerge,
        berryessaInlet: bi.berryessaInlet,
        inletTree: bi.inletTree,
      }
      break
    }
    case 'north-suburbs': {
      const [jw, sb, ev, kn] = await Promise.all([
        import('./streetscape/jacklinWalk'),
        import('./streetscape/stemelBend'),
        import('./streetscape/evans'),
        import('./streetscape/kennedy'),
      ])
      loaded['north-suburbs'] = {
        jacklinWalk: jw.jacklinWalk,
        stemelBend: sb.stemelBend,
        evans: ev.evans,
        evansDuplicate: ev.evansDuplicate,
        kennedy: kn.kennedy,
        kennedyCrown: kn.kennedyCrown,
      }
      break
    }
    case 'south-transit': {
      const [be, mc, pi, ow, dm, pb] = await Promise.all([
        import('./berryessa'),
        import('./montagueCreek'),
        import('./streetscape/piper'),
        import('./streetscape/olympicWalk'),
        import('./streetscape/dempsey'),
        import('./playerBayModel'),
      ])
      loaded['south-transit'] = {
        berryessa: be.berryessa,
        montagueCreek: mc.montagueCreek,
        montagueVerge: mc.montagueVerge,
        piper: pi.piper,
        piperCell: pi.piperCell,
        piperTree: pi.piperTree,
        olympicWalk: ow.olympicWalk,
        olympicCrown: ow.olympicCrown,
        dempsey: dm.dempsey,
        dempseyLowPlant: dm.dempseyLowPlant,
        playerBayModel: pb.playerBayModel,
      }
      break
    }
    case 'west-i880': {
      const [cb, hm, st, sa, pn, pt, sw] = await Promise.all([
        import('./coyoteBank'),
        import('./hammond'),
        import('./starlite'),
        import('./streetscape/southAbel'),
        import('./streetscape/pines'),
        import('./streetscape/pinesTrees'),
        import('./streetscape/serraWalk'),
      ])
      loaded['west-i880'] = {
        coyoteBank: cb.coyoteBank,
        hammond: hm.hammond,
        hammondVerge: hm.hammondVerge,
        starlite: st.starlite,
        southAbel: sa.southAbel,
        abelRoot: sa.abelRoot,
        pines: pn.pines,
        pinesFront: pt.pinesFront,
        serraWalk: sw.serraWalk,
      }
      break
    }
    case 'west-northwest': {
      const [dx, mb, cu, sh] = await Promise.all([
        import('./dixon'),
        import('./milmontBridge'),
        import('./streetscape/curtner'),
        import('./streetscape/sunnyhills'),
      ])
      loaded['west-northwest'] = {
        dixonLanding: dx.dixonLanding,
        milmontDetails: mb.milmontDetails,
        curtner: cu.curtner,
        curtnerApron: cu.curtnerApron,
        curtnerVerge: cu.curtnerVerge,
        sunnyhills: sh.sunnyhills,
      }
      break
    }
    case 'east-sierra': {
      const [pn, le, yo, yl] = await Promise.all([
        import('./pinard'),
        import('./landessEast'),
        import('./streetscape/yosemite'),
        import('./streetscape/yosemiteLights'),
      ])
      loaded['east-sierra'] = {
        pinard: pn.pinard,
        landessEast: le.landessEast,
        landessCrown: le.landessCrown,
        yosemite: yo.yosemite,
        yosemiteDuplicate: yo.yosemiteDuplicate,
        yosemiteExtension: yl.yosemiteExtension,
        yosemiteLight: yl.yosemiteLight,
      }
      break
    }
    case 'sierra-foothills': {
      const [sv, fr, rr, ls, pm] = await Promise.all([
        import('./sierraVerges'),
        import('./felterRidge'),
        import('./riseRoad'),
        import('./lowerSierra'),
        import('./piedmont'),
      ])
      loaded['sierra-foothills'] = {
        sierraVerges: sv.sierraVerges,
        felterRidge: fr.felterRidge,
        riseRoad: rr.riseRoad,
        lowerSierra: ls.lowerSierra,
        piedmont: pm.piedmont,
      }
      break
    }
  }
}

export function getLoadedDistricts(): DistrictModules {
  return loaded
}

export function isDistrictLoaded(id: DistrictId): boolean {
  return loaded[id] !== undefined
}

export function ensureDistrict(id: DistrictId, onLoaded?: (id: DistrictId) => void): Promise<void> {
  if (loaded[id] !== undefined) return Promise.resolve()
  let p = inflight.get(id)
  if (!p) {
    p = fetchDistrict(id)
      .then(() => {
        inflight.delete(id)
        onLoaded?.(id)
      })
      .catch((err) => {
        inflight.delete(id)
        throw err
      })
    inflight.set(id, p)
  } else if (onLoaded) {
    p.then(() => onLoaded(id), () => {})
  }
  return p
}

export function districtsNear(x: number, z: number, margin: number, corridorId?: string): DistrictId[] {
  const out: DistrictId[] = []
  for (const entry of DISTRICT_REGISTRY) {
    if (entry.corridor && entry.corridor !== corridorId) continue
    if (entry.bounds === null || distToBounds(x, z, entry.bounds) <= margin) {
      out.push(entry.id)
    }
  }
  return out
}

export function preloadDistricts(
  x: number,
  z: number,
  margin = STARTUP_PRELOAD_MARGIN,
  corridorId?: string,
  onLoaded?: (id: DistrictId) => void,
): Promise<void> {
  const ids = districtsNear(x, z, margin, corridorId)
  const pending = ids.filter((id) => !loaded[id]).map((id) => ensureDistrict(id, onLoaded))
  return pending.length ? Promise.all(pending).then(() => {}) : Promise.resolve()
}
