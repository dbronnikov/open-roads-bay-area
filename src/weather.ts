import * as T from 'three'
import type { Weather } from './surfacePhysics'

export interface WeatherController {
  update(camera: T.Camera, weather: Weather, seconds: number, dt: number): void
  dispose(): void
}

const BOX_X = 56
const BOX_Y = 30
const BOX_Z = 56
const DROP_COUNT = 1100

/**
 * Lightweight GPU rain-streak volume and overcast lighting/fog controller.
 * Renders 0 draw calls in 'dry' and 'wet', and 1 LineSegments draw call in 'rain'.
 * Restores exact original fog, light, and background colors when switched to 'dry'.
 */
export function createWeather(
  scene: T.Scene,
  sun: T.DirectionalLight,
  hemi: T.HemisphereLight,
  night = false,
  daylight = false,
  onWetness?: (wetness: number, envScale: number) => void,
): WeatherController {
  const origFog = scene.fog instanceof T.FogExp2 ? { color: scene.fog.color.clone(), density: scene.fog.density } : null
  const origBg = scene.background instanceof T.Color ? scene.background.clone() : null
  const origSun = { color: sun.color.clone(), intensity: sun.intensity }
  const origHemi = { color: hemi.color.clone(), ground: hemi.groundColor.clone(), intensity: hemi.intensity }

  // Share the single fogCol uniform object created by ground.ts so wet/rain
  // darkens the terrain horizon cleanly and restores cleanly in dry.
  let groundFogRef: T.Color | null = null
  let origGroundFog: T.Color | null = null
  const findGroundFog = () => {
    if (groundFogRef) return groundFogRef
    for (const obj of scene.children) {
      if (!(obj instanceof T.Mesh)) continue
      const mat = obj.material
      if (mat instanceof T.ShaderMaterial && mat.uniforms?.grain && mat.uniforms?.fogCol?.value instanceof T.Color) {
        groundFogRef = mat.uniforms.fogCol.value
        origGroundFog = groundFogRef.clone()
        return groundFogRef
      }
    }
    return null
  }

  // Deterministic PRNG for rain drop layout.
  let seed = 8771
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296

  // 2 vertices per streak line segment.
  const positions = new Float32Array(DROP_COUNT * 2 * 3)
  const seeds = new Float32Array(DROP_COUNT * 2 * 3) // [phase, speedMul, endFlag]
  for (let i = 0; i < DROP_COUNT; i++) {
    const x = (rand() - 0.5) * BOX_X
    const y = rand() * BOX_Y
    const z = (rand() - 0.5) * BOX_Z
    const phase = rand()
    const speedMul = 0.8 + rand() * 0.45
    const base = i * 6
    positions[base] = positions[base + 3] = x
    positions[base + 1] = positions[base + 4] = y
    positions[base + 2] = positions[base + 5] = z
    seeds[base] = seeds[base + 3] = phase
    seeds[base + 1] = seeds[base + 4] = speedMul
    seeds[base + 2] = 0
    seeds[base + 5] = 1
  }

  const rainGeo = new T.BufferGeometry()
  rainGeo.setAttribute('position', new T.BufferAttribute(positions, 3))
  rainGeo.setAttribute('aSeed', new T.BufferAttribute(seeds, 3))

  const uniforms = {
    uTime: { value: 0 },
    uCamera: { value: new T.Vector3() },
    uBox: { value: new T.Vector3(BOX_X, BOX_Y, BOX_Z) },
    uTint: { value: new T.Color(night ? 0x8ea6cf : daylight ? 0xd9e6f4 : 0xcad6e8) },
  }

  const rainMat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms,
    vertexShader: `
      attribute vec3 aSeed;
      uniform float uTime;
      uniform vec3 uCamera;
      uniform vec3 uBox;
      varying float vAlpha;
      varying float vEnd;
      void main() {
        float speed = 26.0 * aSeed.y;
        vec3 p = position;
        p.y -= uTime * speed + aSeed.x * 13.0;
        p.x += uTime * 2.4;
        p.z += uTime * 1.1;
        // Wrap around the camera box on GPU with zero CPU uploads.
        vec3 rel = mod(p - uCamera + uBox * 0.5, uBox) - uBox * 0.5;
        // Slight slant along wind direction at streak tail.
        rel += vec3(-0.08, 1.05, -0.04) * aSeed.z * aSeed.y;
        float dist = length(rel.xz);
        vAlpha = smoothstep(28.0, 6.0, dist) * smoothstep(0.9, 3.0, length(rel));
        vEnd = aSeed.z;
        gl_Position = projectionMatrix * viewMatrix * vec4(uCamera + rel, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uTint;
      varying float vAlpha;
      varying float vEnd;
      void main() {
        float tail = mix(0.42, 0.08, vEnd);
        gl_FragColor = vec4(uTint, vAlpha * tail);
        #include <colorspace_fragment>
      }
    `,
  })

  const rain = new T.LineSegments(rainGeo, rainMat)
  rain.frustumCulled = false
  rain.visible = false
  rain.renderOrder = 10
  scene.add(rain)

  const wetFogTint = new T.Color(night ? 0x262c42 : daylight ? 0x8ea0b2 : 0x7b8096)
  const rainFogTint = new T.Color(night ? 0x1a2033 : daylight ? 0x627082 : 0x525b70)
  const wetSunTint = new T.Color(night ? 0xaec0e6 : 0xcad3e0)
  const rainSunTint = new T.Color(night ? 0x7d92bd : 0x9aa8bf)
  const wetHemiTint = new T.Color(night ? 0x8fa4c8 : 0xbac7d9)
  const rainHemiTint = new T.Color(night ? 0x6a7c9c : 0x8e9eb5)
  const tmpColor = new T.Color()

  let applied: Weather = 'dry'
  let blend = 0 // current weather visual intensity (0 = dry)

  function applyAtmosphere(weather: Weather) {
    const isRain = weather === 'rain'
    const isWet = weather === 'wet'

    if (weather === 'dry') {
      if (origFog && scene.fog instanceof T.FogExp2) {
        scene.fog.color.copy(origFog.color)
        scene.fog.density = origFog.density
      }
      if (origBg && scene.background instanceof T.Color) {
        scene.background.copy(origBg)
      }
      sun.color.copy(origSun.color)
      sun.intensity = origSun.intensity
      hemi.color.copy(origHemi.color)
      hemi.groundColor.copy(origHemi.ground)
      hemi.intensity = origHemi.intensity
      if (groundFogRef && origGroundFog) groundFogRef.copy(origGroundFog)
      onWetness?.(0, 1)
      return
    }

    onWetness?.(isRain ? 0.92 : isWet ? 0.68 : 0, isRain ? 0.72 : 0.88)

    const fogMix = isRain ? 0.68 : 0.36
    const fogTarget = isRain ? rainFogTint : wetFogTint
    const densityMul = isRain ? 1.95 : 1.38
    if (origFog && scene.fog instanceof T.FogExp2) {
      scene.fog.color.copy(origFog.color).lerp(fogTarget, fogMix)
      scene.fog.density = origFog.density * densityMul
    }
    if (origBg && scene.background instanceof T.Color) {
      scene.background.copy(origBg).lerp(fogTarget, isRain ? 0.72 : 0.38)
    }

    sun.color.copy(origSun.color).lerp(isRain ? rainSunTint : wetSunTint, isRain ? 0.7 : 0.42)
    sun.intensity = origSun.intensity * (isRain ? 0.38 : 0.66)

    hemi.color.copy(origHemi.color).lerp(isRain ? rainHemiTint : wetHemiTint, isRain ? 0.68 : 0.4)
    tmpColor.copy(origHemi.ground).multiplyScalar(isRain ? 0.76 : 0.88)
    hemi.groundColor.copy(tmpColor)
    hemi.intensity = origHemi.intensity * (isRain ? 0.8 : 0.92)

    const gFog = findGroundFog()
    if (gFog && origGroundFog) {
      gFog.copy(origGroundFog).lerp(fogTarget, isRain ? 0.68 : isWet ? 0.34 : 0)
    }
  }

  function update(camera: T.Camera, weather: Weather, seconds: number, dt: number) {
    if (weather !== applied) {
      applied = weather
      applyAtmosphere(weather)
    } else if (weather !== 'dry' && !groundFogRef) {
      // Pick up ground tiles if they streamed in after initial frame.
      const gFog = findGroundFog()
      if (gFog && origGroundFog) {
        gFog.copy(origGroundFog).lerp(weather === 'rain' ? rainFogTint : wetFogTint, weather === 'rain' ? 0.68 : 0.34)
      }
    }

    const active = weather === 'rain'
    rain.visible = active
    if (!active) {
      blend = 0
      return
    }
    blend = Math.min(1, blend + Math.max(0, dt) * 6)
    uniforms.uTime.value = seconds
    camera.getWorldPosition(uniforms.uCamera.value)
  }

  function dispose() {
    applyAtmosphere('dry')
    scene.remove(rain)
    rainGeo.dispose()
    rainMat.dispose()
  }

  return { update, dispose }
}
