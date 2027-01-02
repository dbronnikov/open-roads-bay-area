import * as T from 'three'
import { createDrivingEnvironment, type EnvPreset } from './cars/automotiveShader.ts'

export interface LookdevController {
  envMap: T.Texture
  preset: EnvPreset
  updateShadow: (focusX: number, focusY: number, focusZ: number, forwardX: number, forwardZ: number) => void
  setWetness: (wetness: number) => void
  setEnvScale: (scale: number) => void
  setWeather: (wetness: number, envScale: number, overcast: number, fogColor?: T.Color) => void
  dispose: () => void
}

let cachedNoise: T.DataTexture | undefined
let cachedFoliageAtlas: T.DataTexture | undefined

/**
 * Tileable 256x256 4-channel procedural surface noise texture:
 *   R = smooth bilinear value noise (macro patches, plaster waves, puddles)
 *   G = fine micro-grain noise (asphalt aggregate, stucco stipple, concrete broom)
 *   B = phase-shifted medium value noise (tile/shingle variation, secondary masks)
 *   A = crisp high-frequency mineral sparkle / coarse grit
 */
export function getSurfaceNoiseTexture(): T.DataTexture {
  if (cachedNoise) return cachedNoise
  const size = 256
  const data = new Uint8Array(size * size * 4)

  const hash2 = (x: number, y: number, seed: number) => {
    let n = Math.imul(x & 255, 374761393) + Math.imul(y & 255, 668265263) + Math.imul(seed, 1442695041)
    n = Math.imul(n ^ (n >>> 13), 1274126177)
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296
  }

  const valueNoise = (x: number, y: number, period: number, seed: number) => {
    const gx = (x / size) * period
    const gy = (y / size) * period
    const x0 = Math.floor(gx)
    const y0 = Math.floor(gy)
    const fx = gx - x0
    const fy = gy - y0
    const ux = fx * fx * (3 - 2 * fx)
    const uy = fy * fy * (3 - 2 * fy)
    const x1 = (x0 + 1) % period
    const y1 = (y0 + 1) % period
    const a = hash2(x0 % period, y0 % period, seed)
    const b = hash2(x1, y0 % period, seed)
    const c = hash2(x0 % period, y1, seed)
    const d = hash2(x1, y1, seed)
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4
      const r =
        valueNoise(x, y, 8, 11) * 0.56 +
        valueNoise(x, y, 16, 23) * 0.29 +
        valueNoise(x, y, 32, 41) * 0.15
      const g = valueNoise(x, y, 64, 71) * 0.48 + hash2(x, y, 97) * 0.52
      const b =
        valueNoise(x + 73, y + 149, 12, 131) * 0.62 +
        valueNoise(x + 19, y + 51, 24, 157) * 0.38
      const a = hash2(x, y, 211)
      data[idx] = Math.round(r * 255)
      data[idx + 1] = Math.round(g * 255)
      data[idx + 2] = Math.round(b * 255)
      data[idx + 3] = Math.round(a * 255)
    }
  }

  const tex = new T.DataTexture(data, size, size, T.RGBAFormat)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.userData.sharedTexture = true
  tex.needsUpdate = true
  cachedNoise = tex
  return tex
}

/**
 * Pure deterministic 512x512 2x2 botanical foliage & bark atlas (zero DOM deps):
 *   Tile (0,0) u:[0.0,0.5] v:[0.0,0.5] — Oak / Sycamore multi-leaf sprig cutout
 *   Tile (1,0) u:[0.5,1.0] v:[0.0,0.5] — Cypress / Evergreen needle-fan spray cutout
 *   Tile (0,1) u:[0.0,0.5] v:[0.5,1.0] — Ornamental broadleaf shrub spray cutout
 *   Tile (1,1) u:[0.5,1.0] v:[0.5,1.0] — Opaque furrowed California bark & palm grain
 * RGB channels carry high-value neutral shading (multiplied by species vertexColors).
 * Transparent background pixels are pre-filled with leaf luminance to prevent dark mip halos.
 */
