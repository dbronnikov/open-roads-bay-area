import * as T from 'three'
import type { Car } from '../drive'
import type { CarModel } from '../roadster'
import type { Design } from '../cars/shape'
import { batch, patch, rail, steps, vec } from '../cars/surface'
import { matte } from '../cars/finish'
import { fitFor, type Seat } from './fit'

export type MirrorPass = (
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  front: T.PerspectiveCamera,
  sky: (camera: T.PerspectiveCamera) => void,
  mobile: boolean,
  frame: number,
) => void

export type CockpitInstance = {
  root: T.Group
  update: (car: Car) => void
  reflect?: MirrorPass
  angle: () => number
  dispose?: () => void
}

export type CockpitBuilder = (
  d: Design,
  seat: Seat,
  liveMirror: () => boolean,
  onReady?: () => void,
) => CockpitInstance

export type ForwardRig = {
  root: T.Group
  frame: (camera: T.PerspectiveCamera, inside: boolean) => MirrorPass | undefined
  angle: () => number
  headSway: () => { yaw: number; pitch: number; z: number }
  dispose: () => void
}

// Reuse the exact exterior skin and seam equations. Only keep the sheet metal
// forward of the cowl. The opaque showroom glazing never covers the road.
export function buildForwardRig(
  model: CarModel,
  car: Car,
  liveMirror: () => boolean,
  getCockpit: () => CockpitBuilder | undefined,
  onReady?: () => void,
): ForwardRig {
  const d = model.design
  const { L, cowl, boxy, id } = d
  let hood: T.Group
  if (model.buildHood) {
    hood = model.buildHood()
  } else {
    const top = model.surfaces.top
    const dark = matte('#201c2b')
    hood = new T.Group()
    if (id !== 'gt310')
      patch(hood, model.paint, steps(44, -1, 1), steps(40, -L, cowl + 0.129), top)
    if (model.bonnet) {
      model.bonnet(id, hood, top, model.paint, dark, matte)
    } else {
      for (const sign of [-1, 1]) {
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
    }
    if (id === 'frs' || id === 's2000' || id === 'miata') {
      // Close the cut edge behind the wipers using the last bonnet row.
      // Without this return the road can show through above the dashboard.
      patch(hood, dark, steps(44, -1, 1), 1, (u, t) =>
        top(u, cowl + 0.129).add(vec(0, -0.145 * t, 0)),
      )
    }
    batch(hood)
  }
  const root = new T.Group()
  root.add(hood)
  model.root.add(root)
  const fit = fitFor(car.spec)
  let cab: CockpitInstance | undefined
  const eye = new T.Vector3()
  let headYaw = 0
  let headPitch = 0
  let headZ = 0
  let lastHeadTime = performance.now()
  function frame(camera: T.PerspectiveCamera, inside: boolean) {
    root.position.y = car.handling === 'sim' ? model.body.position.y : 0
    root.rotation.copy(model.body.rotation)
    const narrow = T.MathUtils.clamp((1.24 - camera.aspect) * 1.25, 0, 1)
    const wide = T.MathUtils.clamp((camera.aspect - 1.78) * 1.1, 0, 1)
    let aim: number
    const now = performance.now()
    const dtHead = T.MathUtils.clamp((now - lastHeadTime) / 1000, 1 / 120, 0.05)
    lastHeadTime = now
    if (inside && fit) {
      if (!cab) {
        const makeCockpit = getCockpit()
        if (makeCockpit) {
          cab = makeCockpit(d, fit, liveMirror, onReady)
          root.add(cab.root)
        }
      }
      if (cab) {
        cab.update(car)
        if (car.handling === 'sim') {
          const targetYaw = T.MathUtils.clamp(-car.rack * 0.045 - car.lateral * 0.003, -0.07, 0.07)
          const targetPitch = T.MathUtils.clamp(-car.longitudinal * 0.0022, -0.022, 0.018)
          const targetZ = T.MathUtils.clamp(car.longitudinal * 0.0018, -0.018, 0.018)
          const blend = 1 - Math.exp(-dtHead * 10)
          headYaw = T.MathUtils.clamp(T.MathUtils.lerp(headYaw, targetYaw, blend), -0.07, 0.07)
          headPitch = T.MathUtils.clamp(T.MathUtils.lerp(headPitch, targetPitch, blend), -0.022, 0.018)
          headZ = T.MathUtils.clamp(T.MathUtils.lerp(headZ, targetZ, blend), -0.018, 0.018)
        } else {
          headYaw = headPitch = headZ = 0
        }
        eye.set(-fit.left, fit.height, fit.aft + headZ)
        camera.fov = 64 + 16 * narrow - 5 * wide
        aim = -0.161 - 0.032 * wide + 0.082 * narrow
      } else {
        headYaw = headPitch = headZ = 0
        eye.set(-fit.left, fit.height, fit.aft)
        camera.fov = 64 + 16 * narrow - 5 * wide
        aim = -0.161 - 0.032 * wide + 0.082 * narrow
      }
    } else {
      headYaw = headPitch = headZ = 0
      if (model.hoodEye) {
        eye.set(model.hoodEye[0], model.hoodEye[1], model.hoodEye[2])
      } else {
        eye.set(0, d.waist + (boxy ? 0.243 : 0.229), cowl - 0.067)
        if (id === 'sti04') eye.set(0, d.waist + 0.261, cowl + 0.123)
      }
      camera.fov = 55 + 17 * narrow
      aim = -0.109
    }
    if (cab) cab.root.visible = inside
    root.updateWorldMatrix(true, false)
    camera.position.copy(eye).applyMatrix4(root.matrixWorld)
    root.getWorldQuaternion(camera.quaternion)
    if (headYaw) camera.rotateY(headYaw)
    camera.rotateX(aim + headPitch)
    camera.updateProjectionMatrix()
    if (inside) return cab?.reflect
  }
  function dispose() {
    cab?.dispose?.()
    cab = undefined
    const geoms = new Set<T.BufferGeometry>()
    hood.traverse((o) => {
      if (o instanceof T.Mesh && !o.geometry.userData?.sharedTemplate) geoms.add(o.geometry)
    })
    for (const g of geoms) g.dispose()
    root.removeFromParent()
  }
  root.userData.dispose = dispose

  return {
    root,
    frame,
    angle: () => cab?.angle() ?? 0,
    headSway: () => ({ yaw: headYaw, pitch: headPitch, z: headZ }),
    dispose,
  }
}
