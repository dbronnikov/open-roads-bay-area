import * as T from 'three'
import type { Vehicle } from './vehicles'
import type { Car } from './drive'
import {
  getLoadedVehicleBuilder,
  isVehicleLoaded,
  preloadVehicle,
  type BonnetBuilder,
  type CarSurfaces,
} from './cars/loader'
import {
  getCarDefinition,
  onPaintChange,
  resolveCarPaint,
  type PaintSwatch,
  type VisualSource,
} from './cars/registry'
import type { EnvPreset } from './cars/automotiveShader'

export { preloadVehicle, isVehicleLoaded }

export interface MakeModelOptions {
  paint?: string
  preset?: EnvPreset
  envMap?: T.Texture | null
}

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

export function makeModel(spec: Vehicle, options?: MakeModelOptions) {
  const builder = getLoadedVehicleBuilder(spec)
  if (!builder) throw new Error(`Vehicle "${spec.id}" is not loaded yet. Call preloadVehicle(spec) first.`)

  const activePaint = options?.paint ?? resolveCarPaint(spec)
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

  // --- GLB 1:1 PBR Exterior Path ---
  if (builder.source === 'glb' && builder.buildGlb) {
    const built = builder.buildGlb(spec, {
      paint: activePaint,
      preset: options?.preset ?? 'sunset',
      envMap: options?.envMap,
    })
    const { root, body, wheels, surfaces, design: d } = built
    const { A, truck } = d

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
      halo.position.copy(surfaces.halo(sign))
      halo.scale.set(0.83, truck ? 0.79 : 0.42, 1)
      body.add(halo)
      halos.push(halo)
    }

    let lastDistance = 0
    function update(c: Car, y: number, pitch: number, roll: number) {
      root.position.set(c.x, y + 0.018, c.z)
      root.rotation.set(pitch, -c.yaw, roll, 'YXZ')
      const sim = c.handling === 'sim'
      const distance = (c.odometer - lastDistance) * (c.speed < 0 ? 1 : -1)
      lastDistance = c.odometer
      if (sim) {
        body.position.y = clamp(c.heave, -0.09, 0.09)
        body.rotation.z = clamp(c.roll, -0.055, 0.055)
        body.rotation.x = clamp(c.pitch, -0.045, 0.045)
        for (const w of wheels) {
          const state = c.wheels[w.index]
          if (!state) continue
          w.steer.position.y = w.restY + clamp(state.offset, -0.1, 0.1)
          w.steer.rotation.y = w.front ? -state.steer : 0
          w.roll.rotation.x = -state.angle
        }
      } else {
        body.position.y = 0
        const lateralAcceleration = c.spin * c.speed
        body.rotation.z = Math.max(-0.024, Math.min(0.024, lateralAcceleration * 0.0015)) * spec.roll
        body.rotation.x = (c.braking ? -1 : 0) * Math.min(0.015 * spec.roll, 0.038 / A)
        for (const w of wheels) {
          w.steer.position.y = w.restY
          w.steer.rotation.y = w.front ? -c.wheel : 0
          w.roll.rotation.x += distance / Math.max(0.2, w.restY)
        }
      }
      built.setBraking(c.braking, c.speed < -0.1)
      for (const h of halos) h.material.opacity = c.braking ? 1 : 0.43
    }

    function dispose() {
      // Dispose attached ForwardRig / GLB cockpit / sliced hood resources before tearing down exterior
      for (const child of [...root.children]) {
        if (typeof child.userData?.dispose === 'function') {
          ;(child.userData.dispose as () => void)()
        }
      }
      const extraGeoms = new Set<T.BufferGeometry>()
      const extraMats = new Set<T.Material>()
      root.traverse((o) => {
        if (o instanceof T.Mesh && !o.geometry.userData?.sharedTemplate) extraGeoms.add(o.geometry)
        if (o instanceof T.Mesh || o instanceof T.Sprite) {
          if (Array.isArray(o.material)) o.material.forEach((m) => extraMats.add(m))
          else extraMats.add(o.material)
        }
      })
      for (const h of halos) h.material.dispose()
      glowTex.dispose()
      built.dispose()
      for (const g of extraGeoms) g.dispose()
      for (const m of extraMats) {
        if (!(m instanceof T.SpriteMaterial) && 'map' in m && m.map instanceof T.Texture && !m.map.userData?.sharedTexture) {
          m.map.dispose()
        }
        m.dispose()
      }
    }

    const def = getCarDefinition(spec.id)
    const hoodEye = def?.glb?.hoodEye ?? def?.cockpit?.hoodEye
    return {
      root,
      body,
      surfaces,
      paint: built.materials.slots.paint as T.Material,
      design: d,
      bonnet: undefined as BonnetBuilder | undefined,
      buildHood: built.buildHood as (() => T.Group) | undefined,
      hoodEye,
      source: 'glb' as VisualSource,
      setPaint: (hex: string, swatch?: Partial<PaintSwatch>) => built.setPaint(hex, swatch),
      setEnvMap: (envMap: T.Texture | null, intensity?: number) => built.setEnvMap(envMap, intensity),
      update,
      dispose,
    }
  }

  // --- Classic Procedural Spline Path (100% backward compatible) ---
  const coloredSpec: Vehicle = activePaint === spec.color ? spec : { ...spec, color: activePaint }
  const d = builder.design(coloredSpec)
  const { A, truck } = d
  const root = new T.Group(),
    body = new T.Group()
  root.add(body)
  const palette = builder.finishes(d)
  const { tail } = palette
  const surfaces: CarSurfaces = builder.build(body, d, palette)
  const wheels = builder.addWheels(root, coloredSpec)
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
    halo.position.copy(surfaces.halo(sign))
    halo.scale.set(0.83, truck ? 0.79 : 0.42, 1)
    body.add(halo)
    halos.push(halo)
  }
  builder.batch(body)
  root.traverse((o) => {
    if (o instanceof T.Mesh && !(o instanceof T.Sprite)) {
      const m = Array.isArray(o.material) ? o.material[0] : o.material
      const opaque = !m?.transparent
      o.castShadow = opaque
      o.receiveShadow = opaque
    }
  })

  // Track any auxiliary materials painted with the body tint (e.g. rear shadow plates)
  const initialColor = new T.Color(activePaint)
  const extraPaintMats: (T.MeshBasicMaterial | T.MeshStandardMaterial)[] = []
  body.traverse((o) => {
    if (!(o instanceof T.Mesh)) return
    const mat = o.material
    if (mat === palette.paint) return
    if (
      (mat instanceof T.MeshBasicMaterial || mat instanceof T.MeshStandardMaterial) &&
      Math.abs(mat.color.r - initialColor.r) < 0.01 &&
      Math.abs(mat.color.g - initialColor.g) < 0.01 &&
      Math.abs(mat.color.b - initialColor.b) < 0.01
    ) {
      extraPaintMats.push(mat)
    }
  })

  function setPaint(hex: string) {
    palette.paint.uniforms.tint.value.set(hex)
    for (const m of extraPaintMats) m.color.set(hex)
  }

  function setEnvMap(_envMap: T.Texture | null, _intensity?: number) {
    // Procedural enamel shader samples its own analytic sunset sky; no-op here.
  }

  let lastDistance = 0
  function update(c: Car, y: number, pitch: number, roll: number) {
    root.position.set(c.x, y + 0.018, c.z)
    root.rotation.set(pitch, -c.yaw, roll, 'YXZ')
    const sim = c.handling === 'sim'
    const distance = (c.odometer - lastDistance) * (c.speed < 0 ? 1 : -1)
    lastDistance = c.odometer
    if (sim) {
      // Real sprung-body heave, dive/squat pitch, and cornering roll.
      body.position.y = clamp(c.heave, -0.09, 0.09)
      body.rotation.z = clamp(c.roll, -0.055, 0.055)
      body.rotation.x = clamp(c.pitch, -0.045, 0.045)
      for (let i = 0; i < wheels.length; i++) {
        const w = wheels[i]
        const state = c.wheels[i]
        w.steer.position.y = w.restY + clamp(state.offset, -0.1, 0.1)
        w.steer.rotation.y = w.front ? -state.steer : 0
        w.roll.rotation.x = -state.angle
      }
    } else {
      body.position.y = 0
      const lateralAcceleration = c.spin * c.speed
      body.rotation.z = Math.max(-0.024, Math.min(0.024, lateralAcceleration * 0.0015)) * spec.roll
      body.rotation.x = (c.braking ? -1 : 0) * Math.min(0.015 * spec.roll, 0.038 / A)
      for (const w of wheels) {
        w.steer.position.y = w.restY
        w.steer.rotation.y = w.front ? -c.wheel : 0
        w.roll.rotation.x += distance / w.steer.position.y
      }
    }
    tail.color.set(c.braking ? '#ffb195' : '#ff392e')
    for (const h of halos) h.material.opacity = c.braking ? 1 : 0.43
  }
  function dispose() {
    for (const child of [...root.children]) {
      if (typeof child.userData?.dispose === 'function') {
        ;(child.userData.dispose as () => void)()
      }
    }
    root.removeFromParent()
    const materials = new Set<T.Material>()
    const geometries = new Set<T.BufferGeometry>()
    root.traverse((o) => {
      if (o instanceof T.Mesh && !o.geometry.userData?.sharedTemplate) geometries.add(o.geometry)
      if (o instanceof T.Mesh || o instanceof T.Sprite) {
        if (Array.isArray(o.material)) o.material.forEach((m) => materials.add(m))
        else materials.add(o.material)
      }
    })
    for (const geometry of geometries) geometry.dispose()
    for (const material of materials) {
      if (
        !(material instanceof T.SpriteMaterial) &&
        'map' in material &&
        material.map instanceof T.Texture &&
        !material.map.userData?.sharedTexture
      ) {
        material.map.dispose()
      }
      material.dispose()
    }
    glowTex.dispose()
  }
  const bonnet: BonnetBuilder | undefined = builder.bonnet
  return {
    root,
    body,
    surfaces,
    paint: palette.paint as T.Material,
    design: d,
    bonnet,
    buildHood: undefined as (() => T.Group) | undefined,
    hoodEye: undefined as [number, number, number] | undefined,
    source: 'procedural' as VisualSource,
    setPaint,
    setEnvMap,
    update,
    dispose,
  }
}

export type CarModel = ReturnType<typeof makeModel>

export function makeCar(
  scene: T.Scene,
  onReady?: () => void,
  envOptions?: Pick<MakeModelOptions, 'preset' | 'envMap'>,
) {
  let current: Vehicle | undefined
  let pending: Vehicle | undefined
  let model: CarModel | undefined

  onPaintChange((carId, hex) => {
    if (current?.id === carId && model) {
      model.setPaint(hex)
      onReady?.()
    }
  })

  return (car: Car, y: number, pitch: number, roll: number) => {
    if (current !== car.spec) {
      if (isVehicleLoaded(car.spec)) {
        pending = undefined
        model?.dispose()
        current = car.spec
        model = makeModel(current, envOptions)
        scene.add(model.root)
      } else if (pending !== car.spec) {
        const wanted = car.spec
        pending = wanted
        void preloadVehicle(wanted).then(
          () => {
            if (pending !== wanted) return
            pending = undefined
            model?.dispose()
            current = wanted
            model = makeModel(wanted, envOptions)
            scene.add(model.root)
            onReady?.()
          },
          (err) => {
            if (pending === wanted) pending = undefined
            console.error(err)
          },
        )
      }
    }
    model?.update(car, y, pitch, roll)
    return model
  }
}