export function getFoliageAtlasTexture(): T.DataTexture {
  if (cachedFoliageAtlas) return cachedFoliageAtlas
  const size = 512
  const tile = 256
  const data = new Uint8Array(size * size * 4)

  const hash = (a: number, b: number, seed: number) => {
    let n = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(seed | 0, 1442695041)
    n = Math.imul(n ^ (n >>> 13), 1274126177)
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296
  }

  const smoothNoise = (u: number, v: number, freq: number, seed: number) => {
    const gx = u * freq
    const gy = v * freq
    const x0 = Math.floor(gx)
    const y0 = Math.floor(gy)
    const fx = gx - x0
    const fy = gy - y0
    const ux = fx * fx * (3 - 2 * fx)
    const uy = fy * fy * (3 - 2 * fy)
    const p = Math.max(1, Math.round(freq))
    const a = hash(((x0 % p) + p) % p, ((y0 % p) + p) % p, seed)
    const b = hash((((x0 + 1) % p) + p) % p, ((y0 % p) + p) % p, seed)
    const c = hash(((x0 % p) + p) % p, (((y0 + 1) % p) + p) % p, seed)
    const d = hash((((x0 + 1) % p) + p) % p, (((y0 + 1) % p) + p) % p, seed)
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy
  }

  // Helper to paint an oriented pointed oval / scalloped leaf blade into a tile
  interface Leaf {
    cx: number
    cy: number
    ca: number
    sa: number
    len: number
    wid: number
    shade: number
    serrate: number
    phase: number
  }

  const buildSprigLeaves = (count: number, seed: number, innerR: number, outerR: number, minLen: number, maxLen: number, aspect: number, serrate: number): Leaf[] => {
    const leaves: Leaf[] = []
    for (let i = 0; i < count; i++) {
      const t = i / count
      const angle = i * 2.399963 + (hash(i, 1, seed) - 0.5) * 0.42
      const dist = innerR + (outerR - innerR) * Math.sqrt(t) * (0.86 + hash(i, 2, seed) * 0.24)
      const cx = 0.5 + Math.cos(angle) * dist
      const cy = 0.5 + Math.sin(angle) * dist
      const leafAng = angle + (hash(i, 3, seed) - 0.5) * 0.85
      const len = minLen + (maxLen - minLen) * (0.65 + 0.35 * (1 - t * 0.5)) * (0.82 + hash(i, 4, seed) * 0.36)
      const wid = len * aspect * (0.85 + hash(i, 5, seed) * 0.32)
      const shade = 0.58 + 0.44 * t + (hash(i, 6, seed) - 0.5) * 0.14
      leaves.push({
        cx,
        cy,
        ca: Math.cos(leafAng),
        sa: Math.sin(leafAng),
        len,
        wid,
        shade,
        serrate,
        phase: hash(i, 7, seed) * 6.283185,
      })
    }
    return leaves
  }

  const oakLeaves = buildSprigLeaves(46, 101, 0.04, 0.34, 0.105, 0.155, 0.58, 0.14)
  const shrubLeaves = buildSprigLeaves(54, 307, 0.03, 0.33, 0.088, 0.132, 0.68, 0.06)

  // Cypress / evergreen fan spray blades (upward-fanned feathery tufts)
  const cypressBlades: Leaf[] = []
  for (let i = 0; i < 48; i++) {
    const t = i / 48
    const ang = -Math.PI * 0.5 + (hash(i, 1, 509) - 0.5) * 2.55
    const dist = 0.04 + 0.32 * Math.sqrt(t)
    const cx = 0.5 + Math.cos(ang) * dist * 0.92
    const cy = 0.5 + Math.sin(ang) * dist * 0.98
    const fanAng = ang + (hash(i, 2, 509) - 0.5) * 0.65
    const len = (0.115 + hash(i, 3, 509) * 0.07) * (1 - 0.25 * t)
    const wid = len * (0.28 + hash(i, 4, 509) * 0.12)
    cypressBlades.push({
      cx,
      cy,
      ca: Math.cos(fanAng),
      sa: Math.sin(fanAng),
      len,
      wid,
      shade: 0.56 + 0.44 * t + (hash(i, 5, 509) - 0.5) * 0.16,
      serrate: 0.24,
      phase: hash(i, 6, 509) * 6.283185,
    })
  }

  const paintLeafTile = (ox: number, oy: number, leaves: Leaf[], coreR: number, seed: number) => {
    for (let ly = 0; ly < tile; ly++) {
      const v = (ly + 0.5) / tile
      const py = oy + ly
      for (let lx = 0; lx < tile; lx++) {
        const u = (lx + 0.5) / tile
        const px = ox + lx
        const idx = (py * size + px) * 4

        // Keep 3px transparent safety border along tile edges to eliminate mip bleed across quadrants
        const edgeFade = lx < 3 || lx >= tile - 3 || ly < 3 || ly >= tile - 3
        const dxC = u - 0.5
        const dyC = v - 0.5
        const radC = Math.hypot(dxC, dyC)

        let alpha = 0
        let lum = 0.78 // pre-filled neutral bright leaf tone prevents dark alpha-edge mip halos

        if (!edgeFade) {
          // Solid inner cluster core so crown interiors never show gaps
          const core = 1 - Math.max(0, Math.min(1, (radC - coreR) / 0.08))
          if (core > 0.01) {
            alpha = core
            lum = 0.56 + 0.16 * smoothNoise(u, v, 14, seed + 17)
          }
          for (let k = 0; k < leaves.length; k++) {
            const lf = leaves[k]
            const rx = u - lf.cx
            const ry = v - lf.cy
            // Quick reject
            if (Math.abs(rx) > lf.len * 1.15 || Math.abs(ry) > lf.len * 1.15) continue
            const along = rx * lf.ca + ry * lf.sa
            const across = -rx * lf.sa + ry * lf.ca
            const na = along / lf.len
            if (na < -1 || na > 1) continue
            const env = Math.max(0.08, Math.cos(na * Math.PI * 0.5) * (1 - 0.18 * na))
            const lobe = 1 + lf.serrate * Math.sin(na * 9.5 + lf.phase)
            const halfW = lf.wid * env * lobe
            const dEdge = Math.abs(across) / Math.max(0.004, halfW)
            if (dEdge <= 1.0) {
              const cov = Math.min(1, (1 - dEdge) * 5.2)
              if (cov > 0.02) {
                const midrib = Math.exp(-Math.pow(across / Math.max(0.003, lf.wid * 0.12), 2))
                const tipBright = 0.86 + 0.24 * (na * 0.5 + 0.5)
                const bladeShade = lf.shade * tipBright * (1 - midrib * 0.12)
                const grain = 0.94 + 0.12 * smoothNoise(u, v, 28, seed + 31)
                const val = Math.min(1, Math.max(0.36, bladeShade * grain))
                // Later outer leaves overlap earlier inner leaves smoothly
                lum = lum * (1 - cov) + val * cov
                alpha = Math.max(alpha, cov)
              }
            }
          }
        }

        const cByte = Math.round(Math.min(1, Math.max(0.3, lum)) * 255)
        const aByte = alpha > 0.5 ? 255 : Math.round(alpha * 255)
        data[idx] = cByte
        data[idx + 1] = cByte
        data[idx + 2] = Math.round(cByte * 0.96)
        data[idx + 3] = aByte
      }
    }
  }

  paintLeafTile(0, 0, oakLeaves, 0.19, 101)
  paintLeafTile(tile, 0, cypressBlades, 0.14, 509)
  paintLeafTile(0, tile, shrubLeaves, 0.21, 307)

  // Tile (1, 1): Opaque furrowed California bark & fibrous palm grain (alpha=255 everywhere)
  for (let ly = 0; ly < tile; ly++) {
    const v = ly / tile
    const py = tile + ly
    for (let lx = 0; lx < tile; lx++) {
      const u = lx / tile
      const px = tile + lx
      const idx = (py * size + px) * 4
      // Deep vertical fissures + wavy bark plates + horizontal palm scar hint
      const warp = (smoothNoise(u, v, 6, 701) - 0.5) * 0.18
      const ridge1 = Math.sin((u + warp) * Math.PI * 16) * 0.5 + 0.5
      const ridge2 = smoothNoise(u * 2.2, v * 0.65, 10, 733)
      const fiber = smoothNoise(u, v, 24, 761)
      const furrow = Math.pow(ridge1, 0.72) * 0.52 + ridge2 * 0.30 + fiber * 0.18
      // Keep neutral-bright luminance (0.52..1.0) so bark vertexColors stay rich brown and palms stay green
      const lum = Math.min(1, Math.max(0.5, 0.54 + furrow * 0.46))
      const cByte = Math.round(lum * 255)
      data[idx] = cByte
      data[idx + 1] = cByte
      data[idx + 2] = cByte
      data[idx + 3] = 255
    }
  }

  const tex = new T.DataTexture(data, size, size, T.RGBAFormat)
  tex.wrapS = tex.wrapT = T.ClampToEdgeWrapping
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.userData.sharedTexture = true
  tex.needsUpdate = true
  cachedFoliageAtlas = tex
  return tex
}

