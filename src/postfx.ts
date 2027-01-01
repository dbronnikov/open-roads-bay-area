import * as T from 'three'
import { lookdevUniforms } from './lookdev'

export interface DrivingPostFx {
  render: (scene: T.Scene, camera: T.PerspectiveCamera, exposure: number) => void
  resize: (width: number, height: number, pixelRatio: number) => void
  dispose: () => void
}

const FULLSCREEN_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4( position.xy, 0.0, 1.0 );
  }
`

const PREFILTER_FRAG = /* glsl */ `
  uniform sampler2D tInput;
  uniform vec2 uTexelSize;
  uniform float uThreshold;
  uniform float uSoftKnee;
  uniform float uSkyBloom;
  varying vec2 vUv;

  vec3 softThreshold( vec3 color, float threshold, float knee ) {
    float lum = max( color.r, max( color.g, color.b ) );
    float rq = clamp( lum - threshold + knee, 0.0, knee * 2.0 );
    rq = ( rq * rq ) * 0.25 / max( knee, 0.0001 );
    float weight = max( rq, lum - threshold ) / max( lum, 0.0001 );
    return color * clamp( weight, 0.0, 1.0 );
  }

  void main() {
    // 4-tap box downsample filter suppresses single-pixel specular fireflies
    vec2 o = uTexelSize * 0.5;
    vec4 s0 = texture2D( tInput, vUv + vec2( -o.x, -o.y ) );
    vec4 s1 = texture2D( tInput, vUv + vec2(  o.x, -o.y ) );
    vec4 s2 = texture2D( tInput, vUv + vec2( -o.x,  o.y ) );
    vec4 s3 = texture2D( tInput, vUv + vec2(  o.x,  o.y ) );

    vec3 outSum = vec3( 0.0 );
    for ( int i = 0; i < 4; i++ ) {
      vec4 s = i == 0 ? s0 : ( i == 1 ? s1 : ( i == 2 ? s2 : s3 ) );
      vec3 c = clamp( s.rgb, vec3( 0.0 ), vec3( 6.0 ) );
      vec3 worldB = softThreshold( c, uThreshold, uSoftKnee );
      // Sky pixels (alpha ~ 0) only emit halo from the ultra-bright sun disc / sunset rim
      float skyLum = dot( c, vec3( 0.299, 0.587, 0.114 ) );
      vec3 skyB = c * smoothstep( 0.72, 1.0, skyLum ) * uSkyBloom;
      outSum += mix( skyB, worldB, clamp( s.a, 0.0, 1.0 ) );
    }
    gl_FragColor = vec4( outSum * 0.25, 1.0 );
  }
`

const KAWASE_DOWN_FRAG = /* glsl */ `
  uniform sampler2D tInput;
  uniform vec2 uHalfPixel;
  varying vec2 vUv;

  void main() {
    vec3 sum = texture2D( tInput, vUv ).rgb * 4.0;
    sum += texture2D( tInput, vUv - uHalfPixel ).rgb;
    sum += texture2D( tInput, vUv + uHalfPixel ).rgb;
    sum += texture2D( tInput, vUv + vec2( uHalfPixel.x, -uHalfPixel.y ) ).rgb;
    sum += texture2D( tInput, vUv + vec2( -uHalfPixel.x, uHalfPixel.y ) ).rgb;
    gl_FragColor = vec4( sum * 0.125, 1.0 );
  }
`

const KAWASE_UP_FRAG = /* glsl */ `
  uniform sampler2D tInput;
  uniform sampler2D tBase;
  uniform vec2 uHalfPixel;
  uniform float uWeight;
  varying vec2 vUv;

  void main() {
    vec3 sum = texture2D( tInput, vUv + vec2( -uHalfPixel.x * 2.0, 0.0 ) ).rgb;
    sum += texture2D( tInput, vUv + vec2( -uHalfPixel.x,  uHalfPixel.y ) ).rgb * 2.0;
    sum += texture2D( tInput, vUv + vec2(  0.0,  uHalfPixel.y * 2.0 ) ).rgb;
    sum += texture2D( tInput, vUv + vec2(  uHalfPixel.x,  uHalfPixel.y ) ).rgb * 2.0;
    sum += texture2D( tInput, vUv + vec2(  uHalfPixel.x * 2.0, 0.0 ) ).rgb;
    sum += texture2D( tInput, vUv + vec2(  uHalfPixel.x, -uHalfPixel.y ) ).rgb * 2.0;
    sum += texture2D( tInput, vUv + vec2(  0.0, -uHalfPixel.y * 2.0 ) ).rgb;
    sum += texture2D( tInput, vUv + vec2( -uHalfPixel.x, -uHalfPixel.y ) ).rgb * 2.0;
    vec3 base = texture2D( tBase, vUv ).rgb;
    gl_FragColor = vec4( base + sum * ( uWeight / 12.0 ), 1.0 );
  }
