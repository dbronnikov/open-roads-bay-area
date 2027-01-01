// Physical clearcoat PBR automotive material library & procedural HDR
// sunset / dusk / studio PMREM environment maps for Open Roads: Bay Area.
// Designed for 1:1 GLB cars AND Garage 2.0 studio turntable rendering.
// All paint slots are UV-independent (no tangent-space normal maps on UV-less
// community GLBs) and calibrated so rich OEM colors stay vibrant without
// blowing out under either ACESFilmic (Garage) or NoToneMapping (Driving).
import * as T from 'three'
import type { AutomotiveSlot, PaintFinish, PaintSwatch } from './registry'

export type EnvPreset = 'sunset' | 'dusk' | 'night' | 'daylight' | 'studio'

export interface AutomotiveMaterialOptions {
  paintHex: string
  paintSwatch?: Partial<PaintSwatch>
  secondaryHex?: string
  caliperColor?: string
  preset?: EnvPreset
  envMap?: T.Texture | null
  opaqueGlass?: boolean
}

export interface AutomotiveMaterialSet {
  slots: Record<AutomotiveSlot, T.MeshPhysicalMaterial>
  carbonNoUv: T.MeshPhysicalMaterial
  paintMaterials: T.MeshPhysicalMaterial[]
  tailMaterials: T.MeshPhysicalMaterial[]
  reverseMaterials: T.MeshPhysicalMaterial[]
  setPaint: (hex: string, swatch?: Partial<PaintSwatch>) => void
  setBraking: (braking: boolean, reversing?: boolean) => void
  setEnvMap: (envMap: T.Texture | null, intensityScale?: number) => void
  dispose: () => void
}

// --- Cached procedural HDR equirectangular environment maps ---
// Three.js WebGLCubeUVMaps automatically compiles EquirectangularReflectionMapping
// HalfFloat DataTextures into PMREM CubeUV maps on first render without requiring
// renderer access during material construction.

const envCache = new Map<EnvPreset, T.DataTexture>()
let carbonMapCache: { map: T.CanvasTexture; bump: T.CanvasTexture } | undefined

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp01((x - e0) / (e1 - e0))
  return t * t * (3 - 2 * t)
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t