/** Shared global uniforms read by ground, deck, sky, PostFX, architectural, glass, and foliage shaders. */
export const lookdevUniforms = {
  uWetness: { value: 0 },
  uOvercast: { value: 0 },
  uWeatherFog: { value: new T.Color(0xbc95b2) },
  uShadowCenter: { value: new T.Vector3() },
  uShadowRadius: { value: 72 },
  uSunDir: { value: new T.Vector3(0.88, 0.41, -0.20).normalize() },
  uDaylight: { value: 0 },
  uNight: { value: 0 },
  uTime: { value: 0 },
  uPostFx: { value: 0 },
  uSurfaceNoise: { value: getSurfaceNoiseTexture() },
}

const SHADOW_CALL_ORIGINAL =
  'getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] )'

const SHADOW_CALL_FADED =
  'mix( getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ), 1.0, max( smoothstep( 0.74, 0.97, length( ( vDirectionalShadowCoord[ i ].xy - 0.5 ) * 2.0 ) ), smoothstep( 0.92, 0.995, abs( vDirectionalShadowCoord[ i ].z - 0.5 ) * 2.0 ) ) )'

export function patchDirectionalShadowFade(chunk: string): string {
  return chunk.replace(SHADOW_CALL_ORIGINAL, SHADOW_CALL_FADED)
}

const FOLIAGE_WIND_SHIFT = /* glsl */ `
        #ifdef USE_INSTANCING
          vec3 ldInstOrigin = ( modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;
          float ldWindW = smoothstep( 0.22, 0.95, position.y );
          float ldPhase = uTime * 1.45 + ldInstOrigin.x * 0.17 + ldInstOrigin.z * 0.13;
          float ldGust = ( 0.014 + 0.018 * uWetness ) * ldWindW;
          transformed.x += sin( ldPhase ) * ldGust;
          transformed.z += cos( ldPhase * 0.83 + 1.3 ) * ldGust * 0.75;
        #endif`

const FOLIAGE_WIND_VERTEX = /* glsl */ `
        ${FOLIAGE_WIND_SHIFT}
        vec4 ldWp = vec4( transformed, 1.0 );
        vec3 ldWn = objectNormal;
        #ifdef USE_INSTANCING
          ldWp = instanceMatrix * ldWp;
          ldWn = mat3( instanceMatrix ) * ldWn;
        #endif
        ldWp = modelMatrix * ldWp;`

/**
 * Configures global ACESFilmic tone mapping, driving-mode PMREM IBL,
 * mode-calibrated sun/hemisphere/fog lighting, and a texel-snapped
 * player-following directional shadow map.
 */
export function setupDrivingLookdev(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  sun: T.DirectionalLight,
  hemi: T.HemisphereLight,
  options: { daylight: boolean; night: boolean; mobile: boolean },
): LookdevController {
  const { daylight, night, mobile } = options
  const preset: EnvPreset = daylight ? 'daylight' : night ? 'night' : 'sunset'

  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = daylight ? 1.06 : night ? 0.78 : 1.02

  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate = true

  const sunDir = daylight
    ? new T.Vector3(0.52, 0.76, -0.39).normalize()
    : night
      ? new T.Vector3(0.42, 0.85, -0.31).normalize()
      : new T.Vector3(0.88, 0.41, -0.20).normalize()

  const baseEnvIntensity = daylight ? 0.86 : night ? 0.52 : 0.78
  const envHandle = createDrivingEnvironment(scene, renderer, preset, baseEnvIntensity)

  if (daylight) {
    sun.color.setHex(0xfff3df)
    sun.intensity = 2.55
    hemi.color.setHex(0xc4dfff)
    hemi.groundColor.setHex(0x746d63)
    hemi.intensity = 1.12
    scene.fog = new T.FogExp2(0xa7c0df, 0.0019)
  } else if (night) {
    sun.color.setHex(0x9fb8ff)
    sun.intensity = 0.64
    hemi.color.setHex(0x738ec9)
    hemi.groundColor.setHex(0x2a304d)
    hemi.intensity = 0.66
    scene.fog = new T.FogExp2(0x333753, 0.00265)
  } else {
    sun.color.setHex(0xffc992)
    sun.intensity = 2.02
    hemi.color.setHex(0xffe3dc)
    hemi.groundColor.setHex(0x6b5888)
    hemi.intensity = 1.14
    scene.fog = new T.FogExp2(0xbc95b2, 0.00245)
  }

  const mapSize = mobile ? 1024 : 2048
  const radius = mobile ? 48 : 72
  const lead = mobile ? 14 : 22
  const sunDistance = 135

  sun.castShadow = true
  sun.shadow.mapSize.set(mapSize, mapSize)
  sun.shadow.camera.left = -radius
  sun.shadow.camera.right = radius
  sun.shadow.camera.top = radius
  sun.shadow.camera.bottom = -radius
  sun.shadow.camera.near = 10
  sun.shadow.camera.far = 310
  sun.shadow.bias = -0.00035
  sun.shadow.normalBias = 0.048
  sun.shadow.radius = 2.2
  sun.shadow.camera.updateProjectionMatrix()

  if (!sun.target.parent) scene.add(sun.target)

  lookdevUniforms.uSunDir.value.copy(sunDir)
  lookdevUniforms.uShadowRadius.value = radius
  lookdevUniforms.uDaylight.value = daylight ? 1 : 0
  lookdevUniforms.uNight.value = night ? 1 : 0
  lookdevUniforms.uWetness.value = 0
  lookdevUniforms.uOvercast.value = 0
  lookdevUniforms.uPostFx.value = 0
  if (scene.fog instanceof T.FogExp2) lookdevUniforms.uWeatherFog.value.copy(scene.fog.color)

  const worldUp = new T.Vector3(0, 1, 0)
  const xAxis = new T.Vector3().crossVectors(worldUp, sunDir).normalize()
  const yAxis = new T.Vector3().crossVectors(sunDir, xAxis).normalize()
  const texelSize = (2 * radius) / mapSize
  const desired = new T.Vector3()
  const snapped = new T.Vector3()

  function updateShadow(focusX: number, focusY: number, focusZ: number, forwardX: number, forwardZ: number) {
    const fLen = Math.hypot(forwardX, forwardZ)
    const fx = fLen > 1e-4 ? forwardX / fLen : 0
    const fz = fLen > 1e-4 ? forwardZ / fLen : -1
    desired.set(focusX + fx * lead, focusY, focusZ + fz * lead)

    const px = Math.round(desired.dot(xAxis) / texelSize) * texelSize
    const py = Math.round(desired.dot(yAxis) / texelSize) * texelSize
    const pz = desired.dot(sunDir)

    snapped
      .set(0, 0, 0)
      .addScaledVector(xAxis, px)
      .addScaledVector(yAxis, py)
      .addScaledVector(sunDir, pz)

    sun.target.position.copy(snapped)
    sun.position.copy(snapped).addScaledVector(sunDir, sunDistance)
    sun.target.updateMatrixWorld()
    lookdevUniforms.uShadowCenter.value.copy(snapped)
  }

  updateShadow(0, 0, 0, 1, 0)

  return {
    envMap: envHandle.envMap,
    preset,
    updateShadow,
    setWetness(wetness: number) {
      lookdevUniforms.uWetness.value = T.MathUtils.clamp(wetness, 0, 1)
    },
    setEnvScale(scale: number) {
      envHandle.setIntensity(baseEnvIntensity * scale)
    },
    setWeather(wetness: number, envScale: number, overcast: number, fogColor?: T.Color) {
      lookdevUniforms.uWetness.value = T.MathUtils.clamp(wetness, 0, 1)
      lookdevUniforms.uOvercast.value = T.MathUtils.clamp(overcast, 0, 1)
      envHandle.setIntensity(baseEnvIntensity * envScale)
      if (fogColor) lookdevUniforms.uWeatherFog.value.copy(fogColor)
      else if (scene.fog instanceof T.FogExp2) lookdevUniforms.uWeatherFog.value.copy(scene.fog.color)
    },
    dispose() {
      envHandle.dispose()
    },
  }
}

