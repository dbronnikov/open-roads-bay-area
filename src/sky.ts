import * as THREE from 'three'
import { addFoothills } from './foothills'
import { lookdevUniforms } from './lookdev'

// Painted atmosphere and non-eastern sectors. The sun is staged just off the Ayer Street
// sightline, rather than using an astronomical sunset azimuth.
const sunYaw = 1.365
const sunAltitude = 0.151
const tau = Math.PI * 2

// Three periodic, piecewise linear ridge profiles. Bake these once into a
// 16 KB lookup table so the mountains cost a single texture read per pixel.
function makeRidges() {
  const n = 4096
  const map = new Uint8Array(n * 4)
  const contours = [
    [
      0.084, 0.111, 0.105, 0.092, 0.127, 0.114, 0.088, 0.115, 0.119, 0.102, 0.129, 0.151, 0.133, 0.096, 0.12,
      0.092, 0.08,
    ],
    [
      0.062, 0.078, 0.068, 0.083, 0.076, 0.056, 0.081, 0.064, 0.075, 0.093, 0.071, 0.087, 0.098, 0.102, 0.076,
      0.084, 0.066,
    ],
    [
      0.031, 0.047, 0.039, 0.051, 0.054, 0.056, 0.043, 0.051, 0.036, 0.047, 0.064, 0.052, 0.068, 0.065, 0.039,
      0.047, 0.042,
    ],
  ]
  const lerp = (a: number, b: number, k: number) => a + (b - a) * k
  const hash = (x: number) => {
    const s = Math.sin(x * 19.1929) * 8914.23
    return s - Math.floor(s) - 0.5
  }
  for (let i = 0; i < n; ++i) {
    const a = (i + 0.5) / n
    const offset = (a - 0.5) * tau - sunYaw
    const east = Math.max(0, Math.cos(offset))
    for (let row = 0; row < 3; ++row) {
      const angles = contours[row]
      const pos = THREE.MathUtils.clamp(offset * 10 + 8, 0, 15.999)
      const j = Math.floor(pos)
      const shape = lerp(angles[j], angles[j + 1], pos - j)
      let h = lerp(0.046 - row * 0.016, shape, east * east)
      for (let octave = 0; octave < 6; ++octave) {
        const freq = 26 * 2 ** octave
        const seed = 53 * row + freq
        const p = a * freq
        const k = Math.floor(p)
        h +=
          lerp(hash(seed + k), hash(seed + ((k + 1) % freq)), p - k) *
          0.032 *
          0.535 ** octave *
          (0.55 + 0.45 * east)
      }
      map[4 * i + row] = Math.round(Math.max(h, 0) * 1275)
    }
  }
  const tex = new THREE.DataTexture(map, n, 1)
  tex.minFilter = tex.magFilter = THREE.LinearFilter
  tex.wrapS = THREE.RepeatWrapping
  tex.needsUpdate = true
  return tex
}