function samplePresetRadiance(preset: EnvPreset, dx: number, dy: number, dz: number): [number, number, number] {
  // Match src/sky.ts sun direction: sunYaw = 1.365, sunAltitude = 0.151
  const sx = 0.967
  const sy = 0.151
  const sz = -0.203
  const sunDot = dx * sx + dy * sy + dz * sz
  const az = Math.atan2(dx, -dz)

  if (preset === 'studio') {
    // Smooth, balanced twilight automotive showroom:
    // - Continuous gradient dome (no abrupt black holes or blinding 4x slabs)
    // - Soft feathered overhead studio canopy (~1.25 peak) so roofs & hoods keep rich color
    // - Subtle warm sunset key sheen + cool violet rim highlight along flanks
    // - Warm dark studio floor bounce (~0.14) so lower doors never clip to black patches
    const skyT = smoothstep(-0.08, 0.78, dy)
    let r = mix(0.46, 0.24, skyT)
    let g = mix(0.39, 0.26, skyT)
    let b = mix(0.45, 0.38, skyT)

    // Gentle mid-dark studio floor bounce (keeps downward-angled brushed steel like
    // Cybertruck / lower doors sleek metallic rather than pitch-black)
    const floor = smoothstep(0.06, -0.22, dy)
    r = mix(r, 0.24, floor)
    g = mix(g, 0.23, floor)
    b = mix(b, 0.29, floor)

    // Subtle lower-horizon architectural fill wrap
    const lowFill = smoothstep(-0.42, -0.04, dy) * (1 - smoothstep(-0.04, 0.14, dy))
    r += lowFill * 0.12
    g += lowFill * 0.11
    b += lowFill * 0.15

    // Softly feathered overhead studio light canopy (subtle glossy highlight, never chalky white)
    const overhead = smoothstep(0.52, 0.92, dy) * (1 - smoothstep(0.28, 0.72, Math.abs(dx)))
    r += overhead * 0.72
    g += overhead * 0.7
    b += overhead * 0.68

    // Soft broad side reflection gradients (warm amber key side, cool twilight rim side)
    const flank = smoothstep(-0.02, 0.24, dy) * (1 - smoothstep(0.32, 0.62, dy))
    const warmSide = smoothstep(-0.1, 0.85, dx) * flank
    const coolSide = smoothstep(-0.1, 0.85, -dx) * flank
    r += warmSide * 0.56 + coolSide * 0.28
    g += warmSide * 0.42 + coolSide * 0.34
    b += warmSide * 0.3 + coolSide * 0.52

    // Crisp but controlled front-3/4 golden key specular accent
    const keyDot = Math.max(0, dx * 0.62 + dy * 0.44 + dz * 0.65)
    const keySpec = Math.pow(keyDot, 14) * 0.55 + Math.pow(keyDot, 72) * 0.85
    r += keySpec * 1.08
    g += keySpec * 0.9
    b += keySpec * 0.74

    // Subtle cool twilight rim gleam to separate dark cars cleanly from the backdrop
    const rimDot = Math.max(0, -dx * 0.58 + dy * 0.28 - dz * 0.76)
    const rimSpec = Math.pow(rimDot, 10) * 0.48
    r += rimSpec * 0.62
    g += rimSpec * 0.76
    b += rimSpec * 1.15

    return [r, g, b]
  }

  if (preset === 'night') {
    const up = smoothstep(0.0, 0.6, dy)
    let r = mix(0.24, 0.06, up)
    let g = mix(0.22, 0.08, up)
    let b = mix(0.34, 0.16, up)
    const ground = smoothstep(0.04, -0.14, dy)
    r = mix(r, 0.08, ground)
    g = mix(g, 0.08, ground)
    b = mix(b, 0.12, ground)

    // Smooth sodium/LED streetlight pools along the horizon
    const lamps = Math.pow(0.5 + 0.5 * Math.sin(az * 8 + 0.6), 4)
    const lampBand = smoothstep(0.02, 0.2, dy) * (1 - smoothstep(0.22, 0.46, dy)) * lamps
    r += lampBand * 0.95
    g += lampBand * 0.72
    b += lampBand * 0.5

    // Overhead moonlight sheen so dark bodies read clearly at night
    const moon = Math.pow(Math.max(0, dx * 0.4 + dy * 0.88 - dz * 0.25), 14)
    r += moon * 0.6
    g += moon * 0.7
    b += moon * 0.95
    return [r, g, b]
  }

  if (preset === 'daylight') {
    const daySun = Math.max(0, dx * 0.52 + dy * 0.74 - dz * 0.42)
    const up = smoothstep(0.0, 0.75, dy)
    let r = mix(0.76, 0.28, up)
    let g = mix(0.82, 0.48, up)
    let b = mix(0.92, 0.82, up)

    const ridge = 0.03 + 0.015 * Math.sin(az * 7)
    const aboveRidge = smoothstep(ridge - 0.04, ridge + 0.05, dy)
    const groundR = mix(0.28, 0.16, smoothstep(-0.05, -0.65, dy))
    const groundG = mix(0.29, 0.17, smoothstep(-0.05, -0.65, dy))
    const groundB = mix(0.32, 0.2, smoothstep(-0.05, -0.65, dy))
    r = mix(groundR, r, aboveRidge)
    g = mix(groundG, g, aboveRidge)
    b = mix(groundB, b, aboveRidge)

    const sunSpec = Math.pow(daySun, 28) * 0.65 + Math.pow(daySun, 180) * 1.4
    r += sunSpec * 1.04
    g += sunSpec * 1.0
    b += sunSpec * 0.94
    return [r, g, b]
  }

  // 'sunset' (default Bay Area golden dusk matching src/sky.ts) & 'dusk'
  // Calibrated cleanly for NoToneMapping driving scenes: rich warm-to-violet
  // sky reflections with zero clipped white slabs or black holes.
  const duskScale = preset === 'dusk' ? 0.8 : 1.0
  const warm = smoothstep(-0.35, 0.95, dx * sx + dz * sz)
  const h = Math.max(0, dy)
  const t = h + 0.045 * (1 - warm)

  let sr = mix(0.95, 0.82, smoothstep(0.03, 0.18, t))
  let sg = mix(0.56, 0.36, smoothstep(0.03, 0.18, t))
  let sb = mix(0.38, 0.44, smoothstep(0.03, 0.18, t))

  const s2 = smoothstep(0.14, 0.3, t)
  sr = mix(sr, 0.46, s2)
  sg = mix(sg, 0.28, s2)
  sb = mix(sb, 0.54, s2)

  const s3 = smoothstep(0.26, 0.52, t)
  sr = mix(sr, 0.18, s3)
  sg = mix(sg, 0.2, s3)
  sb = mix(sb, 0.44, s3)

  const s4 = smoothstep(0.48, 0.92, t)
  sr = mix(sr, 0.12, s4)
  sg = mix(sg, 0.15, s4)
  sb = mix(sb, 0.32, s4)

  // Warm golden horizon glow toward the East Bay sun
  const sunGlow = Math.exp(-3.0 * Math.max(0, 1 - sunDot)) * (1 - smoothstep(0.2, 0.5, h))
  sr += sunGlow * 0.48
  sg += sunGlow * 0.28
  sb += sunGlow * 0.14

  // Gentle overhead cloud sheen so hood & roof contours read smoothly
  const ribbon = smoothstep(0.25, 0.42, dy) * (1 - smoothstep(0.45, 0.72, dy))
  sr += ribbon * mix(0.18, 0.32, warm)
  sg += ribbon * mix(0.16, 0.22, warm)
  sb += ribbon * mix(0.28, 0.2, warm)

  // Controlled clearcoat sun highlight (sharp glint without clipping whole panels white)
  const sunPos = Math.max(0, sunDot)
  const corona = Math.pow(sunPos, 28) * 0.52 + Math.pow(sunPos, 180) * 1.45
  sr += corona * 1.12
  sg += corona * 0.86
  sb += corona * 0.58

  // Smooth East Bay foothills horizon + warm dusk asphalt bounce (never pitch black)
  const ridge = 0.04 + 0.016 * Math.sin(az * 7 + 0.4)
  const skyMask = smoothstep(ridge - 0.04, ridge + 0.05, dy)
  const groundFade = smoothstep(-0.7, -0.04, dy)
  const gr = mix(0.22, 0.3 + 0.1 * warm, groundFade)
  const gg = mix(0.2, 0.24 + 0.06 * warm, groundFade)
  const gb = mix(0.26, 0.3, groundFade)

  const r = mix(gr, sr, skyMask) * duskScale
  const g = mix(gg, sg, skyMask) * duskScale
  const b = mix(gb, sb, skyMask) * duskScale
  return [r, g, b]
}