/**
 * Shared procedural PBR architectural material for building stucco walls,
 * masonry trims, fences, and pitched/flat roofs.
 */
export function createArchitecturalMaterial(options?: {
  vertexColors?: boolean
  side?: T.Side
  color?: T.ColorRepresentation
}): T.MeshStandardMaterial {
  const vertexColors = options?.vertexColors ?? false
  const mat = new T.MeshStandardMaterial({
    color: options?.color ?? 0xffffff,
    vertexColors,
    side: options?.side ?? T.DoubleSide,
    roughness: 0.86,
    metalness: 0.02,
    envMapIntensity: 0.56,
  })
  mat.customProgramCacheKey = () => `ld-arch-${vertexColors ? 1 : 0}`
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSurfaceNoise = lookdevUniforms.uSurfaceNoise
    shader.uniforms.uWetness = lookdevUniforms.uWetness
    shader.uniforms.uShadowCenter = lookdevUniforms.uShadowCenter
    shader.uniforms.uShadowRadius = lookdevUniforms.uShadowRadius

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vLdWorldPos;
        varying vec3 vLdWorldNormal;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 ldWp = vec4( transformed, 1.0 );
        vec3 ldWn = objectNormal;
        #ifdef USE_INSTANCING
          ldWp = instanceMatrix * ldWp;
          ldWn = mat3( instanceMatrix ) * ldWn;
        #endif
        ldWp = modelMatrix * ldWp;
        vLdWorldPos = ldWp.xyz;
        vLdWorldNormal = normalize( mat3( modelMatrix ) * ldWn );`,
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uSurfaceNoise;
        uniform float uWetness;
        uniform vec3 uShadowCenter;
        uniform float uShadowRadius;
        varying vec3 vLdWorldPos;
        varying vec3 vLdWorldNormal;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        vec3 ldWN = normalize( vLdWorldNormal ) * ( gl_FrontFacing ? 1.0 : -1.0 );
        float ldCamDist = length( vViewPosition );
        float ldDetailFade = 1.0 - smoothstep( 44.0, 165.0, ldCamDist );
        float ldIsRoof = smoothstep( 0.56, 0.78, ldWN.y );
        float ldIsFlatRoof = smoothstep( 0.96, 0.992, ldWN.y );
        float ldIsSoffit = smoothstep( -0.15, -0.65, ldWN.y );

        vec2 ldWallUV = abs( ldWN.x ) > abs( ldWN.z ) ? vLdWorldPos.zy : vLdWorldPos.xy;
        vec2 ldRoofUV = vLdWorldPos.xz;

        vec4 ldWallMacro = texture2D( uSurfaceNoise, ldWallUV * 0.055 );
        vec4 ldWallFine = texture2D( uSurfaceNoise, ldWallUV * 0.52 );
        vec4 ldWallMicro = texture2D( uSurfaceNoise, ldWallUV * 2.1 );

        float ldCourse = fract( ( vLdWorldPos.x * 0.25 + vLdWorldPos.z * 0.25 + vLdWorldPos.y * 2.9 ) );
        float ldCourseRow = floor( vLdWorldPos.y * 2.9 );
        float ldTab = fract( ( ldRoofUV.x + ldRoofUV.y ) * 1.15 + ldCourseRow * 0.43 );
        float ldShingleStep = smoothstep( 0.0, 0.14, ldCourse ) * ( 1.0 - smoothstep( 0.88, 1.0, ldCourse ) );
        float ldTabGroove = smoothstep( 0.0, 0.06, ldTab ) * ( 1.0 - smoothstep( 0.94, 1.0, ldTab ) );
        vec4 ldRoofNoise = texture2D( uSurfaceNoise, ldRoofUV * 0.18 );
        float ldShingleVar = ( ldRoofNoise.b - 0.5 ) * 0.14 + ( ldShingleStep - 0.5 ) * 0.10;

        float ldWallGrain = ( ldWallFine.g - 0.5 ) * 0.09 + ( ldWallMacro.r - 0.5 ) * 0.08 + ( ldWallMicro.a - 0.5 ) * 0.04;
        float ldRoofGrain = mix( ldShingleVar - ( 1.0 - ldTabGroove ) * 0.06, ( ldRoofNoise.g - 0.5 ) * 0.14, ldIsFlatRoof );
        diffuseColor.rgb *= 1.0 + mix( ldWallGrain, ldRoofGrain, ldIsRoof ) * ( 0.45 + 0.55 * ldDetailFade );

        float ldWallRough = clamp( 0.86 + ( ldWallMacro.r - 0.5 ) * 0.14 + ( ldWallFine.g - 0.5 ) * 0.10, 0.72, 0.96 );
        float ldRoofRough = clamp( mix( 0.80, 0.90, ldIsFlatRoof ) + ( ldRoofNoise.g - 0.5 ) * 0.14, 0.68, 0.96 );
        roughnessFactor = mix( ldWallRough, ldRoofRough, ldIsRoof );
        roughnessFactor = mix( roughnessFactor, roughnessFactor * mix( 0.88, 0.64, ldIsRoof ), uWetness );
        diffuseColor.rgb *= 1.0 - uWetness * mix( 0.08, 0.16, ldIsRoof );`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        if ( ldDetailFade > 0.005 ) {
          float ldEps = 0.09;
          float ldH0 = texture2D( uSurfaceNoise, ldWallUV * 0.85 ).g * 0.65 + ldWallMicro.g * 0.35;
          float ldHx = texture2D( uSurfaceNoise, ( ldWallUV + vec2( ldEps, 0.0 ) ) * 0.85 ).g * 0.65
                     + texture2D( uSurfaceNoise, ( ldWallUV + vec2( ldEps, 0.0 ) ) * 2.1 ).g * 0.35;
          float ldHy = texture2D( uSurfaceNoise, ( ldWallUV + vec2( 0.0, ldEps ) ) * 0.85 ).g * 0.65
                     + texture2D( uSurfaceNoise, ( ldWallUV + vec2( 0.0, ldEps ) ) * 2.1 ).g * 0.35;
          vec2 ldWallGrad = vec2( ldHx - ldH0, ldHy - ldH0 ) * 0.62;
          vec3 ldWallPerturb = abs( ldWN.x ) > abs( ldWN.z )
            ? vec3( 0.0, -ldWallGrad.y, -ldWallGrad.x )
            : vec3( -ldWallGrad.x, -ldWallGrad.y, 0.0 );

          float ldR0 = texture2D( uSurfaceNoise, ldRoofUV * 0.75 ).g;
          float ldRx = texture2D( uSurfaceNoise, ( ldRoofUV + vec2( 0.12, 0.0 ) ) * 0.75 ).g;
          float ldRz = texture2D( uSurfaceNoise, ( ldRoofUV + vec2( 0.0, 0.12 ) ) * 0.75 ).g;
          vec2 ldRoofSlope = ldWN.xz;
          float ldSlopeLen = length( ldRoofSlope );
          vec2 ldSlopeDir = ldSlopeLen > 0.01 ? ldRoofSlope / ldSlopeLen : vec2( 0.7071, 0.7071 );
          float ldStepBump = ( 1.0 - ldIsFlatRoof ) * ( 0.5 - ldShingleStep ) * 0.24;
          vec3 ldRoofPerturb = vec3(
            -( ldRx - ldR0 ) * 0.58 + ldSlopeDir.x * ldStepBump,
            0.0,
            -( ldRz - ldR0 ) * 0.58 + ldSlopeDir.y * ldStepBump
          );

          vec3 ldWorldBump = mix( ldWallPerturb, ldRoofPerturb, ldIsRoof ) * ldDetailFade;
          normal = normalize( normal + ( viewMatrix * vec4( ldWorldBump, 0.0 ) ).xyz );
        }`,
      )
      .replace(
        '#include <lights_fragment_begin>',
        patchDirectionalShadowFade(T.ShaderChunk.lights_fragment_begin),
      )
      .replace(
        '#include <aomap_fragment>',
        `#include <aomap_fragment>
        float ldCavityAO = 1.0 - ldIsSoffit * 0.34;
        ldCavityAO *= 1.0 - ( 1.0 - ldIsRoof ) * ( 1.0 - ldWallMacro.r ) * 0.10;
        ldCavityAO *= 1.0 - ldIsRoof * ( 1.0 - ldIsFlatRoof ) * ( 1.0 - ldShingleStep ) * 0.18 * ldDetailFade;
        reflectedLight.indirectDiffuse *= ldCavityAO;
        #if defined( USE_ENVMAP ) && defined( STANDARD )
          float ldDotNV = saturate( dot( geometryNormal, geometryViewDir ) );
          reflectedLight.indirectSpecular *= computeSpecularOcclusion( ldDotNV, ldCavityAO, material.roughness );
        #endif`,
      )
  }
  return mat
}