const atmosphere = /* glsl */ `
  varying vec3 viewRay;
  uniform vec3 toSun;
  uniform bool afterDark;
  uniform bool daylightSky;
  uniform float uOvercast;
  uniform float uPostFx;
  uniform vec3 uWeatherFog;
  uniform sampler2D ridges;
  uniform sampler2D noiseMap;

  vec3 linToSrgb(vec3 c) {
    vec3 lo = c * 12.92;
    vec3 hi = 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
    return mix(lo, hi, step(vec3(0.0031308), c));
  }

  float noiseAt(vec2 p) {
    return texture2D(noiseMap, (p + .5) / vec2(48., 240.)).r;
  }

  // Azimuth in turns, altitude in sine space. Integer multiples of the tile
  // width keep the high stratus field continuous while turning through south.
  float cloudDensity(vec2 p) {
    float a = noiseAt(p);
    float b = noiseAt(p * vec2(3., 2.1));
    float c = noiseAt(p * vec2(8., 3.9));
    return .58 * a + .28 * b + .14 * c;
  }

  // In game coordinates +X is east and -Z is north. Only the two
  // shoulders blend the surveyed terrain with the old painted sectors.
  float eastWeight(vec3 d) {
    float az = degrees(atan(d.x, -d.z));
    return smoothstep(20.,36.,az) * (1.-smoothstep(135.,150.,az));
  }

  vec3 skyColor(vec3 d, float painted) {
    float u = .5 + atan(d.x, -d.z) / 6.2831853;
    float h = d.y;
    float distanceToSun = length(d - toSun);
    float warm = smoothstep(-.25, 1., dot(d.xz, toSun.xz));
    float glow = exp(-5.2 * distanceToSun);
    float px = max(.00015, fwidth(h));
    vec3 fog = vec3(.741, .580, .682);
    vec3 weatherFogSrgb = linToSrgb(uWeatherFog);
    vec3 peaks = texture2D(ridges, vec2(u, .5)).rgb * .2;
    float sunVis = 1. - smoothstep(.14, .68, uOvercast);

    if (daylightSky) {
      vec3 dayFog = mix(vec3(.655, .753, .875), weatherFogSrgb, uOvercast);
      vec3 daySun = normalize(vec3(.52, .76, -.39));
      float dSun = length(d - daySun);
      float dayGlow = exp(-4.8 * dSun);
      vec3 sky = mix(dayFog, vec3(.525, .712, .918), smoothstep(.01, .16, h));
      sky = mix(sky, vec3(.318, .556, .875), smoothstep(.12, .42, h));
      sky = mix(sky, vec3(.195, .412, .776), smoothstep(.38, .88, h));
      sky += vec3(.22, .19, .12) * dayGlow * smoothstep(-.02, .15, h) * sunVis;
      sky += vec3(.95, .92, .80) * exp(-42. * max(dSun - .028, 0.)) * sunVis;
      sky = mix(vec3(1., .99, .94), sky, mix(1., smoothstep(.026 - px, .026 + px, dSun), sunVis));

      // Soft high Bay Area cirrus wisps (expanding to full overcast cloud deck in rain)
      vec2 p = vec2(u * 48., (h + .005 * sin(u * 31.416) + .018 * d.x) * 76.);
      p.x += h * 11.;
      float cloud = cloudDensity(p);
      float coverage = smoothstep(.645, .82, cloud) * smoothstep(.05, .18, h) * (1. - smoothstep(.35, .68, h));
      sky = mix(sky, vec3(.96, .97, .99), coverage * .42 * (1. - uOvercast * .75));
      if (uOvercast > .001) {
        vec3 stormDeck = mix(dayFog * 1.03, dayFog * vec3(.72, .77, .85), smoothstep(.03, .55, h));
        stormDeck *= .91 + .16 * cloud;
        sky = mix(sky, stormDeck, smoothstep(0., .92, uOvercast));
      }

      // Atmospheric sunlit distant ranges outside the surveyed east foothills
      vec3 clearSky = sky;
      vec3 farRidge = mix(vec3(.575, .668, .792), dayFog * .90, uOvercast * .78);
      vec3 midRidge = mix(vec3(.495, .585, .695), dayFog * .82, uOvercast * .78);
      vec3 nearRidge = mix(vec3(.435, .512, .572), dayFog * .74, uOvercast * .78);
      sky = mix(sky, farRidge, smoothstep(-px, px, peaks.r - h));
      sky = mix(sky, midRidge, smoothstep(-px, px, peaks.g - h));
      sky = mix(sky, nearRidge, smoothstep(-px, px, peaks.b - h));
      return mix(dayFog, mix(clearSky, sky, painted), smoothstep(-.006, .062, h));
    }

    if (afterDark) {
      vec3 air = mix(vec3(.20,.216,.325), weatherFogSrgb, uOvercast);
      vec3 dusk = mix(vec3(.365,.283,.414),vec3(.058,.093,.213),smoothstep(0.,.28,h));
      dusk = mix(dusk,vec3(.013,.023,.083),smoothstep(.2,.78,h));
      vec2 tile = vec2(u*288., h*61.);
      vec2 cell = floor(tile);
      cell.y += 48.*floor(cell.x/48.);
      vec2 center = .15 + .7*vec2(noiseAt(cell),noiseAt(cell+13.));
      vec2 delta = fract(tile)-center;
      float starVis = 1. - smoothstep(.12, .60, uOvercast);
      dusk += smoothstep(.87,1.,noiseAt(cell+22.))*exp(-390.*dot(delta,delta))*smoothstep(.08,.22,h)*starVis;
      if (uOvercast > .001) {
        vec2 cp = vec2(u * 36., (h + .01 * d.x) * 60.);
        float nc = cloudDensity(cp);
        vec3 rainNight = mix(air, air * vec3(.52, .58, .74), smoothstep(.02, .48, h));
        rainNight *= .88 + .20 * nc;
        dusk = mix(dusk, rainNight, smoothstep(0., .90, uOvercast));
      }
      dusk = mix(dusk, mix(vec3(.157,.158,.266), air * .84, uOvercast * .72), painted*smoothstep(-px,px,peaks.r-h));
      dusk = mix(dusk, mix(vec3(.108,.123,.209), air * .74, uOvercast * .72), painted*smoothstep(-px,px,peaks.g-h));
      return mix(air,dusk,smoothstep(.0,.042,h));
    }

    // Interpolate in display space for crisp color stops, then return to
    // linear RGB for Three's output transform.
    fog = mix(fog, weatherFogSrgb, uOvercast);
    float t = h + .047 * (1. - warm);
    vec3 sky = mix(vec3(1., .742, .516), vec3(1., .433, .499), smoothstep(.04, .153, t));
    sky = mix(sky, vec3(.667, .39, .692), smoothstep(.123, .23, t));
    sky = mix(sky, vec3(.329, .353, .695), smoothstep(.184, .309, t));
    sky = mix(sky, vec3(.122, .141, .386), smoothstep(.238, .402, t));
    sky = mix(sky, vec3(.047, .065, .213), smoothstep(.408, .85, t));
    sky += glow * vec3(.257, .282, .067) * (1. - smoothstep(.18,.36,h)) * sunVis;

    vec2 star = vec2(u * 240., h * 43.);
    vec2 c = floor(star);
    c.y += 48. * floor(c.x / 48.);
    vec2 jitter = vec2(noiseAt(c), noiseAt(c + vec2(9., 93.))) - .5;
    float r = length(fract(star) - .5 - jitter * .78);
    float light = smoothstep(.83, 1., noiseAt(c + vec2(19., 12.)));
    sky += smoothstep(.165, .336, h) * light
      * (.8 * exp(-780. * r*r) + .23 * exp(-100. * r*r)) * sunVis;

    float radius = .055;
    float halo = max(distanceToSun - radius, 0.);
    sky += vec3(.196,.282,.123) * exp(-33. * halo) * sunVis;
    vec3 sun = mix(vec3(1.,.751,.435), vec3(1.,1.,.864),
                   smoothstep(-radius, radius, h - toSun.y));
    sky = mix(sun, sky, mix(1., smoothstep(radius - px, radius + px, distanceToSun), sunVis));

    // Thin broken bands with a bright lower edge, sheared around the sky.
    vec2 p = vec2(u * 48., (h + .006 * sin(u * 31.416) + .022 * d.x) * 89.);
    p.x += h * 13.;
    p.y += noiseAt(vec2(48. * u, h * 5.)) * .8;
    float cloud = cloudDensity(p);
    float edge = clamp(3.4 * (cloud - cloudDensity(p - vec2(0., .17))), 0., 1.);
    float coverage = smoothstep(.610, .765, cloud) * (1. - smoothstep(.24, .432, h));
    vec3 ink = mix(vec3(.664,.315,.589), vec3(1.,.52,.55), warm);
    ink += vec3(.288,.298,.163) * (edge + glow) - .14 * smoothstep(.185,.32,h);
    sky = mix(sky, ink, coverage * (.44 + edge * .5) * smoothstep(.025,.125,distanceToSun) * (1. - uOvercast * .65));

    if (uOvercast > .001) {
      vec3 duskStorm = mix(fog * 1.02, fog * vec3(.58, .61, .76), smoothstep(.03, .55, h));
      duskStorm += vec3(.12, .065, .055) * warm * (1. - smoothstep(.0, .28, h)) * (1. - uOvercast * .55);
      duskStorm *= .88 + .20 * cloud;
      sky = mix(sky, duskStorm, smoothstep(0., .92, uOvercast));
    }

    // Overlapping silhouettes fade into the same haze as the terrain.
    vec3 clearSky = sky;
    vec3 farRidge = mix(mix(vec3(.532,.414,.654), vec3(.786,.398,.549), warm), fog * .88, uOvercast * .82);
    vec3 midRidge = mix(mix(vec3(.409,.355,.615), vec3(.571,.341,.545), warm), fog * .78, uOvercast * .82);
    vec3 nearRidge = mix(mix(vec3(.306,.314,.557), vec3(.364,.302,.505), warm), fog * .68, uOvercast * .82);
    sky = mix(sky, farRidge + glow * vec3(.278,.155,.038) * sunVis, smoothstep(-px,px,peaks.r-h));
    sky = mix(sky, midRidge + glow * vec3(.200,.072,.045) * sunVis, smoothstep(-px,px,peaks.g-h));
    sky = mix(sky, nearRidge + glow * vec3(.109,.029,.007) * sunVis, smoothstep(-px,px,peaks.b-h));
    sky = mix(fog, mix(clearSky, sky, painted), smoothstep(-.006,.067,h));
    return sky;
  }
`