function buildEquirectEnv(preset: EnvPreset): T.DataTexture {
  const width = 512
  const height = 256
  const data = new Uint16Array(width * height * 4)
  const toHalf = T.DataUtils.toHalfFloat
  const oneHalf = toHalf(1)

  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / height
    const phi = (v - 0.5) * Math.PI
    const cosPhi = Math.cos(phi)
    const dy = Math.sin(phi)
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width
      const theta = (u - 0.5) * Math.PI * 2
      const dx = Math.sin(theta) * cosPhi
      const dz = -Math.cos(theta) * cosPhi
      const [r, g, b] = samplePresetRadiance(preset, dx, dy, dz)
      const idx = (y * width + x) * 4
      data[idx] = toHalf(r)
      data[idx + 1] = toHalf(g)
      data[idx + 2] = toHalf(b)
      data[idx + 3] = oneHalf
    }
  }

  const tex = new T.DataTexture(data, width, height, T.RGBAFormat, T.HalfFloatType)
  tex.mapping = T.EquirectangularReflectionMapping
  tex.colorSpace = T.LinearSRGBColorSpace
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearFilter
  tex.wrapS = T.RepeatWrapping
  tex.wrapT = T.ClampToEdgeWrapping
  tex.generateMipmaps = false
  tex.userData.sharedTexture = true
  tex.needsUpdate = true
  return tex
}

