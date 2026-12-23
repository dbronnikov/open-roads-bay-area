import './views.css'
import * as T from 'three'
import type { Car } from '../drive'
import type { makeModel } from '../roadster'
import { nsxBonnet } from '../cars/nsx'
import { evoBonnet } from '../cars/evo9'
import { z06Bonnet } from '../cars/z06'
import { sti04Scoop } from '../cars/sti04'
import { design } from '../cars/shape'
import { batch, patch, rail, steps, vec } from '../cars/surface'
import { matte } from '../cars/finish'
import { gt310Hood } from '../cars/gt310'
import { fitFor } from './fit'
import { cockpit } from './cabin'

type Model = ReturnType<typeof makeModel>
const names = { chase: 'Chase', wide: 'Wide chase', hood: 'Hood', cockpit: 'Cockpit' }
type Mode = keyof typeof names
const order: Mode[] = ['chase', 'wide', 'hood', 'cockpit']

// Reuse the exact exterior skin and seam equations. Only keep the sheet metal
// forward of the cowl. The opaque showroom glazing never covers the road.
function forward(model: Model, car: Car) {
  const d = design(car.spec)
  const { L, cowl, boxy, id } = d
  const top = model.surfaces.top
  const dark = matte('#201c2b')
  const hood = new T.Group()
  if (id !== 'gt310')
    patch(hood, model.paint, steps(44, -1, 1), steps(40, -L, cowl + 0.129), top)
  if (id === 'nsx91') nsxBonnet(hood, model.paint, dark)
  else if (id === 'evo9') evoBonnet(hood, top, model.paint, dark, matte('#424252'), dark)
  else if (id === 'z06') z06Bonnet(hood, top, dark)
  else if (id === 'sti04') sti04Scoop(hood, top, model.paint, dark)
  else if (id === 'gt310') gt310Hood(hood, model.paint, dark)
  else for (const sign of [-1, 1]) {
    const line = steps(36, -L + 0.045, cowl + 0.125).map((z) => {
      const t = Math.sqrt(Math.min(1, (z + L) / (cowl + L)))
      return top(sign * T.MathUtils.lerp(boxy ? 0.56 : 0.476, 0.809, t), z, 0.0025)
    })
    rail(hood, line, 0.003, dark)
    if (id === 'e90')
      patch(hood, dark, steps(9, -1, 1), steps(6, -1, 1), (u, v) =>
        top(sign * (0.407 + v * 0.061 * (1 - u * 0.19)), cowl - 0.437 + 0.132 * u - 0.029 * v, 0.005),
      )
  }
  if (id === 'frs' || id === 's2000' || id === 'miata') {
    // Close the cut edge behind the wipers using the last bonnet row.
    // Without this return the road can show through above the dashboard.
    patch(hood, dark, steps(44, -1, 1), 1, (u, t) =>
      top(u, cowl + 0.129).add(vec(0, -0.145 * t, 0)),
    )
  }
  batch(hood)
  const root = new T.Group()
  root.add(hood)
  model.root.add(root)
  const fit = fitFor(car.spec)
  let cab: ReturnType<typeof cockpit> | undefined
  const eye = new T.Vector3()
  function frame(camera: T.PerspectiveCamera, inside: boolean) {
    root.position.y = car.handling === 'sim' ? model.body.position.y : 0
    root.rotation.copy(model.body.rotation)
    const narrow = T.MathUtils.clamp((1.24 - camera.aspect) * 1.25, 0, 1)
    const wide = T.MathUtils.clamp((camera.aspect - 1.78) * 1.1, 0, 1)
    let aim: number
    if (inside && fit) {
      if (!cab) {
        cab = cockpit(d, fit)
        root.add(cab.root)
      }
      cab.update(car)
      eye.set(-fit.left, fit.height, fit.aft)
      camera.fov = 64 + 16 * narrow - 5 * wide
      aim = -0.161 - 0.032 * wide + 0.082 * narrow
    } else {
      eye.set(0, d.waist + (boxy ? 0.243 : 0.229), cowl - 0.067)
      if (id === 'sti04') eye.set(0, d.waist + 0.261, cowl + 0.123)
      camera.fov = 55 + 17 * narrow
      aim = -0.109
    }
    if (cab) cab.root.visible = inside
    root.updateWorldMatrix(true, false)
    camera.position.copy(eye).applyMatrix4(root.matrixWorld)
    root.getWorldQuaternion(camera.quaternion)
    camera.rotateX(aim)
    camera.updateProjectionMatrix()
  }
  return { root, frame, angle: () => cab?.angle() ?? 0 }
}

export function drivingViews(car: Car, requested: string | null) {
  const button = document.getElementById('cameraPad')!
  const hud = document.getElementById('hud')!
  // A pointer click should leave Space available for the handbrake.
  // Tab focus and activation via Space or Enter still work.
  button.addEventListener('mousedown', (event) => {
    if (event.button === 0) event.preventDefault()
  })
  let mode: Mode = order.find((v) => v === requested) ?? 'chase'
  let last: Model | undefined
  let rig: ReturnType<typeof forward> | undefined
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
      return names[mode] + (mode === 'hood' && !fitFor(car.spec) ? ' / No fitted cockpit' : '')
    },
    mode: () => mode,
    report: () => ({
      view: mode,
      interior: !!fitFor(car.spec),
      rimAngle: mode === 'cockpit' ? (rig?.angle() ?? 0) : 0,
    }),
    draw(model: Model, camera: T.PerspectiveCamera, preview: boolean) {
      if (last !== model) {
        last = model
        rig = undefined
        label()
      }
      const onboard = !preview && (mode === 'hood' || mode === 'cockpit')
      if (onboard && !rig) rig = forward(model, car)
      if (!rig) return
      for (const node of model.root.children) node.visible = node === rig.root ? onboard : !onboard
      if (onboard) rig.frame(camera, mode === 'cockpit')
    },
  }
}
