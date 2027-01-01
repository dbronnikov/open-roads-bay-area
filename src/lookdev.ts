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
      // R: smooth multi-octave tileable macro noise
      const r =
        valueNoise(x, y, 8, 11) * 0.56 +
        valueNoise(x, y, 16, 23) * 0.29 +
        valueNoise(x, y, 32, 41) * 0.15
      // G: fine granular micro-grain
      const g = valueNoise(x, y, 64, 71) * 0.48 + hash2(x, y, 97) * 0.52
      // B: medium offset value noise (puddles & material patches)
      const b =
        valueNoise(x + 73, y + 149, 12, 131) * 0.62 +
        valueNoise(x + 19, y + 51, 24, 157) * 0.38
      // A: sharp aggregate / speckle grain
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

/** Shared global uniforms read by ground, deck, sky, architectural, glass, and foliage shaders. */
export const lookdevUniforms = {
  uWetness: { value: 0 },
  uOvercast: { value: 0 },
  uWeatherFog: { value: new T.Color(0xbc95b2) },
  uShadowCenter: { value: new T.Vector3() },
  uShadowRadius: { value: 72 },
  uSunDir: { value: new T.Vector3(0.88, 0.41, -0.20).normalize() },
  uDaylight: { value: 0 },
  uNight: { value: 0 },
  uSurfaceNoise: { value: getSurfaceNoiseTexture() },
}

const SHADOW_CALL_ORIGINAL =
  'getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] )'

const SHADOW_CALL_FADED =
  'mix( getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ), 1.0, max( smoothstep( 0.74, 0.97, length( ( vDirectionalShadowCoord[ i ].xy - 0.5 ) * 2.0 ) ), smoothstep( 0.92, 0.995, abs( vDirectionalShadowCoord[ i ].z - 0.5 ) * 2.0 ) ) )'