`

const COMPOSITE_FRAG = /* glsl */ `
  uniform sampler2D tScene;
  uniform sampler2D tBloom;
  uniform float uExposure;
  uniform float uBloomStrength;
  uniform vec2 uSunScreen;
  uniform float uSunScatter;
  uniform vec3 uSunScatterColor;
  uniform float uAspect;
  varying vec2 vUv;

  // Three.js ACESFilmicToneMapping curve (matches renderer.toneMapping = ACESFilmicToneMapping)
  vec3 RRTAndODTFit( vec3 v ) {
    vec3 a = v * ( v + 0.0245786 ) - 0.000090537;
    vec3 b = v * ( 0.983729 * v + 0.4329510 ) + 0.238081;
    return a / b;
  }

  vec3 acesFilmic( vec3 color ) {
    const mat3 ACESInputMat = mat3(
      vec3( 0.59719, 0.07600, 0.02840 ),
      vec3( 0.35458, 0.90834, 0.13383 ),
      vec3( 0.04823, 0.01566, 0.83777 )
    );
    const mat3 ACESOutputMat = mat3(
      vec3(  1.60475, -0.10208, -0.00327 ),
      vec3( -0.53108,  1.10813, -0.07276 ),
      vec3( -0.07367, -0.00605,  1.07602 )
    );
    color *= 1.0 / 0.6;
    color = ACESInputMat * color;
    color = RRTAndODTFit( color );
    color = ACESOutputMat * color;
    return clamp( color, 0.0, 1.0 );
  }

  void main() {
    vec4 hdr = texture2D( tScene, vUv );
    vec3 bloom = texture2D( tBloom, vUv ).rgb;
    float worldMask = clamp( hdr.a, 0.0, 1.0 );

    // World pixels receive ACESFilmic + selective bloom; sky pixels keep calibrated colors
    // blended smoothly by MSAA alpha coverage so foliage silhouettes never show halos.
    vec3 mappedWorld = acesFilmic( max( vec3( 0.0 ), hdr.rgb * uExposure + bloom * uBloomStrength ) );
    vec3 mappedSky = clamp( hdr.rgb + bloom * ( uBloomStrength * 0.55 ), 0.0, 1.0 );
    vec3 col = mix( mappedSky, mappedWorld, worldMask );

    // Subtle photographic radial sun-scatter veil when looking toward dusk/day sun
    if ( uSunScatter > 0.001 ) {
      vec2 d = ( vUv - uSunScreen ) * vec2( uAspect, 1.0 );
      float scatter = exp( -dot( d, d ) * 2.8 ) * uSunScatter;
      col = clamp( col + uSunScatterColor * scatter, 0.0, 1.0 );
    }

    // Gentle optical vignette (0.94..1.0) preserving crisp HUD and road visibility
    vec2 vigUv = vUv * 2.0 - 1.0;
    float vig = 1.0 - smoothstep( 0.62, 1.55, dot( vigUv, vigUv ) ) * 0.065;
    col *= vig;

    gl_FragColor = vec4( col, 1.0 );
    #include <colorspace_fragment>
  }