/**
 * Architectural glazing material with single-pass ray-traced 3D interior mapping
 * (zero extra triangles across all ~16,404 buildings) combined with Fresnel PMREM
 * sky/sunset reflection and time-of-day HDR interior glow for selective bloom.
 */
export function createWindowGlassMaterial(): T.MeshStandardMaterial {
  const mat = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.06,
    metalness: 0.18,
    envMapIntensity: 1.32,
  })
  mat.customProgramCacheKey = () => 'ld-window-glass-v3'
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uDaylight = lookdevUniforms.uDaylight
    shader.uniforms.uNight = lookdevUniforms.uNight
    shader.uniforms.uSurfaceNoise = lookdevUniforms.uSurfaceNoise

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vLdWorldPos;
        varying vec3 vLdWorldNormal;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 ldWp = vec4( transformed, 1.0 );
        vec3 ldWn = objectNormal;
        #ifdef USE_INSTANCING
          ldWp = instanceMatrix * ldWp;
          ldWn = mat3( instanceMatrix ) * ldWn;
        #endif
        ldWp = modelMatrix * ldWp;
        vLdWorldPos = ldWp.xyz;
        vLdWorldNormal = normalize( mat3( modelMatrix ) * ldWn );`,
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uDaylight;
        uniform float uNight;
        uniform sampler2D uSurfaceNoise;
        varying vec3 vLdWorldPos;
        varying vec3 vLdWorldNormal;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Orthonormal wall frame for single-pass ray-traced 3D interior room box
        vec3 ldGN = normalize( vLdWorldNormal ) * ( gl_FrontFacing ? 1.0 : -1.0 );
        vec3 ldGB = abs( ldGN.y ) > 0.92 ? vec3( 0.0, 0.0, 1.0 ) : vec3( 0.0, 1.0, 0.0 );
        vec3 ldGT = normalize( cross( ldGB, ldGN ) );
        ldGB = cross( ldGN, ldGT );
        vec3 ldViewFromCam = normalize( vLdWorldPos - cameraPosition );
        float ldNdotV = max( dot( ldGN, -ldViewFromCam ), 0.0 );
        float ldFres = 0.06 + 0.94 * pow( 1.0 - ldNdotV, 3.8 );

        // Room cell coordinates (3.2m wide x 3.1m tall)
        vec2 ldRoomScale = vec2( 3.2, 3.1 );
        vec2 ldWallCoord = vec2( dot( vLdWorldPos, ldGT ), dot( vLdWorldPos, ldGB ) ) / ldRoomScale;
        vec2 ldRoomId = floor( ldWallCoord );
        vec2 ldRoomUv = fract( ldWallCoord );
        vec4 ldSeed = texture2D( uSurfaceNoise, ( ldRoomId + 0.5 ) * 0.137 );

        // Ray direction inside unit room box (depth = 0.92)
        float ldDepth = 0.92;
        vec3 ldRayR = vec3( dot( ldViewFromCam, ldGT ), dot( ldViewFromCam, ldGB ), max( 0.05, dot( ldViewFromCam, -ldGN ) ) );
        float tX = ( ldRayR.x >= 0.0 ? ( 1.0 - ldRoomUv.x ) : -ldRoomUv.x ) / ( ldRayR.x == 0.0 ? 0.0001 : ldRayR.x );
        float tY = ( ldRayR.y >= 0.0 ? ( 1.0 - ldRoomUv.y ) : -ldRoomUv.y ) / ( ldRayR.y == 0.0 ? 0.0001 : ldRayR.y );
        float tZ = ldDepth / ldRayR.z;
        float tHit = min( min( tX, tY ), tZ );
        vec3 ldHit = vec3( ldRoomUv, 0.0 ) + ldRayR * tHit;
        float ldDepthAtten = 1.0 - 0.52 * clamp( ldHit.z / ldDepth, 0.0, 1.0 );

        // Detect warm interior-lit panes vs cool unlit reflective panes
        float ldWarmPane = smoothstep( 0.08, 0.28, diffuseColor.r - diffuseColor.b );
        float ldLitStrength = mix( 1.0, 0.05, uDaylight ) * mix( 1.0, 1.38, uNight );

        // Interior surface albedo & subtle architectural silhouettes (rich amber/tungsten when lit)
        vec3 ldWallCol = mix(
          vec3( 0.075, 0.095, 0.135 ),
          mix( vec3( 0.84, 0.55, 0.28 ), vec3( 0.92, 0.68, 0.40 ), ldSeed.r ),
          ldWarmPane
        );
        vec3 ldInterior = ldWallCol * ldDepthAtten;
        float ldFixGlow = 0.0;

        if ( tHit == tZ ) {
          // Back wall: vertical curtain / bookshelf / office partition silhouettes
          float ldBand = step( 0.5, fract( ldHit.x * ( 2.0 + floor( ldSeed.g * 3.0 ) ) + ldSeed.b ) );
          ldInterior *= 0.64 + 0.36 * ldBand;
          float ldDoorSil = smoothstep( 0.30, 0.33, ldHit.x ) * ( 1.0 - smoothstep( 0.67, 0.70, ldHit.x ) ) * ( 1.0 - smoothstep( 0.68, 0.72, ldHit.y ) );
          ldInterior *= 1.0 - 0.34 * ldDoorSil * ( 1.0 - ldSeed.a * 0.5 );
        } else if ( tHit == tY && ldRayR.y > 0.0 ) {
          // Ceiling: centered warm recessed light troffer rectangle
          vec2 ldCeilD = abs( vec2( ldHit.x - 0.5, ldHit.z / ldDepth - 0.48 ) );
          float ldLamp = ( 1.0 - smoothstep( 0.16, 0.24, ldCeilD.x ) ) * ( 1.0 - smoothstep( 0.14, 0.22, ldCeilD.y ) );
          ldInterior = ldWallCol * 0.78;
          ldFixGlow = ldLamp * ldWarmPane * 1.15;
        } else if ( tHit == tY ) {
          // Floor: darker wood / carpet gradient
          ldInterior = ldWallCol * 0.26 * ldDepthAtten;
        } else {
          // Side walls with subtle frame shadow
          ldInterior = ldWallCol * 0.56 * ldDepthAtten;
        }

        // Subtle horizontal venetian blinds / valance on upper 15-40% of selected rooms
        float ldHasBlind = step( 0.38, ldSeed.b );
        float ldBlindDrop = 0.62 + ldSeed.r * 0.24;
        float ldBlindMask = ldHasBlind * smoothstep( ldBlindDrop - 0.02, ldBlindDrop + 0.02, ldRoomUv.y );
        float ldSlats = 0.74 + 0.26 * sin( ldRoomUv.y * 85.0 );
        ldInterior = mix( ldInterior, mix( vec3( 0.14, 0.16, 0.20 ), vec3( 0.58, 0.44, 0.32 ), ldWarmPane * ( 1.0 - uDaylight * 0.7 ) ) * ldSlats, ldBlindMask * 0.80 );

        // Transmit interior through dark-tinted glass; let PMREM Fresnel reflections lead in daylight
        vec3 ldGlassTint = mix( vec3( 0.028, 0.044, 0.078 ), vec3( 0.048, 0.076, 0.122 ), uDaylight );
        vec3 ldRoomVis = ldInterior * ( 1.0 - ldFres * 0.72 );
        diffuseColor.rgb = mix( ldGlassTint, ldRoomVis * 0.50, 0.45 + 0.35 * ( 1.0 - uDaylight ) );

        // Warm lit interior radiance stays rich tungsten amber at dusk/night
        vec3 ldWarmRad = mix( ldInterior, diffuseColor.rgb * 0.85 + ldInterior * 0.88, 0.42 ) * ldWarmPane * ldLitStrength * ( 1.0 - ldFres * 0.45 );
        totalEmissiveRadiance += ldWarmRad * 0.72 + vec3( 1.0, 0.80, 0.48 ) * ldFixGlow * ldLitStrength * 0.88;
        // Cool unlit rooms keep faint readable 3D depth in daylight straight-on glances
        totalEmissiveRadiance += ldInterior * ( 1.0 - ldWarmPane ) * 0.20 * ( 1.0 - ldFres ) * mix( 0.45, 0.85, uDaylight );`,
      )
  }
  return mat
}