/**
 * Returns a cached procedural HDR equirectangular environment texture suitable
 * for `material.envMap` or `scene.environment`. Three.js automatically PMREMs
 * equirectangular maps on first render.
 */
export function getAutomotiveEnvMap(preset: EnvPreset = 'sunset'): T.Texture {
  let tex = envCache.get(preset)
  if (!tex) {
    tex = buildEquirectEnv(preset)
    envCache.set(preset, tex)
  }
  return tex
}

/**
 * Compiles and attaches a driving-mode PMREM CubeUV environment map onto the
 * active driving scene (reusing the procedural HDR equirectangular presets).
 */
export function createDrivingEnvironment(
  scene: T.Scene,
  renderer: T.WebGLRenderer,
  preset: EnvPreset = 'sunset',
  intensity = 0.85,
): { envMap: T.Texture; setIntensity: (value: number) => void; dispose: () => void } {
  const pmrem = new T.PMREMGenerator(renderer)
  pmrem.compileEquirectangularShader()
  const raw = getAutomotiveEnvMap(preset)
  const rt = pmrem.fromEquirectangular(raw)
  pmrem.dispose()

  rt.texture.userData.sharedTexture = true
  const prevEnv = scene.environment
  const prevIntensity = scene.environmentIntensity
  scene.environment = rt.texture
  scene.environmentIntensity = intensity

  return {
    envMap: rt.texture,
    setIntensity(value: number) {
      scene.environmentIntensity = value
    },
    dispose() {
      if (scene.environment === rt.texture) {
        scene.environment = prevEnv
        scene.environmentIntensity = prevIntensity
      }
      rt.dispose()
    },
  }
}

/**
 * Configures a WebGL studio turntable scene with a PMREM-compiled dusk showroom
 * environment map and balanced 3-point automotive key/rim/fill lighting rig.
 * Designed for `src/garage.ts` and thumbnail baking.
 */
export function applyStudioEnvironment(
  scene: T.Scene,
  renderer: T.WebGLRenderer,
  preset: EnvPreset = 'studio',
): { envMap: T.Texture; dispose: () => void } {
  const pmrem = new T.PMREMGenerator(renderer)
  pmrem.compileEquirectangularShader()
  const raw = getAutomotiveEnvMap(preset)
  const rt = pmrem.fromEquirectangular(raw)
  pmrem.dispose()

  const prevEnv = scene.environment
  scene.environment = rt.texture

  for (const child of [...scene.children]) {
    if (child.userData?.automotiveStudioRig) scene.remove(child)
  }

  const rig = new T.Group()
  rig.name = 'automotive-studio-rig'
  rig.userData.automotiveStudioRig = true

  // Balanced showroom lighting so OEM paint stays rich & saturated without chalky white blowout
  const key = new T.DirectionalLight(0xffe6cc, 1.15)
  key.position.set(5.5, 6.2, -3.8)
  const rim = new T.DirectionalLight(0xaac2ff, 0.72)
  rim.position.set(-5.2, 3.6, 5.2)
  const hemi = new T.HemisphereLight(0xf2ecff, 0x5c5476, 0.85)
  rig.add(key, rim, hemi)
  scene.add(rig)

  return {
    envMap: rt.texture,
    dispose() {
      if (scene.environment === rt.texture) scene.environment = prevEnv
      scene.remove(rig)
      rt.dispose()
    },
  }
}

