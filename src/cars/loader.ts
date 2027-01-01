import type * as T from 'three'
import type { Vehicle } from '../vehicles'
import type { Design } from './shape'
import type { Palette } from './finish'
import { getCarDefinition, type VisualSource } from './registry'
import type { BuiltGlbCar } from './glbLoader'
import type { EnvPreset } from './automotiveShader'

export type CarFamily =
  | 'sti04'
  | 'gt310'
  | 'nsx91'
  | 'lightweight'
  | 'performance'
  | 'electric'
  | 'everyday'
  | 'bmw'

export type CarSurfaces = {
  top: (u: number, z: number, offset?: number) => T.Vector3
  halo: (sign: number) => T.Vector3
}

export type BonnetBuilder = (
  id: Design['id'],
  hood: T.Group,
  top: CarSurfaces['top'],
  paint: T.Material,
  dark: T.Material,
  matte: (color: string) => T.Material,
) => void

export interface CarBuilder {
  source?: VisualSource
  build: (body: T.Group, d: Design, palette: Palette) => CarSurfaces
  addWheels: (root: T.Group, vehicle: Vehicle) => { steer: T.Group; roll: T.Group; front: boolean; restY: number }[]
  design: (vehicle: Vehicle) => Design
  finishes: (d: Design) => Palette
  batch: (group: T.Group) => void
  bonnet?: BonnetBuilder
  buildGlb?: (
    spec: Vehicle,
    options?: { paint?: string; preset?: EnvPreset; envMap?: T.Texture | null },
  ) => BuiltGlbCar
}

export function vehicleFamily(spec: Vehicle): CarFamily {
  const id = spec.id
  if (id === 'sti04') return 'sti04'
  if (id === 'gt310') return 'gt310'
  if (id === 'nsx91') return 'nsx91'
  if (id === 's2000' || id === 'miata' || id === 'frs') return 'lightweight'
  if (id === 'evo9' || id === 'z06') return 'performance'
  if (id === 'etron' || id === 'r1s') return 'electric'
  if (id === 'crown' || id === 'prius' || id === 'tundra') return 'everyday'
  return 'bmw'
}

const loaded = new Map<CarFamily, CarBuilder>()
const inflight = new Map<CarFamily, Promise<CarBuilder>>()
const loadedGlb = new Map<string, CarBuilder>()
const inflightGlb = new Map<string, Promise<CarBuilder>>()
const glbFailed = new Set<string>()