const fragmentShader = /* glsl */ `
  ${atmosphere}
  void main() {
    vec3 d = normalize(viewRay);
    vec3 sky = skyColor(d, 1. - eastWeight(d));
    float grain = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711,.00584))));
    gl_FragColor = vec4(sRGBTransferEOTF(vec4(clamp(sky + (grain - .5) / 255., 0., 1.), 1.)).rgb, mix(1.0, 0.0, uPostFx));
    #include <colorspace_fragment>
  }
`

export function makeSky(scene: THREE.Scene, hills: THREE.BufferGeometry, daylight: boolean, night = false): (camera: THREE.PerspectiveCamera) => void {
  let seed = 87163
  const noise = Uint8Array.from({ length: 48 * 240 }, () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed >>> 24
  })
  const texture = new THREE.DataTexture(noise, 48, 240, THREE.RedFormat)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.minFilter = texture.magFilter = THREE.LinearFilter
  texture.needsUpdate = true

  const sun = new THREE.Vector3(Math.sin(sunYaw), Math.tan(sunAltitude), -Math.cos(sunYaw)).normalize()
  const material = new THREE.ShaderMaterial({
    uniforms: {
      toSun: { value: sun },
      afterDark: { value: night },
      daylightSky: { value: daylight },
      uOvercast: lookdevUniforms.uOvercast,
      uPostFx: lookdevUniforms.uPostFx,
      uWeatherFog: lookdevUniforms.uWeatherFog,
      ridges: { value: makeRidges() },
      noiseMap: { value: texture },
    },
    side: THREE.BackSide,
    depthWrite: false,
    toneMapped: false,
    vertexShader: /* glsl */ `
      varying vec3 viewRay;
      void main() {
        viewRay = position;
        vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        gl_Position = clip.xyww;
      }`,
    fragmentShader,
  })
  const sky = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), material)
  sky.frustumCulled = false
  // Draw after opaque scenery at far depth, saving fragment work below the skyline.
  sky.renderOrder = 999
  scene.add(sky)
  const east = addFoothills(scene, hills, daylight, material.uniforms, atmosphere)
  const direction = new THREE.Vector3()
  return (camera) => {
    camera.getWorldPosition(sky.position)
    // Skip the draw when the entire view cone points west. Include its
    // corners, even with a wide aspect ratio or steeply tilted camera.
    const p = camera.projectionMatrix.elements
    const r2 = 1 / (p[0] * p[0]) + 1 / (p[5] * p[5])
    // The foothills bypass frustum culling and only contribute beyond 520 m.
    east.visible = camera.far >= 520 && camera.getWorldDirection(direction).x >= -Math.sqrt(r2 / (1 + r2))
  }
}
