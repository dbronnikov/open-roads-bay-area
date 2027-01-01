import type { Vehicle } from '../vehicles'
import { getCarDefinition } from '../cars/registry'
import { fitFor } from './fit'
import type { CockpitBuilder } from './hood'

type HoodBuilder = (typeof import('./hood'))['buildForwardRig']

let hoodBuilder: HoodBuilder | undefined
let hoodPromise: Promise<HoodBuilder> | undefined

let cockpitBuilder: CockpitBuilder | undefined
let cockpitPromise: Promise<CockpitBuilder> | undefined
let mirrorRestore: (() => void) | undefined
const loadedGlbCockpits = new Set<string>()

export function getLoadedHood(): HoodBuilder | undefined {
  return hoodBuilder
}

export function getLoadedCockpit(): CockpitBuilder | undefined {
  return cockpitBuilder
}

export function loadHood(): Promise<HoodBuilder> {
  if (hoodBuilder) return Promise.resolve(hoodBuilder)
  if (!hoodPromise) {
    hoodPromise = import('./hood')
      .then((m) => {
        hoodBuilder = m.buildForwardRig
        return hoodBuilder
      })
      .finally(() => {
        hoodPromise = undefined
      })
  }
  return hoodPromise
}

export function loadCockpit(): Promise<CockpitBuilder> {
  if (cockpitBuilder) return Promise.resolve(cockpitBuilder)
  if (!cockpitPromise) {
    cockpitPromise = import('./cabin')
      .then((cabinMod) => {
        cockpitBuilder = cabinMod.cockpit
        mirrorRestore = cabinMod.onMirrorContextRestored
        return cockpitBuilder
      })
      .finally(() => {
        cockpitPromise = undefined
      })
  }
  return cockpitPromise
}

/** Synchronous check for whether a car's GLB cockpit (if configured) is already loaded. */
export function isCockpitReadyFor(spec: Vehicle): boolean {
  const glbUrl = getCarDefinition(spec.id)?.cockpit?.glbUrl
  return !glbUrl || loadedGlbCockpits.has(spec.id)
}

/** Preload a car's bespoke GLB cockpit if configured (safe no-op for procedural cockpits). */
export async function preloadCockpitFor(spec: Vehicle): Promise<void> {
  const glbUrl = getCarDefinition(spec.id)?.cockpit?.glbUrl
  if (!glbUrl || loadedGlbCockpits.has(spec.id)) return
  try {
    const mod = await import('./glbCockpit')
    await mod.preloadGlbCockpit(spec.id, glbUrl)
    loadedGlbCockpits.add(spec.id)
  } catch (err) {
    console.warn(`GLB cockpit preload failed for "${spec.id}":`, err)
  }
}

/** Notify active mirrors after WebGL context restore without statically pulling cockpit JS. */
export function onMirrorContextRestored() {
  mirrorRestore?.()
}

/** Preload only the driving view assets needed for the requested view mode.
 *  Default 'chase' and 'wide' trigger zero network requests. */
export async function preloadDrivingView(spec: Vehicle, mode: string | null): Promise<void> {
  if (mode !== 'hood' && mode !== 'cockpit') return
  const tasks: Promise<unknown>[] = [loadHood()]
  if (mode === 'cockpit' && fitFor(spec)) {
    tasks.push(loadCockpit())
    tasks.push(preloadCockpitFor(spec))
  }
  await Promise.all(tasks)
}
