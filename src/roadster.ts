import * as T from 'three'
import type { Vehicle } from './vehicles'
import type { Car } from './drive'
import { addWheels } from './cars/wheels'
import { addFront } from './cars/front'
import { addRear } from './cars/rear'
import { makeFace } from './cars/face'
import { bodywork } from './cars/body'
import { design } from './cars/shape'
import { finishes } from './cars/finish'
import { batch } from './cars/surface'
import { cabin } from './cars/cabin'

export function hazeTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!,
    f = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  f.addColorStop(0, '#fff')
  f.addColorStop(0.16, '#ffffff9a')
  f.addColorStop(0.4, '#ffffff39')
  f.addColorStop(1, '#ffffff00')
  g.fillStyle = f
  g.fillRect(0, 0, 128, 128)
  return new T.CanvasTexture(c)
}

export function makeModel(spec: Vehicle) {
  const d = design(spec)
  const { A, R, truck } = d
  const root = new T.Group(),
    body = new T.Group()
  root.add(body)
  const palette = finishes(d)
  const { tail } = palette
  const front = makeFace(body, d, palette, -1)
  const rear = makeFace(body, d, palette, 1)
  const surfaces = bodywork(body, d, palette, front, rear)
  cabin(body, d, palette, surfaces)
  addFront(front)
  const [lightX, lightY] = addRear(rear)
  const wheels = addWheels(root, spec)
  const glowTex = hazeTexture()
  const halos: T.Sprite[] = []
  for (const sign of [-1, 1]) {
    const halo = new T.Sprite(
      new T.SpriteMaterial({
        map: glowTex,
        color: 0xff1b0c,
        transparent: true,
        blending: T.AdditiveBlending,
        opacity: 0.43,
        depthWrite: false,
      }),
    )
    halo.position.copy(rear.at(sign * lightX, lightY, 0.055))
    halo.scale.set(0.83, truck ? 0.79 : 0.42, 1)
    body.add(halo)
    halos.push(halo)
  }
  batch(body)
  let lastDistance = 0
  function update(c: Car, y: number, pitch: number, roll: number) {
    root.position.set(c.x, y + 0.018, c.z)
    root.rotation.set(pitch, -c.yaw, roll, 'YXZ')
    const lateralAcceleration = c.spin * c.speed
    body.rotation.z = Math.max(-0.024, Math.min(0.024, lateralAcceleration * 0.0015)) * spec.roll
    // Long, high-riding vehicles pitch visibly under braking, with limited
    // suspension travel so the front arches stay clear of the tires.
    body.rotation.x = c.braking ? -Math.min(0.015 * spec.roll, 0.038 / A) : 0
    tail.color.set(c.braking ? '#ffb195' : '#ff392e')
    for (const h of halos) h.material.opacity = c.braking ? 1 : 0.43
    const rotation = ((c.odometer - lastDistance) / R) * (c.speed < 0 ? 1 : -1)
    lastDistance = c.odometer
    for (const w of wheels) {
      w.steer.rotation.y = w.front ? -c.wheel : 0
      w.roll.rotation.x += rotation
    }
  }
  function dispose() {
    root.removeFromParent()
    const materials = new Set<T.Material>()
    const geometries = new Set<T.BufferGeometry>()
    root.traverse((o) => {
      if (o instanceof T.Mesh) geometries.add(o.geometry)
      if (o instanceof T.Mesh || o instanceof T.Sprite) materials.add(o.material)
    })
    for (const geometry of geometries) geometry.dispose()
    for (const material of materials) {
      if (material instanceof T.MeshBasicMaterial) material.map?.dispose()
      material.dispose()
    }
    glowTex.dispose()
  }
  return { root, update, dispose }
}

export function makeCar(scene: T.Scene) {
  let current: Vehicle | undefined
  let model: ReturnType<typeof makeModel>
  return (car: Car, y: number, pitch: number, roll: number) => {
    if (current !== car.spec) {
      model?.dispose()
      current = car.spec
      model = makeModel(current)
      scene.add(model.root)
    }
    model.update(car, y, pitch, roll)
  }
}