async function loadFamily(family: CarFamily): Promise<CarBuilder> {
  const [shared, wheels, shape, finish, surface] = await Promise.all([
    (async () => {
      switch (family) {
        case 'sti04': {
          const { sti04, sti04Scoop } = await import('./sti04')
          return {
            build: (body: T.Group, d: Design, palette: Palette) => sti04(body, d, palette),
            bonnet: (_id: Design['id'], hood: T.Group, top: CarSurfaces['top'], paint: T.Material, dark: T.Material) =>
              sti04Scoop(hood, top, paint, dark),
          }
        }
        case 'gt310': {
          const { gt310, gt310Hood } = await import('./gt310')
          return {
            build: (body: T.Group, d: Design, palette: Palette) => gt310(body, d, palette),
            bonnet: (_id: Design['id'], hood: T.Group, _top: CarSurfaces['top'], paint: T.Material, dark: T.Material) =>
              gt310Hood(hood, paint, dark),
          }
        }
        case 'nsx91': {
          const { nsxShell, nsxBonnet } = await import('./nsx')
          return {
            build: (body: T.Group, d: Design, palette: Palette) => {
              const { surfaces, lamp } = nsxShell(body, d, palette)
              return { ...surfaces, halo: lamp }
            },
            bonnet: (_id: Design['id'], hood: T.Group, _top: CarSurfaces['top'], paint: T.Material, dark: T.Material) =>
              nsxBonnet(hood, paint, dark),
          }
        }
        case 'lightweight': {
          const [{ makeFace }, { lightweightBody }, { addFront }, { buildRear }, { hondaRear, scionRear, mazdaRear }] =
            await Promise.all([
              import('./face'),
              import('./lightweight'),
              import('./front'),
              import('./rearBase'),
              import('./rearLightweight'),
            ])
          return {
            build: (body: T.Group, d: Design, palette: Palette) => {
              const front = makeFace(body, d, palette, -1)
              const rear = makeFace(body, d, palette, 1)
              const surfaces = lightweightBody(body, d, palette, front, rear)
              addFront(front)
              const [lightX, lightY] = buildRear(rear, (t) =>
                d.id === 's2000' ? hondaRear(t) : d.id === 'miata' ? mazdaRear(t) : scionRear(t),
              )
              return { ...surfaces, halo: (sign: number) => rear.at(sign * lightX, lightY, 0.055) }
            },
          }
        }
        case 'performance': {
          const [{ makeFace }, { buildRear }, { evo9Body, evo9Rear, evoBonnet }, { z06Body, z06Rear, z06Bonnet }] =
            await Promise.all([
              import('./face'),
              import('./rearBase'),
              import('./evo9'),
              import('./z06'),
            ])
          return {
            build: (body: T.Group, d: Design, palette: Palette) => {
              const front = makeFace(body, d, palette, -1)
              const rear = makeFace(body, d, palette, 1)
              const surfaces =
                d.id === 'evo9'
                  ? evo9Body(body, d, palette, front, rear)
                  : z06Body(body, d, palette, front, rear)
              const [lightX, lightY] = buildRear(rear, (t) =>
                d.id === 'evo9' ? evo9Rear(rear, t) : z06Rear(rear, t),
              )
              return { ...surfaces, halo: (sign: number) => rear.at(sign * lightX, lightY, 0.055) }
            },
            bonnet: (
              id: Design['id'],
              hood: T.Group,
              top: CarSurfaces['top'],
              paint: T.Material,
              dark: T.Material,
              matte: (color: string) => T.Material,
            ) => {
              if (id === 'evo9') evoBonnet(hood, top, paint, dark, matte('#424252'), dark)
              else if (id === 'z06') z06Bonnet(hood, top, dark)
            },
          }
        }
        case 'electric': {
          const [{ makeFace }, { buildRear }, { etronBody, etronRear }, { rivianBody, rivianCabin, rivianRear }] =
            await Promise.all([
              import('./face'),
              import('./rearBase'),
              import('./etron'),
              import('./rivian'),
            ])
          return {
            build: (body: T.Group, d: Design, palette: Palette) => {
              const front = makeFace(body, d, palette, -1)
              const rear = makeFace(body, d, palette, 1)
              const surfaces =
                d.id === 'etron'
                  ? etronBody(body, d, palette, front, rear)
                  : rivianBody(body, d, palette, front, rear)
              if (d.id === 'r1s') rivianCabin(body, d, palette, surfaces)
              const [lightX, lightY] = buildRear(rear, (t) =>
                d.id === 'etron' ? (etronRear(rear, t) as [number, number]) : rivianRear(rear, t),
              )
              return { ...surfaces, halo: (sign: number) => rear.at(sign * lightX, lightY, 0.055) }
            },
          }
        }
        case 'everyday': {
          const [
            { makeFace },
            { buildRear },
            { addFront },
            { crownBody, crownRear },
            { priusBody, priusRear },
            { tundraBody, tundraRear },
          ] = await Promise.all([
            import('./face'),
            import('./rearBase'),
            import('./front'),
            import('./crown'),
            import('./prius'),
            import('./tundra'),
          ])
          return {
            build: (body: T.Group, d: Design, palette: Palette) => {
              const front = makeFace(body, d, palette, -1)
              const rear = makeFace(body, d, palette, 1)
              const surfaces =
                d.id === 'crown'
                  ? crownBody(body, d, palette, front, rear)
                  : d.id === 'prius'
                    ? priusBody(body, d, palette, front, rear)
                    : tundraBody(body, d, palette, front, rear)
              if (d.id === 'prius') addFront(front)
              const [lightX, lightY] = buildRear(rear, (t) =>
                d.id === 'crown'
                  ? crownRear(rear, t)
                  : d.id === 'prius'
                    ? priusRear(rear, t)
                    : tundraRear(rear, t),
              )
              return { ...surfaces, halo: (sign: number) => rear.at(sign * lightX, lightY, 0.055) }
            },
          }
        }
        case 'bmw': {
          const [
            { makeFace },
            { buildRear },
            { addFront },
            { bmwRear },
            { bodywork },
            { cabin },
            { e90Body, e90Cabin },
            { coupeShell, coupeGlass },
          ] = await Promise.all([
            import('./face'),
            import('./rearBase'),
            import('./front'),
            import('./rearBmw'),
            import('./body'),
            import('./cabin'),
            import('./e90'),
            import('./z3m'),
          ])
          return {
            build: (body: T.Group, d: Design, palette: Palette) => {
              const front = makeFace(body, d, palette, -1)
              const rear = makeFace(body, d, palette, 1)
              let surfaces: { top: CarSurfaces['top'] }
              if (d.id === 'e90') {
                const s = e90Body(body, d, palette, front, rear)
                e90Cabin(body, d, palette, s)
                surfaces = s
              } else if (d.id === 'z3m') {
                const s = coupeShell(body, d, palette, front, rear)
                coupeGlass(body, d, palette, s)
                surfaces = s
              } else {
                const s = bodywork(body, d, palette, front, rear)
                cabin(body, d, palette, s)
                surfaces = s
              }
              addFront(front)
              const [lightX, lightY] = buildRear(rear, (t) => bmwRear(rear, t))
              return { ...surfaces, halo: (sign: number) => rear.at(sign * lightX, lightY, 0.055) }
            },
          }
        }
      }
    })(),
    import('./wheels'),
    import('./shape'),
    import('./finish'),
    import('./surface'),
  ])
  return {
    ...shared,
    addWheels: wheels.addWheels,
    design: shape.design,
    finishes: finish.finishes,
    batch: surface.batch,
  }
}