function getCarbonMaps(): { map: T.CanvasTexture; bump: T.CanvasTexture } | undefined {
  if (carbonMapCache) return carbonMapCache
  if (typeof document === 'undefined') return undefined
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')
  if (!g) return undefined
  g.fillStyle = '#181a21'
  g.fillRect(0, 0, 64, 64)
  for (let y = 0; y < 64; y += 8) {
    for (let x = 0; x < 64; x += 8) {
      const diag = ((x + y) / 8) % 2 === 0
      g.fillStyle = diag ? '#2b2f3c' : '#12141a'
      g.fillRect(x, y, 6, 4)
      g.fillStyle = diag ? '#12141a' : '#252935'
      g.fillRect(x + 2, y + 4, 6, 4)
    }
  }
  const map = new T.CanvasTexture(c)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.repeat.set(16, 16)
  map.colorSpace = T.SRGBColorSpace
  map.userData.sharedTexture = true
  const bump = new T.CanvasTexture(c)
  bump.wrapS = bump.wrapT = T.RepeatWrapping
  bump.repeat.set(16, 16)
  bump.userData.sharedTexture = true
  carbonMapCache = { map, bump }
  return carbonMapCache
}

// Physically calibrated automotive clearcoat PBR paint values.
// Never uses UV-based normalMap so UV-less community GLB meshes shade silky-smooth.
function finishParams(finish: PaintFinish | undefined) {
  switch (finish) {
    case 'solid':
      return { metalness: 0.04, roughness: 0.22, clearcoat: 1.0, clearcoatRoughness: 0.06, iridescence: 0, env: 0.72 }
    case 'pearl':
      return { metalness: 0.16, roughness: 0.25, clearcoat: 1.0, clearcoatRoughness: 0.055, iridescence: 0.16, env: 0.76 }
    case 'satin':
      return { metalness: 0.32, roughness: 0.36, clearcoat: 0.22, clearcoatRoughness: 0.32, iridescence: 0, env: 0.84 }
    case 'matte':
      return { metalness: 0.08, roughness: 0.66, clearcoat: 0.0, clearcoatRoughness: 0.5, iridescence: 0, env: 0.46 }
    case 'metallic':
    default:
      return { metalness: 0.26, roughness: 0.28, clearcoat: 1.0, clearcoatRoughness: 0.055, iridescence: 0, env: 0.8 }
  }
}

export function applyPaintSwatch(
  material: T.MeshPhysicalMaterial,
  hex: string,
  swatch?: Partial<PaintSwatch>,
): void {
  const col = new T.Color(hex)
  material.color.copy(col)
  const p = finishParams(swatch?.finish ?? 'metallic')
  material.metalness = swatch?.metalness ?? p.metalness
  material.roughness = swatch?.roughness ?? p.roughness
  material.clearcoat = swatch?.clearcoat ?? p.clearcoat
  material.clearcoatRoughness = p.clearcoatRoughness
  material.iridescence = p.iridescence
  material.iridescenceIOR = 1.36
  material.ior = 1.5
  material.reflectivity = 0.85
  material.normalMap = null

  // Boost clearcoat reflection gently on black/dark paints; tame on pure white paints
  const luma = col.r * 0.299 + col.g * 0.587 + col.b * 0.114
  const lumaScale = luma < 0.08 ? 1.25 : luma > 0.72 ? 0.82 : 1.0
  material.envMapIntensity = p.env * lumaScale
  material.needsUpdate = true
}

/**
 * Classifies a GLB material name + mesh name into a canonical AutomotiveSlot.
 * Explicit per-car `materialMap` overrides always take highest priority.
 */