/**
 * Alpha-cutout botanical PBR foliage material backed by the 2x2 species leaf/bark atlas,
 * smooth vertex wind sway, backlit leaf SSS translucency, and directional shadow fade.
 */
export function createFoliageMaterial(): T.MeshStandardMaterial {
  const mat = new T.MeshStandardMaterial({
    map: getFoliageAtlasTexture(),
    alphaTest: 0.36,
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.74,
    metalness: 0.0,
    envMapIntensity: 0.42,
  })
  mat.customProgramCacheKey = () => 'ld-foliage-v3'
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSurfaceNoise = lookdevUniforms.uSurfaceNoise
    shader.uniforms.uWetness = lookdevUniforms.uWetness
    shader.uniforms.uOvercast = lookdevUniforms.uOvercast
    shader.uniforms.uSunDir = lookdevUniforms.uSunDir
    shader.uniforms.uDaylight = lookdevUniforms.uDaylight
    shader.uniforms.uNight = lookdevUniforms.uNight
    shader.uniforms.uTime = lookdevUniforms.uTime
    shader.uniforms.uShadowCenter = lookdevUniforms.uShadowCenter
    shader.uniforms.uShadowRadius = lookdevUniforms.uShadowRadius

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uWetness;
        varying vec3 vLdWorldPos;
        varying vec3 vLdWorldNormal;
        varying vec2 vLdUv;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        ${FOLIAGE_WIND_VERTEX}
        vLdWorldPos = ldWp.xyz;
        vLdWorldNormal = normalize( mat3( modelMatrix ) * ldWn );
        vLdUv = uv;`,
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uSurfaceNoise;
        uniform float uWetness;
        uniform float uOvercast;
        uniform vec3 uSunDir;
        uniform float uDaylight;
        uniform float uNight;
        uniform vec3 uShadowCenter;
        uniform float uShadowRadius;
        varying vec3 vLdWorldPos;
        varying vec3 vLdWorldNormal;
        varying vec2 vLdUv;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        // Tile (1,1) is opaque furrowed bark / palm grain; all other quadrants are leaves
        float ldBarkUv = step( 0.502, vLdUv.x ) * step( 0.502, vLdUv.y );
        float ldLeafMask = ( 1.0 - ldBarkUv ) * smoothstep( -0.02, 0.05, diffuseColor.g - diffuseColor.r * 0.80 + 0.03 );
        vec4 ldLeafNoise = texture2D( uSurfaceNoise, vLdWorldPos.xz * 0.42 + vLdWorldPos.y * 0.27 );
        float ldDapple = ( ldLeafNoise.g - 0.5 ) * 0.14 + ( ldLeafNoise.r - 0.5 ) * 0.10;
        diffuseColor.rgb *= ( 1.0 + ldDapple * mix( 0.45, 1.0, ldLeafMask ) ) * ( 1.0 - uWetness * 0.12 * ldLeafMask );
        roughnessFactor = mix( 0.92, 0.72 + ( ldLeafNoise.b - 0.5 ) * 0.14, ldLeafMask );
        roughnessFactor = mix( roughnessFactor, roughnessFactor * 0.82, uWetness * ldLeafMask );`,
      )
      .replace(
        '#include <lights_fragment_begin>',
        patchDirectionalShadowFade(T.ShaderChunk.lights_fragment_begin),
      )
      .replace(
        '#include <opaque_fragment>',
        `vec3 ldViewW = normalize( cameraPosition - vLdWorldPos );
        vec3 ldFoliageN = normalize( vLdWorldNormal );
        float ldBacklight = pow( clamp( dot( ldViewW, -uSunDir ), 0.0, 1.0 ), 2.5 );
        float ldRimWrap = 0.35 + 0.65 * clamp( dot( ldFoliageN, uSunDir ) * 0.5 + 0.5, 0.0, 1.0 );
        vec3 ldSssTint = mix( vec3( 1.0, 0.58, 0.24 ), vec3( 0.92, 0.96, 0.56 ), uDaylight );
        float ldSssGain = ldLeafMask * ( 1.0 - uNight * 0.95 ) * ( 1.0 - uOvercast * 0.85 ) * mix( 0.44, 0.30, uDaylight );
        outgoingLight += diffuseColor.rgb * ldSssTint * ( ldBacklight * 0.88 + 0.20 * ldRimWrap ) * ldSssGain;
        #include <opaque_fragment>`,
      )
  }
  return mat
}