`

function supportsHalfFloatRT(renderer: T.WebGLRenderer): boolean {
  if (!renderer.capabilities.isWebGL2) return false
  const gl = renderer.getContext()
  return Boolean(
    gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'),
  )
}

/**
 * Lean dependency-free WebGL2 HDR post-processing pipeline:
 *   - HalfFloat MSAA scene buffer (4x desktop, 0x mobile)
 *   - Selective dual-Kawase HDR bloom (3 levels desktop, 2 levels mobile)
 *   - Exact ACESFilmic tone mapping on world geometry, preserving calibrated sky/foothills
 *   - Gentle projected atmospheric sun-scatter veil and subtle photographic vignette
 * Returns undefined if disabled (?postfx=0) or unsupported by the WebGL context.
 */
export function createDrivingPostFx(
  renderer: T.WebGLRenderer,
  options: { daylight: boolean; night: boolean; mobile: boolean },
): DrivingPostFx | undefined {
  if (typeof location !== 'undefined' && location.search.includes('postfx=0')) return undefined
  if (!supportsHalfFloatRT(renderer)) return undefined

  const { daylight, night, mobile } = options
  const levels = mobile ? 2 : 3

  const rtSize = new T.Vector2()
  renderer.getDrawingBufferSize(rtSize)
  const initW = Math.max(2, Math.floor(rtSize.x))
  const initH = Math.max(2, Math.floor(rtSize.y))

  const makeRT = (w: number, h: number, samples = 0) =>
    new T.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), {
      type: T.HalfFloatType,
      format: T.RGBAFormat,
      minFilter: T.LinearFilter,
      magFilter: T.LinearFilter,
      depthBuffer: samples >= 0,
      stencilBuffer: false,
      samples,
    })

  const sceneRT = new T.WebGLRenderTarget(initW, initH, {
    type: T.HalfFloatType,
    format: T.RGBAFormat,
    minFilter: T.LinearFilter,
    magFilter: T.LinearFilter,
    depthBuffer: true,
    stencilBuffer: false,
    samples: mobile ? 0 : 4,
  })

  const downRTs: T.WebGLRenderTarget[] = []
  const upRTs: T.WebGLRenderTarget[] = []
  for (let i = 0; i < levels; i++) {
    const scale = 1 << (i + 1)
    const lw = Math.max(1, Math.floor(initW / scale))
    const lh = Math.max(1, Math.floor(initH / scale))
    downRTs.push(makeRT(lw, lh, -1))
    if (i < levels - 1) upRTs.push(makeRT(lw, lh, -1))
  }

  // Single oversized fullscreen triangle (no seam, minimal vertex work)
  const quadGeo = new T.BufferGeometry()
  quadGeo.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
  quadGeo.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2))
  const quadScene = new T.Scene()
  const quadCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)

  const prefilterMat = new T.ShaderMaterial({
    uniforms: {
      tInput: { value: sceneRT.texture },
      uTexelSize: { value: new T.Vector2(1 / initW, 1 / initH) },
      uThreshold: { value: night ? 0.96 : daylight ? 1.28 : 1.22 },
      uSoftKnee: { value: 0.35 },
      uSkyBloom: { value: 0 },
    },
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: PREFILTER_FRAG,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  })

  const downMat = new T.ShaderMaterial({
    uniforms: {
      tInput: { value: null },
      uHalfPixel: { value: new T.Vector2() },
    },
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: KAWASE_DOWN_FRAG,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  })

  const upMat = new T.ShaderMaterial({
    uniforms: {
      tInput: { value: null },
      tBase: { value: null },
      uHalfPixel: { value: new T.Vector2() },
      uWeight: { value: 0.72 },
    },
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: KAWASE_UP_FRAG,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  })

  const compMat = new T.ShaderMaterial({
    uniforms: {
      tScene: { value: sceneRT.texture },
      tBloom: { value: upRTs[0]?.texture ?? downRTs[0].texture },
      uExposure: { value: 1 },
      uBloomStrength: { value: night ? 0.34 : daylight ? 0.11 : 0.19 },
      uSunScreen: { value: new T.Vector2(0.5, 0.5) },
      uSunScatter: { value: 0 },
      uSunScatterColor: { value: new T.Color(daylight ? 0xfff0d0 : 0xffaa6a) },
      uAspect: { value: initW / initH },
    },
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: COMPOSITE_FRAG,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  })

  const quadMesh = new T.Mesh(quadGeo, compMat)
  quadMesh.frustumCulled = false
  quadScene.add(quadMesh)

  const sunWorld = new T.Vector3()
  const sunDirNdc = new T.Vector3()
  const camDir = new T.Vector3()
  const skySunDir = new T.Vector3(Math.sin(1.365), Math.tan(0.151), -Math.cos(1.365)).normalize()
  const daySunDir = new T.Vector3(0.52, 0.76, -0.39).normalize()

  let curW = initW
  let curH = initH

  return {
    resize(width: number, height: number, pixelRatio: number) {
      const bw = Math.max(2, Math.floor(width * pixelRatio))
      const bh = Math.max(2, Math.floor(height * pixelRatio))
      if (bw === curW && bh === curH) return
      curW = bw
      curH = bh
      sceneRT.setSize(bw, bh)
      for (let i = 0; i < levels; i++) {
        const scale = 1 << (i + 1)
        const lw = Math.max(1, Math.floor(bw / scale))
        const lh = Math.max(1, Math.floor(bh / scale))
        downRTs[i].setSize(lw, lh)
        if (i < levels - 1) upRTs[i].setSize(lw, lh)
      }
      prefilterMat.uniforms.uTexelSize.value.set(1 / bw, 1 / bh)
      compMat.uniforms.uAspect.value = bw / bh
    },

    render(scene: T.Scene, camera: T.PerspectiveCamera, exposure: number) {
      const prevTarget = renderer.getRenderTarget()
      const prevTm = renderer.toneMapping
      const prevAlpha = renderer.getClearAlpha()
      const overcast = lookdevUniforms.uOvercast.value

      // 1. Render main HDR linear scene (sky writes alpha = 0 when uPostFx = 1)
      lookdevUniforms.uPostFx.value = 1
      renderer.toneMapping = T.NoToneMapping
      renderer.setClearAlpha(0)
      renderer.setRenderTarget(sceneRT)
      renderer.render(scene, camera)
      lookdevUniforms.uPostFx.value = 0

      // 2. Selective HDR bloom prefilter
      prefilterMat.uniforms.tInput.value = sceneRT.texture
      prefilterMat.uniforms.uSkyBloom.value = night ? 0 : (daylight ? 0.12 : 0.24) * (1 - overcast)
      quadMesh.material = prefilterMat
      renderer.setRenderTarget(downRTs[0])
      renderer.render(quadScene, quadCam)

      // 3. Kawase downsample pyramid
      quadMesh.material = downMat
      for (let i = 1; i < levels; i++) {
        const prev = downRTs[i - 1]
        downMat.uniforms.tInput.value = prev.texture
        downMat.uniforms.uHalfPixel.value.set(0.5 / prev.width, 0.5 / prev.height)
        renderer.setRenderTarget(downRTs[i])
        renderer.render(quadScene, quadCam)
      }

      // 4. Kawase upsample additive pyramid
      quadMesh.material = upMat
      let bloomSrc = downRTs[levels - 1]
      for (let i = levels - 2; i >= 0; i--) {
        const base = downRTs[i]
        const dst = upRTs[i]
        upMat.uniforms.tInput.value = bloomSrc.texture
        upMat.uniforms.tBase.value = base.texture
        upMat.uniforms.uHalfPixel.value.set(0.5 / bloomSrc.width, 0.5 / bloomSrc.height)
        renderer.setRenderTarget(dst)
        renderer.render(quadScene, quadCam)
        bloomSrc = dst
      }

      // 5. Project visual sun for gentle atmospheric radial scatter veil
      const activeSun = daylight ? daySunDir : skySunDir
      camera.getWorldDirection(camDir)
      const facingSun = camDir.dot(activeSun)
      if (!night && overcast < 0.92 && facingSun > 0.15) {
        sunWorld.copy(camera.position).addScaledVector(activeSun, 1000)
        sunDirNdc.copy(sunWorld).project(camera)
        compMat.uniforms.uSunScreen.value.set(sunDirNdc.x * 0.5 + 0.5, sunDirNdc.y * 0.5 + 0.5)
        const baseScatter = daylight ? 0.024 : 0.044
        compMat.uniforms.uSunScatter.value = baseScatter * Math.min(1, (facingSun - 0.15) / 0.65) * (1 - overcast)
      } else {
        compMat.uniforms.uSunScatter.value = 0
      }

      // 6. Composite to screen with ACESFilmic on world + smooth MSAA sky blend
      compMat.uniforms.tScene.value = sceneRT.texture
      compMat.uniforms.tBloom.value = bloomSrc.texture
      compMat.uniforms.uExposure.value = exposure
      compMat.uniforms.uBloomStrength.value = (night ? 0.34 : daylight ? 0.11 : 0.19) * (1 - overcast * 0.25)
      quadMesh.material = compMat
      renderer.setRenderTarget(prevTarget)
      renderer.setClearAlpha(1)
      renderer.render(quadScene, quadCam)

      renderer.toneMapping = prevTm
      renderer.setClearAlpha(prevAlpha)
    },

    dispose() {
      sceneRT.dispose()
      for (const rt of downRTs) rt.dispose()
      for (const rt of upRTs) rt.dispose()
      prefilterMat.dispose()
      downMat.dispose()
      upMat.dispose()
      compMat.dispose()
      quadGeo.dispose()
    },
  }
}
