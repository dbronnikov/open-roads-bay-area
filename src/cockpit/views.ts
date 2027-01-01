import './views.css'
import type * as T from 'three'
import type { Car } from '../drive'
import type { CarModel } from '../roadster'
import { fitFor } from './fit'
import type { ForwardRig } from './hood'
import {
  getLoadedCockpit,
  getLoadedHood,
  isCockpitReadyFor,
  loadCockpit,
  loadHood,
  onMirrorContextRestored,
  preloadCockpitFor,
  preloadDrivingView,
} from './loader'

export { preloadDrivingView, onMirrorContextRestored }

const names = { chase: 'Chase', wide: 'Wide chase', hood: 'Hood', cockpit: 'Cockpit' }
type Mode = keyof typeof names
const order: Mode[] = ['chase', 'wide', 'hood', 'cockpit']

export function drivingViews(
  car: Car,
  requested: string | null,
  liveMirror: () => boolean = () => false,
  onReady?: () => void,
) {
  const button = document.getElementById('cameraPad')!
  const hud = document.getElementById('hud')!
  // A pointer click should leave Space available for the handbrake.
  // Tab focus and activation via Space or Enter still work.
  button.addEventListener('mousedown', (event) => {
    if (event.button === 0) event.preventDefault()
  })
  let mode: Mode = order.find((v) => v === requested) ?? 'chase'
  let last: CarModel | undefined
  let rig: ForwardRig | undefined
  let loadingHood = false
  let loadingCockpit = false
  let loadingGlbCockpitId: string | undefined

  function ensureAssets() {
    if (mode === 'hood' || mode === 'cockpit') {
      if (!getLoadedHood() && !loadingHood) {
        loadingHood = true
        void loadHood()
          .then(() => {
            onReady?.()
          })
          .finally(() => {
            loadingHood = false
          })
      }
    }
    if (mode === 'cockpit' && fitFor(car.spec)) {
      if (!getLoadedCockpit() && !loadingCockpit) {
        loadingCockpit = true
        void loadCockpit()
          .then(() => {
            onReady?.()
          })
          .finally(() => {
            loadingCockpit = false
          })
      }
      if (!isCockpitReadyFor(car.spec) && loadingGlbCockpitId !== car.spec.id) {
        const wanted = car.spec
        loadingGlbCockpitId = wanted.id
        void preloadCockpitFor(wanted)
          .then(() => {
            if (car.spec.id === wanted.id) onReady?.()
          })
          .finally(() => {
            if (loadingGlbCockpitId === wanted.id) loadingGlbCockpitId = undefined
          })
      }
    }
  }

  function next() {
    const value = order[(order.indexOf(mode) + 1) % order.length]
    return value === 'cockpit' && !fitFor(car.spec) ? 'chase' : value
  }
  function label() {
    if (mode === 'cockpit' && !fitFor(car.spec)) mode = 'hood'
    const text = names[mode]
    const available = fitFor(car.spec)
      ? 'Chase, wide chase, hood and modeled cockpit'
      : 'Chase, wide chase and hood. No fitted cockpit for this car.'
    button.removeAttribute('aria-pressed')
    button.setAttribute('aria-label', text + ' view. Switch to ' + names[next()] + '. ' + available)
    button.setAttribute('aria-keyshortcuts', 'C')
    button.title = 'Cycle camera (C) · ' + available
    button.dataset.view = text
    hud.dataset.camera = mode
  }
  label()
  return {
    cycle() {
      mode = next()
      label()
      ensureAssets()
      return names[mode] + (mode === 'hood' && !fitFor(car.spec) ? ' / No fitted cockpit' : '')
    },
    mode: () => mode,
    report: () => ({
      view: mode,
      interior: !!fitFor(car.spec),
      rimAngle: mode === 'cockpit' ? (rig?.angle() ?? 0) : 0,
      headSway: mode === 'cockpit' && rig ? rig.headSway() : { yaw: 0, pitch: 0, z: 0 },
    }),
    draw(model: CarModel | undefined, camera: T.PerspectiveCamera, preview: boolean) {
      if (!model) return
      if (last !== model) {
        rig?.dispose()
        last = model
        rig = undefined
        label()
      }
      const onboard = !preview && (mode === 'hood' || mode === 'cockpit')
      if (onboard && !rig) {
        const makeRig = getLoadedHood()
        if (makeRig) {
          rig = makeRig(model, car, liveMirror, getLoadedCockpit, onReady)
        } else {
          ensureAssets()
        }
      }
      if (onboard && mode === 'cockpit' && fitFor(car.spec) && (!getLoadedCockpit() || !isCockpitReadyFor(car.spec))) {
        ensureAssets()
      }
      if (!rig) return
      for (const node of model.root.children) node.visible = node === rig.root ? onboard : !onboard
      if (onboard) return rig.frame(camera, mode === 'cockpit')
    },
  }
}