function isGlbSpec(spec: Vehicle): boolean {
  if (glbFailed.has(spec.id)) return false
  const def = getCarDefinition(spec.id)
  return def?.source === 'glb' && !!def.glb?.exteriorUrl
}

async function loadGlbBuilder(spec: Vehicle): Promise<CarBuilder> {
  const def = getCarDefinition(spec.id)
  if (!def?.glb) throw new Error(`Missing GLB config for "${spec.id}"`)
  const [glbMod, shapeMod, finishMod, surfaceMod, wheelsMod] = await Promise.all([
    import('./glbLoader'),
    import('./shape'),
    import('./finish'),
    import('./surface'),
    import('./wheels'),
  ])
  await glbMod.preloadGlbExterior(spec, def.glb)
  const glbCfg = def.glb
  return {
    source: 'glb',
    build: () => ({
      top: () => ({ x: 0, y: 0, z: 0 }) as T.Vector3,
      halo: () => ({ x: 0, y: 0, z: 0 }) as T.Vector3,
    }),
    addWheels: wheelsMod.addWheels,
    design: shapeMod.design,
    finishes: finishMod.finishes,
    batch: surfaceMod.batch,
    buildGlb: (v, opts) => glbMod.buildGlbExterior(v, glbCfg, opts),
  }
}

export function isVehicleLoaded(spec: Vehicle): boolean {
  if (isGlbSpec(spec)) return loadedGlb.has(spec.id)
  return loaded.has(vehicleFamily(spec))
}

export function getLoadedVehicleBuilder(spec: Vehicle): CarBuilder | undefined {
  if (isGlbSpec(spec)) return loadedGlb.get(spec.id)
  return loaded.get(vehicleFamily(spec))
}

export function preloadVehicle(spec: Vehicle): Promise<CarBuilder> {
  if (isGlbSpec(spec)) {
    const hit = loadedGlb.get(spec.id)
    if (hit) return Promise.resolve(hit)
    let pending = inflightGlb.get(spec.id)
    if (!pending) {
      pending = loadGlbBuilder(spec)
        .then((builder) => {
          loadedGlb.set(spec.id, builder)
          return builder
        })
        .catch((err) => {
          console.warn(`GLB exterior load failed for "${spec.id}", falling back to procedural shell:`, err)
          glbFailed.add(spec.id)
          return preloadVehicle(spec)
        })
        .finally(() => {
          inflightGlb.delete(spec.id)
        })
      inflightGlb.set(spec.id, pending)
    }
    return pending
  }

  const family = vehicleFamily(spec)
  const hit = loaded.get(family)
  if (hit) return Promise.resolve(hit)
  let pending = inflight.get(family)
  if (!pending) {
    pending = loadFamily(family)
      .then((builder) => {
        loaded.set(family, builder)
        return builder
      })
      .finally(() => {
        inflight.delete(family)
      })
    inflight.set(family, pending)
  }
  return pending
}