export function classifyMaterialSlot(
  materialName: string,
  meshName: string,
  explicitMap?: Record<string, AutomotiveSlot>,
): AutomotiveSlot {
  if (explicitMap) {
    if (Object.hasOwn(explicitMap, materialName)) return explicitMap[materialName]
    const lowMat = materialName.toLowerCase()
    for (const [k, v] of Object.entries(explicitMap)) {
      if (k.toLowerCase() === lowMat) return v
    }
    if (Object.hasOwn(explicitMap, meshName)) return explicitMap[meshName]
  }

  const key = `${materialName} ${meshName}`.toLowerCase()
  if (/paint_secondary|secondary_paint|roof_paint|two_tone|accent_paint|stripe/.test(key)) return 'paint_secondary'
  if (/headlight_lens|lamp_lens|glass_clear|clear_glass|lens_clear|light_cover/.test(key)) return 'glass_clear'
  if (/light_head|headlight|headlamp|head_lamp|front_lamp|drl|foglight|fog_light/.test(key)) return 'light_head'
  if (/light_tail|taillight|taillamp|tail_lamp|brake_light|brakelight|brake_lamp|rear_light|rear_lamp|stoplight|lightbar_rear/.test(key)) return 'light_tail'
  if (/light_amber|indicator|turn_signal|blinker|sidemarker|amber/.test(key)) return 'light_amber'
  if (/light_reverse|reverse_light|backup_light/.test(key)) return 'light_reverse'
  if (/caliper|brembo/.test(key)) return 'caliper'
  if (/brake_disc|rotor|brake_disk|disc_brake/.test(key)) return 'brake_disc'
  if (/tire|tyre|tread|sidewall/.test(key)) return 'tire'
  if (/(?:^|[\s._-])rim(?:$|[\s._-]|mtl|s)|wheel_alloy|alloy|spoke|hubcap|wheel_metal|wheel_rim/.test(key)) return 'rim'
  if (/carbon|cf_|kevlar/.test(key)) return 'carbon'
  if (/exhaust|muffler|tailpipe/.test(key)) return 'exhaust'
  if (/chrome|mirror_glass|badge|emblem|logo|silver_trim|brightwork/.test(key)) return 'chrome'
  if (/glass|window|windshield|windscreen|sunroof|glazing/.test(key)) return 'glass'
  if (/interior|cabin|seat|dash|cockpit|steering/.test(key)) return 'interior'
  if (/undercarriage|underbody|chassis|floorpan|wheelwell|arch_liner/.test(key)) return 'undercarriage'
  if (/trim|grille|grill|plastic|diffuser|splitter|vent|wiper|rubber|seal|molding|black_gloss|pillar_black|mudflap|bumper_black|license/.test(key))
    return 'trim'
  if (/paint|car_paint|carpaint|body_color|clearcoat|exterior|hood|bonnet|fender|door|roof|trunk|bumper|spoiler|wing|shell|chassis_body|\bbody\b/.test(key))
    return 'paint'
  return 'trim'
}