/**
 * Alpha-tested depth material for instanced trees/shrubs so sunlight casts real
 * dappled botanical leaf shadows synced identically with vertex wind sway.
 */
export function createFoliageDepthMaterial(): T.MeshDepthMaterial {
  const mat = new T.MeshDepthMaterial({
    depthPacking: T.RGBADepthPacking,
    map: getFoliageAtlasTexture(),
    alphaTest: 0.36,
    side: T.DoubleSide,
  })
  mat.customProgramCacheKey = () => 'ld-foliage-depth-v3'
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = lookdevUniforms.uTime
    shader.uniforms.uWetness = lookdevUniforms.uWetness
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uWetness;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        ${FOLIAGE_WIND_SHIFT}`,
      )
  }
  return mat
}

/**
 * Shared PBR metalwork & mechanical material for instanced architectural props.
 */
export function createMetalKitMaterial(): T.MeshStandardMaterial {
  const mat = new T.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    side: T.FrontSide,
    roughness: 0.44,
    metalness: 0.52,
    envMapIntensity: 0.96,
  })
  mat.customProgramCacheKey = () => 'ld-metal-kit'
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSurfaceNoise = lookdevUniforms.uSurfaceNoise
    shader.uniforms.uWetness = lookdevUniforms.uWetness

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vLdWorldPos;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 ldWp = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          ldWp = instanceMatrix * ldWp;
        #endif
        vLdWorldPos = ( modelMatrix * ldWp ).xyz;`,
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uSurfaceNoise;
        uniform float uWetness;
        varying vec3 vLdWorldPos;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        vec4 ldMetN = texture2D( uSurfaceNoise, vLdWorldPos.xz * 0.65 + vLdWorldPos.y * 0.45 );
        float ldBrushed = ( ldMetN.g - 0.5 ) * 0.14 + ( ldMetN.r - 0.5 ) * 0.10;
        diffuseColor.rgb *= 1.0 + ldBrushed * 0.45;
        roughnessFactor = clamp( 0.42 + ( ldMetN.r - 0.5 ) * 0.22 + ( ldMetN.g - 0.5 ) * 0.12, 0.22, 0.72 );
        roughnessFactor = mix( roughnessFactor, roughnessFactor * 0.68, uWetness );`,
      )
      .replace(
        '#include <lights_fragment_begin>',
        patchDirectionalShadowFade(T.ShaderChunk.lights_fragment_begin),
      )
  }
  return mat
}

/**
 * Shared PBR fabric / canvas awning material for sloped retail & cafe canopies.
 */
export function createAwningMaterial(): T.MeshStandardMaterial {
  const mat = new T.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.42,
  })
  mat.customProgramCacheKey = () => 'ld-awning-kit'
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSurfaceNoise = lookdevUniforms.uSurfaceNoise
    shader.uniforms.uWetness = lookdevUniforms.uWetness

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vLdWorldPos;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 ldWp = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          ldWp = instanceMatrix * ldWp;
        #endif
        vLdWorldPos = ( modelMatrix * ldWp ).xyz;`,
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uSurfaceNoise;
        uniform float uWetness;
        varying vec3 vLdWorldPos;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        vec4 ldFab = texture2D( uSurfaceNoise, vLdWorldPos.xz * 1.45 + vLdWorldPos.y * 0.9 );
        float ldWeave = ( ldFab.g - 0.5 ) * 0.08 + ( ldFab.r - 0.5 ) * 0.07;
        diffuseColor.rgb *= ( 1.0 + ldWeave ) * ( 1.0 - uWetness * 0.16 );
        roughnessFactor = clamp( 0.88 + ( ldFab.g - 0.5 ) * 0.10, 0.72, 0.96 );
        roughnessFactor = mix( roughnessFactor, 0.64, uWetness );`,
      )
      .replace(
        '#include <lights_fragment_begin>',
        patchDirectionalShadowFade(T.ShaderChunk.lights_fragment_begin),
      )
  }
  return mat
}

/**
 * Shared time-of-day PBR backlit acrylic material for unlettered architectural
 * storefront sign cabinets, pedestrian blade signs, and coach/wall-pack sconces.
 * Gently pushes into HDR at dusk/night for subtle selective bloom while staying
 * restrained painted acrylic in bright daylight.
 */
export function createSignGlowMaterial(): T.MeshStandardMaterial {
  const mat = new T.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    side: T.FrontSide,
    roughness: 0.22,
    metalness: 0.06,
    envMapIntensity: 0.92,
  })
  mat.customProgramCacheKey = () => 'ld-sign-glow-v3'
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uDaylight = lookdevUniforms.uDaylight
    shader.uniforms.uNight = lookdevUniforms.uNight

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uDaylight;
        uniform float uNight;`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float ldSignGain = mix( 1.04, 0.08, uDaylight ) * mix( 1.0, 1.24, uNight );
        totalEmissiveRadiance += diffuseColor.rgb * ldSignGain;`,
      )
  }
  return mat
}

/**
 * Time-of-day backlit fascia signboard material backed by a per-cell CanvasTexture atlas
 * rendered from real OSM business directory records (`m.name`).
 */
export function createBacklitSignFaceMaterial(map: T.CanvasTexture): T.MeshStandardMaterial {
  const mat = new T.MeshStandardMaterial({
    map,
    color: 0xffffff,
    side: T.FrontSide,
    roughness: 0.24,
    metalness: 0.05,
    envMapIntensity: 0.72,
  })
  mat.customProgramCacheKey = () => 'ld-backlit-sign-face-v1'
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uDaylight = lookdevUniforms.uDaylight
    shader.uniforms.uNight = lookdevUniforms.uNight

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uDaylight;
        uniform float uNight;`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float ldBacklitGain = mix( 1.14, 0.12, uDaylight ) * mix( 1.0, 1.52, uNight );
        totalEmissiveRadiance += diffuseColor.rgb * ldBacklitGain;`,
      )
  }
  return mat
}

/**
 * Retro-reflective California Botts'-dot / cat's-eye pavement marker material.
 * Matte glazed ceramic dots in daylight; crisp grazing-angle glowing amber/white
 * reflectors at dusk/night kept cleanly below blinding bloom levels.
 */
export function createRoadReflectorMaterial(): T.MeshStandardMaterial {
  const mat = new T.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    side: T.FrontSide,
    roughness: 0.42,
    metalness: 0.08,
    envMapIntensity: 0.55,
  })
  mat.customProgramCacheKey = () => 'ld-road-reflector-v1'
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uDaylight = lookdevUniforms.uDaylight
    shader.uniforms.uNight = lookdevUniforms.uNight

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vLdWorldPos;
        varying vec3 vLdWorldNormal;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 ldWp = vec4( transformed, 1.0 );
        vec3 ldWn = objectNormal;
        #ifdef USE_INSTANCING
          ldWp = instanceMatrix * ldWp;
          ldWn = mat3( instanceMatrix ) * ldWn;
        #endif
        ldWp = modelMatrix * ldWp;
        vLdWorldPos = ldWp.xyz;
        vLdWorldNormal = normalize( mat3( modelMatrix ) * ldWn );`,
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uDaylight;
        uniform float uNight;
        varying vec3 vLdWorldPos;
        varying vec3 vLdWorldNormal;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix( 0.24, 0.58, uDaylight );`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        vec3 ldRefN = normalize( vLdWorldNormal );
        vec3 ldRefV = normalize( cameraPosition - vLdWorldPos );
        float ldNdotV = clamp( dot( ldRefN, ldRefV ), 0.0, 1.0 );
        float ldLensFace = 1.0 - smoothstep( 0.52, 0.90, abs( ldRefN.y ) );
        float ldGrazing = pow( max( 1.0 - ldNdotV, 0.0 ), 1.65 );
        float ldAlign = smoothstep( 0.03, 0.45, ldNdotV );
        float ldGlint = mix( 0.28, 1.0, ldLensFace ) * ( 0.34 + 0.66 * ldGrazing ) * ( 0.42 + 0.58 * ldAlign );
        float ldNightMask = ( 1.0 - smoothstep( 0.22, 0.88, uDaylight ) ) * mix( 0.62, 1.0, uNight );
        float ldReflectGain = ldNightMask * ( 0.22 + 0.72 * ldGlint );
        totalEmissiveRadiance += diffuseColor.rgb * ldReflectGain;`,
      )
  }
  return mat
}