export function patchDirectionalShadowFade(chunk: string): string {
  return chunk.replace(SHADOW_CALL_ORIGINAL, SHADOW_CALL_FADED)
}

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

  // Unified filmic tone mapping across all driving lighting modes
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = daylight ? 1.06 : night ? 0.78 : 1.02

  // Real-time PCF soft directional shadows
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate = true

  // Mode-calibrated key / fill / fog / IBL balance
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
    // Golden Bay Area dusk matching Ayer Street sunset azimuth
    sun.color.setHex(0xffc992)
    sun.intensity = 2.02
    hemi.color.setHex(0xffe3dc)
    hemi.groundColor.setHex(0x6b5888)
    hemi.intensity = 1.14
    scene.fog = new T.FogExp2(0xbc95b2, 0.00245)
  }

  // Player-following shadow frustum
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
  if (scene.fog instanceof T.FogExp2) lookdevUniforms.uWeatherFog.value.copy(scene.fog.color)

  // Orthonormal shadow-light basis for texel snapping (eliminates edge swimming)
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

  // Initial anchor at origin until first draw frame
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
 * Uses UV-free world-space triplanar noise for micro-normals, roughness
 * variation, roof shingle courses, overhang soffit AO, and shadow edge fade.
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

        // Triplanar wall coordinate (continuous across walls of any yaw)
        vec2 ldWallUV = abs( ldWN.x ) > abs( ldWN.z ) ? vLdWorldPos.zy : vLdWorldPos.xy;
        vec2 ldRoofUV = vLdWorldPos.xz;

        // Multi-scale procedural stucco / masonry samples
        vec4 ldWallMacro = texture2D( uSurfaceNoise, ldWallUV * 0.055 );
        vec4 ldWallFine = texture2D( uSurfaceNoise, ldWallUV * 0.52 );
        vec4 ldWallMicro = texture2D( uSurfaceNoise, ldWallUV * 2.1 );

        // Procedural roof shingle courses on pitched roofs & gravel on flat roofs
        float ldCourse = fract( ( vLdWorldPos.x * 0.25 + vLdWorldPos.z * 0.25 + vLdWorldPos.y * 2.9 ) );
        float ldCourseRow = floor( vLdWorldPos.y * 2.9 );
        float ldTab = fract( ( ldRoofUV.x + ldRoofUV.y ) * 1.15 + ldCourseRow * 0.43 );
        float ldShingleStep = smoothstep( 0.0, 0.14, ldCourse ) * ( 1.0 - smoothstep( 0.88, 1.0, ldCourse ) );
        float ldTabGroove = smoothstep( 0.0, 0.06, ldTab ) * ( 1.0 - smoothstep( 0.94, 1.0, ldTab ) );
        vec4 ldRoofNoise = texture2D( uSurfaceNoise, ldRoofUV * 0.18 );
        float ldShingleVar = ( ldRoofNoise.b - 0.5 ) * 0.14 + ( ldShingleStep - 0.5 ) * 0.10;

        // Subtle weathering & tactile surface tonal variation
        float ldWallGrain = ( ldWallFine.g - 0.5 ) * 0.09 + ( ldWallMacro.r - 0.5 ) * 0.08 + ( ldWallMicro.a - 0.5 ) * 0.04;
        float ldRoofGrain = mix( ldShingleVar - ( 1.0 - ldTabGroove ) * 0.06, ( ldRoofNoise.g - 0.5 ) * 0.14, ldIsFlatRoof );
        diffuseColor.rgb *= 1.0 + mix( ldWallGrain, ldRoofGrain, ldIsRoof ) * ( 0.45 + 0.55 * ldDetailFade );

        // Physically calibrated roughness for stucco vs roof shingles vs wet rain sheen
        float ldWallRough = clamp( 0.86 + ( ldWallMacro.r - 0.5 ) * 0.14 + ( ldWallFine.g - 0.5 ) * 0.10, 0.72, 0.96 );
        float ldRoofRough = clamp( mix( 0.80, 0.90, ldIsFlatRoof ) + ( ldRoofNoise.g - 0.5 ) * 0.14, 0.68, 0.96 );
        roughnessFactor = mix( ldWallRough, ldRoofRough, ldIsRoof );
        // Wet roofs and weathered lower stucco pick up subtle dampness in rain/wet weather
        roughnessFactor = mix( roughnessFactor, roughnessFactor * mix( 0.88, 0.64, ldIsRoof ), uWetness );
        diffuseColor.rgb *= 1.0 - uWetness * mix( 0.08, 0.16, ldIsRoof );`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        if ( ldDetailFade > 0.005 ) {
          // Analytic world-space stucco & shingle normal perturbation -> view space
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
        // Procedural overhang / soffit / micro-crevice cavity AO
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
 * Architectural glazing material for building windows:
 * - Cool/unlit glass reflects the driving-mode PMREM sky/sunset via Fresnel.
 * - Warm lit interior windows glow naturally at dusk & night, and automatically
 *   dial back to realistic dark reflective glass during bright daylight.
 */
export function createWindowGlassMaterial(): T.MeshStandardMaterial {
  const mat = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.07,
    metalness: 0.14,
    envMapIntensity: 1.25,
  })
  mat.customProgramCacheKey = () => 'ld-window-glass'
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
        '#include <color_fragment>',
        `#include <color_fragment>
        // Detect warm interior-lit panes vs cool unlit reflective panes
        float ldWarmPane = smoothstep( 0.08, 0.28, diffuseColor.r - diffuseColor.b );
        vec3 ldInteriorGlow = diffuseColor.rgb * ldWarmPane;
        // Unlit glass base stays deep tinted so sky IBL reflections read crisply
        vec3 ldDarkGlass = mix( vec3( 0.032, 0.048, 0.082 ), vec3( 0.055, 0.082, 0.125 ), uDaylight );
        // In daylight, warm orange panes shift back to cool dark interior glass
        float ldLitStrength = mix( 1.0, 0.07, uDaylight ) * mix( 1.0, 1.48, uNight );
        diffuseColor.rgb = mix( ldDarkGlass, diffuseColor.rgb * 0.42, ldWarmPane * ( 1.0 - uDaylight * 0.85 ) );
        totalEmissiveRadiance += ldInteriorGlow * ldLitStrength * 0.92;`,
      )
  }
  return mat
}

/**
 * Organic PBR foliage material with soft backlit subsurface scattering (SSS),
 * micro leaf-dapple breakup, and smooth directional shadow frustum fade.
 */
export function createFoliageMaterial(): T.MeshStandardMaterial {
  const mat = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.78,
    metalness: 0.0,
    envMapIntensity: 0.42,
  })
  mat.customProgramCacheKey = () => 'ld-foliage'
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSurfaceNoise = lookdevUniforms.uSurfaceNoise
    shader.uniforms.uWetness = lookdevUniforms.uWetness
    shader.uniforms.uOvercast = lookdevUniforms.uOvercast
    shader.uniforms.uSunDir = lookdevUniforms.uSunDir
    shader.uniforms.uDaylight = lookdevUniforms.uDaylight
    shader.uniforms.uNight = lookdevUniforms.uNight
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
        uniform float uOvercast;
        uniform vec3 uSunDir;
        uniform float uDaylight;
        uniform float uNight;
        uniform vec3 uShadowCenter;
        uniform float uShadowRadius;
        varying vec3 vLdWorldPos;
        varying vec3 vLdWorldNormal;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        // Identify leaf vertices vs reddish-brown bark vertices
        float ldLeafMask = smoothstep( -0.015, 0.045, diffuseColor.g - diffuseColor.r * 0.86 );
        vec4 ldLeafNoise = texture2D( uSurfaceNoise, vLdWorldPos.xz * 0.42 + vLdWorldPos.y * 0.27 );
        float ldDapple = ( ldLeafNoise.g - 0.5 ) * 0.16 + ( ldLeafNoise.r - 0.5 ) * 0.10;
        diffuseColor.rgb *= ( 1.0 + ldDapple * mix( 0.5, 1.0, ldLeafMask ) ) * ( 1.0 - uWetness * 0.12 * ldLeafMask );
        roughnessFactor = mix( 0.90, 0.76 + ( ldLeafNoise.b - 0.5 ) * 0.14, ldLeafMask );
        roughnessFactor = mix( roughnessFactor, roughnessFactor * 0.82, uWetness * ldLeafMask );`,
      )
      .replace(
        '#include <lights_fragment_begin>',
        patchDirectionalShadowFade(T.ShaderChunk.lights_fragment_begin),
      )
      .replace(
        '#include <opaque_fragment>',
        `// Warm backlit leaf subsurface translucency when looking toward the sun
        vec3 ldViewW = normalize( cameraPosition - vLdWorldPos );
        vec3 ldFoliageN = normalize( vLdWorldNormal );
        float ldBacklight = pow( clamp( dot( ldViewW, -uSunDir ), 0.0, 1.0 ), 2.6 );
        float ldRimWrap = 0.35 + 0.65 * clamp( dot( ldFoliageN, uSunDir ) * 0.5 + 0.5, 0.0, 1.0 );
        vec3 ldSssTint = mix( vec3( 1.0, 0.58, 0.24 ), vec3( 0.92, 0.96, 0.56 ), uDaylight );
        float ldSssGain = ldLeafMask * ( 1.0 - uNight * 0.95 ) * ( 1.0 - uOvercast * 0.85 ) * mix( 0.42, 0.28, uDaylight );
        outgoingLight += diffuseColor.rgb * ldSssTint * ( ldBacklight * 0.85 + 0.18 * ldRimWrap ) * ldSssGain;
        #include <opaque_fragment>`,
      )
  }
  return mat
}

/**
 * Shared PBR metalwork & mechanical material for instanced architectural props:
 * rooftop HVAC units, anodized storefront canopies, aluminum sign raceways,
 * galvanized vents, downspouts, steel bollards, hydrants, and utility cabinets.
 * Vertex colors encode baked AO/grille/housing contrast and multiply with instanceColor.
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
 * Renders subtle woven rib texture, matte sunlight response, and rain darkening.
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
 * Reads as crisp glossy painted acrylic in daylight and glows naturally at dusk/night.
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
  mat.customProgramCacheKey = () => 'ld-sign-glow'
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
        float ldSignGain = mix( 0.82, 0.09, uDaylight ) * mix( 1.0, 1.42, uNight );
        totalEmissiveRadiance += diffuseColor.rgb * ldSignGain;`,
      )
  }
  return mat
}