export function createAutomotiveMaterialSet(options: AutomotiveMaterialOptions): AutomotiveMaterialSet {
  const envMap = options.envMap !== undefined ? options.envMap : getAutomotiveEnvMap(options.preset ?? 'sunset')
  const carbon = getCarbonMaps()

  const paint = new T.MeshPhysicalMaterial({ envMap, side: T.DoubleSide })
  applyPaintSwatch(paint, options.paintHex, options.paintSwatch)

  const paintSecondary = new T.MeshPhysicalMaterial({ envMap, side: T.DoubleSide })
  applyPaintSwatch(paintSecondary, options.secondaryHex ?? '#161820', { finish: 'solid' })

  const opaqueGlass = options.opaqueGlass ?? false
  const glass = new T.MeshPhysicalMaterial({
    color: new T.Color('#090f1c'),
    metalness: 0.08,
    roughness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    reflectivity: 0.9,
    ior: 1.52,
    envMap,
    envMapIntensity: 1.15,
    side: T.DoubleSide,
    transparent: !opaqueGlass,
    opacity: opaqueGlass ? 1.0 : 0.88,
  })

  const glassClear = new T.MeshPhysicalMaterial({
    color: new T.Color('#d2e0f2'),
    metalness: 0.04,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    ior: 1.5,
    envMap,
    envMapIntensity: 1.2,
    side: T.DoubleSide,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  })

  const chrome = new T.MeshPhysicalMaterial({
    color: new T.Color('#dce2ec'),
    metalness: 0.92,
    roughness: 0.11,
    clearcoat: 0.35,
    envMap,
    envMapIntensity: 1.18,
    side: T.DoubleSide,
  })

  const exhaust = new T.MeshPhysicalMaterial({
    color: new T.Color('#bcc2cc'),
    metalness: 0.88,
    roughness: 0.22,
    envMap,
    envMapIntensity: 1.05,
    side: T.DoubleSide,
  })

  const trim = new T.MeshPhysicalMaterial({
    color: new T.Color('#191b23'),
    metalness: 0.06,
    roughness: 0.48,
    clearcoat: 0.1,
    clearcoatRoughness: 0.38,
    envMap,
    envMapIntensity: 0.65,
    side: T.DoubleSide,
  })

  const carbonMat = new T.MeshPhysicalMaterial({
    color: new T.Color('#22252e'),
    map: carbon?.map ?? null,
    bumpMap: carbon?.bump ?? null,
    bumpScale: 0.004,
    metalness: 0.22,
    roughness: 0.3,
    clearcoat: 0.85,
    clearcoatRoughness: 0.1,
    envMap,
    envMapIntensity: 0.9,
    side: T.DoubleSide,
  })

  const carbonNoUv = new T.MeshPhysicalMaterial({
    color: new T.Color('#1e212a'),
    metalness: 0.24,
    roughness: 0.32,
    clearcoat: 0.85,
    clearcoatRoughness: 0.1,
    envMap,
    envMapIntensity: 0.85,
    side: T.DoubleSide,
  })

  const tire = new T.MeshPhysicalMaterial({
    color: new T.Color('#1b1c23'),
    metalness: 0.0,
    roughness: 0.86,
    clearcoat: 0.0,
    envMap,
    envMapIntensity: 0.35,
    side: T.DoubleSide,
  })

  const rim = new T.MeshPhysicalMaterial({
    color: new T.Color('#bcc2cf'),
    metalness: 0.78,
    roughness: 0.24,
    clearcoat: 0.35,
    clearcoatRoughness: 0.14,
    envMap,
    envMapIntensity: 1.02,
    side: T.DoubleSide,
  })

  const brakeDisc = new T.MeshPhysicalMaterial({
    color: new T.Color('#8c929e'),
    metalness: 0.82,
    roughness: 0.34,
    envMap,
    envMapIntensity: 0.92,
    side: T.DoubleSide,
  })

  const caliper = new T.MeshPhysicalMaterial({
    color: new T.Color(options.caliperColor ?? '#cc221c'),
    metalness: 0.28,
    roughness: 0.3,
    clearcoat: 0.68,
    clearcoatRoughness: 0.14,
    envMap,
    envMapIntensity: 0.85,
    side: T.DoubleSide,
  })

  const lightHead = new T.MeshPhysicalMaterial({
    color: new T.Color('#8e9ab0'),
    emissive: new T.Color('#d8e8ff'),
    emissiveIntensity: 0.85,
    metalness: 0.42,
    roughness: 0.1,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    envMap,
    envMapIntensity: 1.15,
    side: T.DoubleSide,
  })

  const lightTail = new T.MeshPhysicalMaterial({
    color: new T.Color('#8f0e10'),
    emissive: new T.Color('#ff1c14'),
    emissiveIntensity: 0.92,
    metalness: 0.1,
    roughness: 0.12,
    clearcoat: 1.0,
    envMap,
    envMapIntensity: 0.9,
    side: T.DoubleSide,
  })

  const lightAmber = new T.MeshPhysicalMaterial({
    color: new T.Color('#bd5c0a'),
    emissive: new T.Color('#ff8c1a'),
    emissiveIntensity: 0.95,
    metalness: 0.08,
    roughness: 0.14,
    clearcoat: 0.85,
    envMap,
    envMapIntensity: 0.85,
    side: T.DoubleSide,
  })

  const lightReverse = new T.MeshPhysicalMaterial({
    color: new T.Color('#c8d0dc'),
    emissive: new T.Color('#ffffff'),
    emissiveIntensity: 0.15,
    metalness: 0.16,
    roughness: 0.14,
    clearcoat: 0.85,
    envMap,
    envMapIntensity: 0.9,
    side: T.DoubleSide,
  })

  const interior = new T.MeshPhysicalMaterial({
    color: new T.Color('#13141b'),
    metalness: 0.04,
    roughness: 0.88,
    envMap,
    envMapIntensity: 0.3,
    side: T.DoubleSide,
  })

  const undercarriage = new T.MeshPhysicalMaterial({
    color: new T.Color('#0a0b0f'),
    metalness: 0.05,
    roughness: 0.94,
    envMap,
    envMapIntensity: 0.18,
    side: T.DoubleSide,
  })

  const slots: Record<AutomotiveSlot, T.MeshPhysicalMaterial> = {
    paint,
    paint_secondary: paintSecondary,
    glass,
    glass_clear: glassClear,
    chrome,
    trim,
    carbon: carbonMat,
    tire,
    rim,
    brake_disc: brakeDisc,
    caliper,
    light_head: lightHead,
    light_tail: lightTail,
    light_amber: lightAmber,
    light_reverse: lightReverse,
    interior,
    undercarriage,
    exhaust,
  }

  const all = [...Object.values(slots), carbonNoUv]
  const baseIntensities = new Map<T.MeshPhysicalMaterial, number>()
  for (const m of all) baseIntensities.set(m, m.envMapIntensity)

  const paintMaterials = [paint]
  const tailMaterials = [lightTail]
  const reverseMaterials = [lightReverse]

  return {
    slots,
    carbonNoUv,
    paintMaterials,
    tailMaterials,
    reverseMaterials,
    setPaint(hex: string, swatch?: Partial<PaintSwatch>) {
      for (const m of paintMaterials) {
        applyPaintSwatch(m, hex, swatch)
        baseIntensities.set(m, m.envMapIntensity)
      }
    },
    setBraking(braking: boolean, reversing = false) {
      for (const m of tailMaterials) {
        m.emissive.set(braking ? '#ff4a26' : '#ff1c14')
        m.emissiveIntensity = braking ? 2.5 : 0.92
      }
      for (const m of reverseMaterials) {
        m.emissiveIntensity = reversing ? 1.85 : 0.15
      }
    },
    setEnvMap(nextEnv: T.Texture | null, intensityScale = 1.0) {
      for (const m of all) {
        m.envMap = nextEnv
        m.envMapIntensity = (baseIntensities.get(m) ?? 1.0) * intensityScale
        m.needsUpdate = true
      }
    },
    dispose() {
      for (const m of all) m.dispose()
    },
  }
}

/**
 * Soft contact-shadow ground plane for GLB exteriors (matches road + studio AO).
 */
export function createContactShadow(width: number, length: number, track: number, wheelbase: number): T.Mesh {
  const scaleX = width * 1.32
  const scaleZ = length * 1.24
  const mat = new T.ShaderMaterial({
    uniforms: {
      axles: { value: new T.Vector2(track / scaleX, wheelbase / scaleZ) },
    },
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    vertexShader: /* glsl */ `
      varying vec2 p;
      void main() {
        p = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec2 axles;
      varying vec2 p;
      void main() {
        vec2 toTire = (abs(p) - axles) * vec2(5.2, 8.2);
        float contact = 1.0 - smoothstep(0.14, 0.96, length(toTire));
        float base = 1.0 - smoothstep(0.16, 1.0, length(pow(abs(p), vec2(2.4))));
        float alpha = max(0.62 * base, 0.88 * contact);
        gl_FragColor = vec4(0.025, 0.018, 0.055, alpha);
      }`,
  })
  const mesh = new T.Mesh(new T.PlaneGeometry(scaleX, scaleZ), mat)
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = 0.008
  mesh.renderOrder = -1
  mesh.name = 'contact-shadow'
  return mesh
}
