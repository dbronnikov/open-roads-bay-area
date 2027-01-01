import * as T from 'three'
import type { Batches } from './batch'
import type { Flat } from './ground'
import type { Terrain } from './map'
import { BAY_AREA_FLEET, pickFleetVehicle, type FleetModelSpec } from './bayAreaFleet.ts'
import { lookdevUniforms } from './lookdev.ts'

// One instance per vehicle. Each silhouette shares its wheels, trim, glass,
// light signatures and body in a single instanced mesh.
//
// finish.w encoding:
//   0.0  = matte plastic / cladding / rubber / dark trim
//   1.0  = primary body paint (takes instanceColor + clearcoat sunset reflection)
//   1.25 = fixed-color glossy paint / chrome / white panda doors / cargo box (keeps finish.rgb + reflection)
//   1.5  = brushed stainless steel (takes instanceColor + boosted metallic reflection)
//   2.0  = dark glossy tinted automotive glass (windshield / side windows / panoramic roof)
//   2.25 = Waymo optical LiDAR lens dome (glossy dark cyan-tinted sensor band)
//   3.0  = procedural spinning alloy wheel disc (finish.xy = local disc UV)
//  -1.0  = warm halogen/LED headlight
//  -2.0  = red LED taillight / rear lightbar (scales with braking intensity when MOVING)
//  -3.0  = cool-white signature LED DRL / full-width lightbar (Rivian, Tesla, Cybertruck, Lucid)
//  -4.0  = police roof lightbar red flasher
//  -5.0  = police roof lightbar blue flasher
//  -6.0  = amber clearance / side marker lamp
const finishes = new T.ShaderMaterial({
  side: T.DoubleSide,
  fog: true,
  uniforms: {
    ...T.UniformsUtils.clone(T.UniformsLib.fog),
    uSunDir: lookdevUniforms.uSunDir,
    uDaylight: lookdevUniforms.uDaylight,
    uNight: lookdevUniforms.uNight,
    uOvercast: lookdevUniforms.uOvercast,
    uWetness: lookdevUniforms.uWetness,
  },
  vertexShader: `
    #include <fog_pars_vertex>
    attribute vec4 finish;
    varying vec3 eye, n;
    varying vec4 panel;
    varying float height;
    #ifdef MOVING
      attribute vec3 motion;
      varying vec3 lamps;
    #endif
    void main() {
      vec4 p = modelMatrix * instanceMatrix * vec4(position, 1.);
      vec4 mvPosition = viewMatrix * p;
      eye = cameraPosition - p.xyz;
      n = mat3(modelMatrix * instanceMatrix) * normal;
      height = position.y;
      panel = finish;
      if ((finish.w > .85 && finish.w < 1.15) || (finish.w > 1.4 && finish.w < 1.6)) {
        panel.rgb = instanceColor;
      }
      #ifdef MOVING
        // (alpha, brakeIntensity, wheelPhaseRad)
        lamps = vec3(motion.x, motion.z, motion.y);
      #endif
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`,
  fragmentShader: `
    #include <fog_pars_fragment>
    uniform vec3 uSunDir;
    uniform float uDaylight, uNight, uOvercast, uWetness;
    varying vec3 eye, n;
    varying vec4 panel;
    varying float height;
    #ifdef MOVING
      varying vec3 lamps;
    #endif
    void main() {
      #ifdef MOVING
        // Screen-door fading keeps the opaque vehicles depth sorted.
        if (lamps.x < 1. && lamps.x < fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711,.00584))))) discard;
      #endif
      vec3 N = gl_FrontFacing ? normalize(n) : -normalize(n);
      vec3 base = panel.rgb;
      if (panel.w > 2.5) {
        vec2 uv = panel.xy;
        float r = length(uv);
        float phase = atan(uv.y, uv.x + .00001);
        #ifdef MOVING
          phase += lamps.z;
        #endif
        float spokes = cos(5. * phase);
        float rimRing = smoothstep(.47, .55, r) * (1. - smoothstep(.59, .65, r));
        float spokeMask = smoothstep(.24, .46, spokes) * (1. - smoothstep(.56, .62, r));
        float hub = 1. - smoothstep(.11, .18, r);
        float alloy = max(hub, max(rimRing, spokeMask * smoothstep(.14, .22, r)));
        float cavity = (1. - smoothstep(.58, .64, r)) * (1. - alloy);
        vec3 tireCol = vec3(.012, .012, .019);
        vec3 alloyCol = vec3(.64, .63, .67);
        vec3 brakeCol = vec3(.036, .036, .046);
        base = mix(tireCol, brakeCol, cavity);
        base = mix(base, alloyCol, alloy);
      }
      bool isGlass = panel.w > 1.85 && panel.w < 2.15;
      bool isLidar = panel.w > 2.15 && panel.w < 2.5;
      bool isStainless = panel.w > 1.38 && panel.w < 1.65;

      // Mode-synced key / fill / sky clearcoat lighting matching lookdev.ts
      vec3 sunKey = normalize(uSunDir);
      vec3 sunSpecDir = normalize(uSunDir);
      float sunDiff = max(0., dot(N, sunKey)) * (1. - uOvercast * .62);
      vec3 duskAmb = vec3(.36, .34, .44) + .24 * N.y;
      vec3 dayAmb = vec3(.44, .48, .56) + .28 * N.y;
      vec3 nightAmb = vec3(.14, .18, .30) + .12 * N.y;
      vec3 amb = mix(mix(duskAmb, dayAmb, uDaylight), nightAmb, uNight);
      vec3 duskSun = vec3(.46, .32, .22);
      vec3 daySun = vec3(.64, .60, .52);
      vec3 nightSun = vec3(.18, .22, .34);
      vec3 keyCol = mix(mix(duskSun, daySun, uDaylight), nightSun, uNight);
      vec3 diffLight = amb + keyCol * sunDiff;
      vec3 c = isGlass
        ? vec3(.006, .011, .024) * (.55 + .15 * sunDiff)
        : base * diffLight;

      if (panel.w > .5 && panel.w < 2.5) {
        vec3 V = normalize(eye);
        vec3 R = reflect(-V, N);
        float ndv = clamp(dot(N, V), 0., 1.);
        float fresnel = pow(1. - ndv, 3.3);
        float horizon = .055 + .018 * sin(39. * R.x) + .013 * sin(83. * R.z);
        float sunSpec = max(0., dot(R, sunSpecDir)) * (1. - uOvercast * .78);
        vec3 sunTint = mix(mix(vec3(1.02, .78, .50), vec3(1.05, 1.0, .92), uDaylight), vec3(.52, .62, .85), uNight);

        if (isGlass) {
          vec3 gGround = mix(vec3(.012, .014, .028), vec3(.04, .048, .055), uDaylight);
          vec3 gHorizon = mix(mix(vec3(.34, .20, .25), vec3(.46, .60, .78), uDaylight), vec3(.09, .12, .22), uNight);
          vec3 gZenith = mix(mix(vec3(.042, .058, .145), vec3(.16, .34, .66), uDaylight), vec3(.02, .035, .09), uNight);
          float hBand = smoothstep(horizon - .02, horizon + .04, R.y) * (1. - smoothstep(horizon + .07, horizon + .24, R.y));
          vec3 gSky = mix(gGround, gZenith, smoothstep(horizon, horizon + .22, R.y));
          gSky = mix(gSky, gHorizon, hBand * .82);
          c += gSky * (.11 + .36 * fresnel) * (1. - uOvercast * .35);
          c += sunTint * .75 * pow(sunSpec, 108.);
        } else if (isLidar) {
          vec3 lSky = mix(vec3(.02, .08, .14), vec3(.14, .44, .58), smoothstep(.0, .45, R.y));
          c += lSky * (.22 + .35 * fresnel);
          c += vec3(.86, .95, 1.) * .85 * pow(sunSpec, 88.);
        } else {
          vec3 gBounce = mix(vec3(.14, .13, .19), vec3(.24, .21, .26), smoothstep(-.65, -.02, R.y));
          vec3 duskSky = mix(mix(vec3(.84, .47, .32), vec3(.42, .26, .48), smoothstep(.10, .28, R.y)), vec3(.14, .17, .38), smoothstep(.24, .54, R.y));
          vec3 daySky = mix(mix(vec3(.62, .74, .88), vec3(.32, .56, .86), smoothstep(.08, .32, R.y)), vec3(.18, .38, .74), smoothstep(.28, .62, R.y));
          vec3 nightSky = mix(vec3(.08, .11, .22), vec3(.03, .05, .12), smoothstep(.08, .52, R.y));
          vec3 skyCol = mix(mix(duskSky, daySky, uDaylight), nightSky, uNight);
          skyCol = mix(skyCol, vec3(dot(skyCol, vec3(.299, .587, .114))) * 1.05, uOvercast * .75);
          vec3 env = mix(gBounce * (1. - uNight * .55), skyCol, smoothstep(horizon - .03, horizon + .05, R.y));
          float reflStrength = (isStainless ? .24 : .048) * (1. + uWetness * .28);
          float edgeWeight = (isStainless ? .38 : .27) * (1. + uWetness * .22);
          float corona = isStainless
            ? pow(sunSpec, 28.) * .42 + pow(sunSpec, 110.) * .72
            : pow(sunSpec, 36.) * .22 + pow(sunSpec, 140.) * .82;
          c += env * (reflStrength + edgeWeight * fresnel);
          c += sunTint * corona;
        }
      }
      float ao = isGlass ? 1. : (.58 + .42 * smoothstep(.05, .72, height));
      gl_FragColor = vec4(c * ao, 1.);
      #ifdef MOVING
        if (panel.w < -.5) {
          float hdrL = mix(mix(1.22, 0.72, uDaylight), 1.48, uNight);
          if (panel.w < -5.5) {
            gl_FragColor.rgb = hdrL * vec3(1.55, .78, .08);
          } else if (panel.w < -4.5) {
            float pulse = .74 + .26 * sin(lamps.z * .42 + 3.14159);
            gl_FragColor.rgb = hdrL * pulse * vec3(.14, .62, 2.35);
          } else if (panel.w < -3.5) {
            float pulse = .74 + .26 * sin(lamps.z * .42);
            gl_FragColor.rgb = hdrL * pulse * vec3(2.2, .08, .05);
          } else if (panel.w < -2.5) {
            gl_FragColor.rgb = hdrL * vec3(1.55, 1.62, 1.82);
          } else if (panel.w < -1.5) {
            gl_FragColor.rgb = hdrL * lamps.y * vec3(1.95, .042, .030);
          } else {
            gl_FragColor.rgb = hdrL * vec3(1.85, 1.56, 1.12);
          }
        }
      #endif
      #include <colorspace_fragment>
      #include <fog_fragment>
    }`,
})

// Legacy flat paint list kept exported for backwards compatibility.
const paints = [
  '#f2f3f5',
  '#cacdd5',
  '#4e535d',
  '#9da5ac',
  '#1d2027',
  '#f9f6ed',
  '#363d47',
  '#24618c',
  '#a8202c',
  '#2d4537',
  '#b4a08b',
  '#203557',
  '#809193',
  '#c62628',
]

// Export all 21 Bay Area fleet models. Index 0 is Tesla Model 3 (4.68m x 1.84m),
// matching libraryGarage.ts rooftop deck silhouettes.
const models = BAY_AREA_FLEET

// Optional future LOD2 .glb mesh override registry so external optimized
// traffic geometries can seamlessly replace procedural archetypes by id.
export type TrafficMeshOverride = { geo: T.BufferGeometry; mat?: T.Material }
const meshOverrides = new Map<string, TrafficMeshOverride>()

export function registerTrafficMeshOverride(id: string, geo: T.BufferGeometry, mat?: T.Material) {
  meshOverrides.set(id, { geo, mat })
}

export function getTrafficMeshOverride(id: string): TrafficMeshOverride | undefined {
  return meshOverrides.get(id)
}

type Vec3 = [number, number, number]
type Finish = [number, number, number, number]

const F_PAINT: Finish = [0, 0, 0, 1]
const F_STAINLESS: Finish = [0, 0, 0, 1.5]
const F_GLASS: Finish = [0.008, 0.014, 0.028, 2]
const F_LIDAR: Finish = [0.03, 0.16, 0.24, 2.25]
const F_PLASTIC: Finish = [0.022, 0.022, 0.032, 0]
const F_DARK_TRIM: Finish = [0.014, 0.014, 0.02, 0]
const F_SOFT_TOP: Finish = [0.042, 0.04, 0.048, 0]
const F_STEEL: Finish = [0.56, 0.58, 0.63, 0]
const F_CHROME: Finish = [0.76, 0.79, 0.84, 1.25]
const F_GLOSS_BLACK: Finish = [0.025, 0.028, 0.038, 1.25]
const F_FIXED_WHITE: Finish = [0.92, 0.93, 0.95, 1.25]
const F_FIXED_SILVER: Finish = [0.76, 0.8, 0.85, 1.25]
const F_CARGO_WHITE: Finish = [0.91, 0.91, 0.89, 1.25]
const F_VTA_BLUE: Finish = [0.015, 0.25, 0.58, 1.25]
const F_VTA_TEAL: Finish = [0.06, 0.54, 0.68, 1.25]
const F_PLATE: Finish = [0.88, 0.87, 0.8, 0]
const F_BEAM: Finish = [0.92, 0.88, 0.78, -1]
const F_TAIL: Finish = [0.68, 0.025, 0.035, -2]
const F_DRL: Finish = [0.86, 0.91, 0.96, -3]
const F_POL_RED: Finish = [0.84, 0.06, 0.06, -4]
const F_POL_BLUE: Finish = [0.08, 0.36, 0.92, -5]
const F_AMBER: Finish = [0.88, 0.48, 0.06, -6]

type BodyStation = {
  z: number
  yBot: number
  yMid: number
  yBelt: number
  yCrown?: number // Optional center-line hood/trunk crown dome height (>= yBelt) for curved bodies
  wBot: number
  wMid: number
  wBelt: number
  top?: Finish
  lower?: Finish
  mid?: Finish
}

type CabStation = {
  z: number
  yBase: number
  yTop: number
  wBase: number
  wTop: number
  roofFace?: Finish
  sideFace?: Finish
}

function norm3(x: number, y: number, z: number): Vec3 {
  const l = Math.hypot(x, y, z) || 1
  return [x / l, y / l, z / l]
}

// Geometry builder with explicit outward winding AND support for both smooth
// Phong-interpolated curved automotive surfaces and crisp flat creases.
function createBuilder() {
  const points: number[] = []
  const normals: number[] = []
  const colors: number[] = []

  function pushVert(p: Vec3, n: Vec3, c: Finish) {
    points.push(p[0], p[1], p[2])
    normals.push(n[0], n[1], n[2])
    colors.push(c[0], c[1], c[2], c[3])
  }

  function tri(a: Vec3, b: Vec3, c: Vec3, out: Vec3, ca: Finish, cb = ca, cc = ca) {
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2]
    const vx = c[0] - a[0],
      vy = c[1] - a[1],
      vz = c[2] - a[2]
    let nx = uy * vz - uz * vy
    let ny = uz * vx - ux * vz
    let nz = ux * vy - uy * vx
    const flip = nx * out[0] + ny * out[1] + nz * out[2] < 0
    if (flip) {
      nx = -nx
      ny = -ny
      nz = -nz
    }
    const n = norm3(nx, ny, nz)
    if (!flip) {
      pushVert(a, n, ca)
      pushVert(b, n, cb)
      pushVert(c, n, cc)
    } else {
      pushVert(a, n, ca)
      pushVert(c, n, cc)
      pushVert(b, n, cb)
    }
  }

  function quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, out: Vec3, f: Finish) {
    tri(a, b, c, out, f)
    tri(a, c, d, out, f)
  }

  // Smoothly shaded triangle & quad with explicit per-vertex outward normals
  // (eliminates diagonal triangulation creases on curved flanks, fastbacks, and windows!).
  function smoothTri(a: Vec3, b: Vec3, c: Vec3, na: Vec3, nb: Vec3, nc: Vec3, f: Finish) {
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2]
    const vx = c[0] - a[0],
      vy = c[1] - a[1],
      vz = c[2] - a[2]
    const fnx = uy * vz - uz * vy
    const fny = uz * vx - ux * vz
    const fnz = ux * vy - uy * vx
    const avgx = na[0] + nb[0] + nc[0],
      avgy = na[1] + nb[1] + nc[1],
      avgz = na[2] + nb[2] + nc[2]
    if (fnx * avgx + fny * avgy + fnz * avgz >= 0) {
      pushVert(a, na, f)
      pushVert(b, nb, f)
      pushVert(c, nc, f)
    } else {
      pushVert(a, na, f)
      pushVert(c, nc, f)
      pushVert(b, nb, f)
    }
  }

  function smoothQuad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, na: Vec3, nb: Vec3, nc: Vec3, nd: Vec3, f: Finish) {
    smoothTri(a, b, c, na, nb, nc, f)
    smoothTri(a, c, d, na, nc, nd, f)
  }

  function panelZ(z: number, x: number, y: number, w: number, h: number, outZ: 1 | -1, f: Finish) {
    const l = x - w * 0.5,
      u = x + w * 0.5
    quad([l, y, z], [u, y, z], [u, y + h, z], [l, y + h, z], [0, 0, outZ], f)
  }

  function panelX(x: number, z0: number, z1: number, y0: number, y1: number, outX: 1 | -1, f: Finish) {
    quad([x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0], [outX, 0, 0], f)
  }

  // Smooth oval/elliptical lens disc (for Porsche 911 frog-eye headlights & Rivian oval stadium pods!).
  function ovalLens(
    cx: number,
    cy: number,
    cz: number,
    rx: number,
    ry: number,
    rz: number,
    outDir: Vec3,
    f: Finish,
    segs = 10,
  ) {
    const n = norm3(outDir[0], outDir[1], outDir[2])
    const center: Vec3 = [cx, cy, cz]
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2
      const a1 = ((i + 1) / segs) * Math.PI * 2
      const p0: Vec3 = [cx + Math.cos(a0) * rx, cy + Math.sin(a0) * ry, cz + Math.sin(a0) * rz]
      const p1: Vec3 = [cx + Math.cos(a1) * rx, cy + Math.sin(a1) * ry, cz + Math.sin(a1) * rz]
      smoothTri(center, p0, p1, n, n, n, f)
    }
  }

  function box(cx: number, cy: number, cz: number, w: number, h: number, d: number, f: Finish, topF = f) {
    const x0 = cx - w * 0.5,
      x1 = cx + w * 0.5
    const y0 = cy - h * 0.5,
      y1 = cy + h * 0.5
    const z0 = cz - d * 0.5,
      z1 = cz + d * 0.5
    quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1], f)
    quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], f)
    quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], f)
    quad([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [1, 0, 0], f)
    quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0], topF)
    quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], f)
  }

  function cylY(cx: number, y0: number, y1: number, cz: number, rx: number, rz: number, segs: number, fSide: Finish, fTop: Finish) {
    const step = (Math.PI * 2) / segs
    for (let i = 0; i < segs; i++) {
      const a0 = i * step,
        a1 = (i + 1) * step
      const n0 = norm3(Math.cos(a0), 0, Math.sin(a0))
      const n1 = norm3(Math.cos(a1), 0, Math.sin(a1))
      const p0: Vec3 = [cx + Math.cos(a0) * rx, y0, cz + Math.sin(a0) * rz]
      const p1: Vec3 = [cx + Math.cos(a1) * rx, y0, cz + Math.sin(a1) * rz]
      const q1: Vec3 = [cx + Math.cos(a1) * rx, y1, cz + Math.sin(a1) * rz]
      const q0: Vec3 = [cx + Math.cos(a0) * rx, y1, cz + Math.sin(a0) * rz]
      smoothQuad(p0, p1, q1, q0, n0, n1, n1, n0, fSide)
      tri([cx, y1, cz], q0, q1, [0, 1, 0], fTop)
    }
  }

  // Sculpted fuselage lofter. When `smoothFlanks` is true, curved side panels and
  // crowned hood/trunk decks use smooth Phong vertex normals (ideal for Tesla,
  // Porsche 911, Lucid, Waymo, Prius, coupes & sedans) while keeping Cybertruck
  // and commercial boxes crisp and faceted.
  function loftBody(stations: BodyStation[], bodyF: Finish, defaultLower: Finish = F_PLASTIC, smoothFlanks = true) {
    const nSt = stations.length
    const sideNorm = (idx: number, side: -1 | 1, yTilt: number): Vec3 => {
      const prev = stations[Math.max(0, idx - 1)]
      const next = stations[Math.min(nSt - 1, idx + 1)]
      const dz = next.z - prev.z || 1
      const dw = (next.wMid - prev.wMid) / dz
      return norm3(side, yTilt, -dw * 0.85)
    }

    for (let i = 0; i < nSt - 1; i++) {
      const a = stations[i],
        b = stations[i + 1]
      const fLower = b.lower ?? defaultLower
      const fMid = b.mid ?? bodyF
      const fTop = b.top ?? bodyF
      const ayMidHi = a.yMid + (a.yBelt - a.yMid) * 0.58
      const byMidHi = b.yMid + (b.yBelt - b.yMid) * 0.58
      const awMidHi = a.wMid + (a.wBelt - a.wMid) * 0.22
      const bwMidHi = b.wMid + (b.wBelt - b.wMid) * 0.22

      for (const s of [-1, 1] as const) {
        if (smoothFlanks) {
          const naBot = sideNorm(i, s, -0.35),
            nbBot = sideNorm(i + 1, s, -0.35)
          const naMid = sideNorm(i, s, -0.02),
            nbMid = sideNorm(i + 1, s, -0.02)
          const naHi = sideNorm(i, s, 0.16),
            nbHi = sideNorm(i + 1, s, 0.16)
          const naBelt = sideNorm(i, s, 0.42),
            nbBelt = sideNorm(i + 1, s, 0.42)

          smoothQuad(
            [s * a.wBot, a.yBot, a.z],
            [s * b.wBot, b.yBot, b.z],
            [s * b.wMid, b.yMid, b.z],
            [s * a.wMid, a.yMid, a.z],
            naBot,
            nbBot,
            nbMid,
            naMid,
            fLower,
          )
          smoothQuad(
            [s * a.wMid, a.yMid, a.z],
            [s * b.wMid, b.yMid, b.z],
            [s * bwMidHi, byMidHi, b.z],
            [s * awMidHi, ayMidHi, a.z],
            naMid,
            nbMid,
            nbHi,
            naHi,
            fMid,
          )
          smoothQuad(
            [s * awMidHi, ayMidHi, a.z],
            [s * bwMidHi, byMidHi, b.z],
            [s * b.wBelt, b.yBelt, b.z],
            [s * a.wBelt, a.yBelt, a.z],
            naHi,
            nbHi,
            nbBelt,
            naBelt,
            fMid,
          )
        } else {
          const outLow: Vec3 = [s, -0.15, 0]
          const outX: Vec3 = [s, 0.12, 0]
          quad([s * a.wBot, a.yBot, a.z], [s * b.wBot, b.yBot, b.z], [s * b.wMid, b.yMid, b.z], [s * a.wMid, a.yMid, a.z], outLow, fLower)
          quad([s * a.wMid, a.yMid, a.z], [s * b.wMid, b.yMid, b.z], [s * b.wBelt, b.yBelt, b.z], [s * a.wBelt, a.yBelt, a.z], outX, fMid)
        }
      }

      // Top deck (curved crown when yCrown is set, else clean flat deck)
      const aCrown = a.yCrown ?? a.yBelt
      const bCrown = b.yCrown ?? b.yBelt
      if (smoothFlanks && (aCrown > a.yBelt + 0.002 || bCrown > b.yBelt + 0.002)) {
        const dz = b.z - a.z || 1
        const slopeZ = -(bCrown - aCrown) / dz
        const nCenter = norm3(0, 1, slopeZ)
        for (const s of [-1, 1] as const) {
          const nEdge = norm3(s * 0.24, 0.96, slopeZ)
          smoothQuad(
            [0, aCrown, a.z],
            [s * a.wBelt, a.yBelt, a.z],
            [s * b.wBelt, b.yBelt, b.z],
            [0, bCrown, b.z],
            nCenter,
            nEdge,
            nEdge,
            nCenter,
            fTop,
          )
        }
      } else {
        quad(
          [-a.wBelt, a.yBelt, a.z],
          [a.wBelt, a.yBelt, a.z],
          [b.wBelt, b.yBelt, b.z],
          [-b.wBelt, b.yBelt, b.z],
          [0, 1, 0],
          fTop,
        )
      }
      // Underbody
      quad(
        [-a.wBot, a.yBot, a.z],
        [a.wBot, a.yBot, a.z],
        [b.wBot, b.yBot, b.z],
        [-b.wBot, b.yBot, b.z],
        [0, -1, 0],
        F_DARK_TRIM,
      )
    }

    // Front nose cap (gently rounded when smoothFlanks is true; bulge kept <= 0.042m so fascia lamps/grilles sit 100% flush!)
    const f0 = stations[0]
    const f0Crown = f0.yCrown ?? f0.yBelt
    if (smoothFlanks) {
      const nL = norm3(-0.32, 0, -0.95),
        nR = norm3(0.32, 0, -0.95),
        nC: Vec3 = [0, 0.08, -1]
      const nLB = norm3(-0.32, -0.25, -0.92),
        nRB = norm3(0.32, -0.25, -0.92),
        nCB = norm3(0, -0.25, -0.97)
      const nLT = norm3(-0.32, 0.32, -0.89),
        nRT = norm3(0.32, 0.32, -0.89),
        nCT = norm3(0, 0.36, -0.93)
      smoothQuad([-f0.wBot, f0.yBot, f0.z], [0, f0.yBot, f0.z - 0.032], [0, f0.yMid, f0.z - 0.042], [-f0.wMid, f0.yMid, f0.z], nLB, nCB, nC, nL, f0.lower ?? defaultLower)
      smoothQuad([0, f0.yBot, f0.z - 0.032], [f0.wBot, f0.yBot, f0.z], [f0.wMid, f0.yMid, f0.z], [0, f0.yMid, f0.z - 0.042], nCB, nRB, nR, nC, f0.lower ?? defaultLower)
      smoothQuad([-f0.wMid, f0.yMid, f0.z], [0, f0.yMid, f0.z - 0.042], [0, f0Crown, f0.z - 0.022], [-f0.wBelt, f0.yBelt, f0.z], nL, nC, nCT, nLT, f0.mid ?? bodyF)
      smoothQuad([0, f0.yMid, f0.z - 0.042], [f0.wMid, f0.yMid, f0.z], [f0.wBelt, f0.yBelt, f0.z], [0, f0Crown, f0.z - 0.022], nC, nR, nRT, nCT, f0.mid ?? bodyF)
      smoothTri([-f0.wBelt, f0.yBelt, f0.z], [0, f0Crown, f0.z - 0.022], [0, f0Crown, f0.z], nLT, nCT, [0, 1, -0.15], f0.top ?? bodyF)
      smoothTri([f0.wBelt, f0.yBelt, f0.z], [0, f0Crown, f0.z], [0, f0Crown, f0.z - 0.022], nRT, [0, 1, -0.15], nCT, f0.top ?? bodyF)
    } else {
      quad([-f0.wBot, f0.yBot, f0.z], [f0.wBot, f0.yBot, f0.z], [f0.wMid, f0.yMid, f0.z], [-f0.wMid, f0.yMid, f0.z], [0, 0, -1], f0.lower ?? defaultLower)
      quad([-f0.wMid, f0.yMid, f0.z], [f0.wMid, f0.yMid, f0.z], [f0.wBelt, f0.yBelt, f0.z], [-f0.wBelt, f0.yBelt, f0.z], [0, 0, -1], f0.mid ?? bodyF)
    }

    // Rear tail cap (bulge kept <= 0.036m so rear lamps/lightbars sit 100% flush!)
    const r0 = stations[nSt - 1]
    const r0Crown = r0.yCrown ?? r0.yBelt
    if (smoothFlanks) {
      const nL = norm3(-0.28, 0, 0.96),
        nR = norm3(0.28, 0, 0.96),
        nC: Vec3 = [0, 0.06, 1]
      const nLB = norm3(-0.28, -0.22, 0.93),
        nRB = norm3(0.28, -0.22, 0.93),
        nCB = norm3(0, -0.22, 0.97)
      const nLT = norm3(-0.28, 0.28, 0.92),
        nRT = norm3(0.28, 0.28, 0.92),
        nCT = norm3(0, 0.30, 0.95)
      smoothQuad([-r0.wBot, r0.yBot, r0.z], [0, r0.yBot, r0.z + 0.028], [0, r0.yMid, r0.z + 0.036], [-r0.wMid, r0.yMid, r0.z], nLB, nCB, nC, nL, r0.lower ?? defaultLower)
      smoothQuad([0, r0.yBot, r0.z + 0.028], [r0.wBot, r0.yBot, r0.z], [r0.wMid, r0.yMid, r0.z], [0, r0.yMid, r0.z + 0.036], nCB, nRB, nR, nC, r0.lower ?? defaultLower)
      smoothQuad([-r0.wMid, r0.yMid, r0.z], [0, r0.yMid, r0.z + 0.036], [0, r0Crown, r0.z + 0.018], [-r0.wBelt, r0.yBelt, r0.z], nL, nC, nCT, nLT, r0.mid ?? bodyF)
      smoothQuad([0, r0.yMid, r0.z + 0.036], [r0.wMid, r0.yMid, r0.z], [r0.wBelt, r0.yBelt, r0.z], [0, r0Crown, r0.z + 0.018], nC, nR, nRT, nCT, r0.mid ?? bodyF)
      smoothTri([-r0.wBelt, r0.yBelt, r0.z], [0, r0Crown, r0.z], [0, r0Crown, r0.z + 0.018], nLT, [0, 1, 0.15], nCT, r0.top ?? bodyF)
      smoothTri([r0.wBelt, r0.yBelt, r0.z], [0, r0Crown, r0.z + 0.018], [0, r0Crown, r0.z], nRT, nCT, [0, 1, 0.15], r0.top ?? bodyF)
    } else {
      quad([-r0.wBot, r0.yBot, r0.z], [r0.wBot, r0.yBot, r0.z], [r0.wMid, r0.yMid, r0.z], [-r0.wMid, r0.yMid, r0.z], [0, 0, 1], r0.lower ?? defaultLower)
      quad([-r0.wMid, r0.yMid, r0.z], [r0.wMid, r0.yMid, r0.z], [r0.wBelt, r0.yBelt, r0.z], [-r0.wBelt, r0.yBelt, r0.z], [0, 0, 1], r0.mid ?? bodyF)
    }
  }

  // Smooth, crease-free automotive greenhouse lofter!
  // Uses analytic outward side-glass normals so non-coplanar curved side windows
  // and tapered rear quarter windows NEVER develop diagonal light/dark splits.
  function loftGreenhouse(
    cab: CabStation[],
    defaultRoof: Finish,
    pillarF: Finish,
    glassF: Finish = F_GLASS,
    addRearGlass = true,
  ) {
    const first = cab[0],
      second = cab[1]
    const nCab = cab.length
    const prev = cab[nCab - 2],
      last = cab[nCab - 1]

    // Smooth analytic side normal at any cabin station (tumblehome + slight longitudinal curvature)
    const cabSideN = (idx: number, side: -1 | 1): Vec3 => {
      const s0 = cab[Math.max(0, idx - 1)],
        s1 = cab[Math.min(nCab - 1, idx + 1)]
      const st = cab[idx]
      const dy = Math.max(0.18, st.yTop - st.yBase)
      const dwY = (st.wBase - st.wTop) / dy
      const dz = s1.z - s0.z || 1
      const dwZ = (s1.wTop - s0.wTop) / dz
      return norm3(side, Math.min(0.45, Math.max(0.12, dwY)), -dwZ * 0.45)
    }

    // Raked front windshield (smooth across width)
    const wsSlope = norm3(0, second.z - first.z, -(second.yTop - first.yBase))
    const wsL = norm3(-0.18, wsSlope[1], wsSlope[2])
    const wsR = norm3(0.18, wsSlope[1], wsSlope[2])
    smoothQuad(
      [-first.wBase, first.yBase, first.z],
      [first.wBase, first.yBase, first.z],
      [second.wTop, second.yTop, second.z],
      [-second.wTop, second.yTop, second.z],
      wsL,
      wsR,
      wsR,
      wsL,
      glassF,
    )

    // Crisp A-pillars flanking windshield
    for (const s of [-1, 1] as const) {
      const pw = 0.08
      quad(
        [s * (first.wBase + 0.005), first.yBase, first.z - 0.006],
        [s * (first.wBase - pw), first.yBase, first.z - 0.006],
        [s * (second.wTop - pw), second.yTop, second.z - 0.006],
        [s * (second.wTop + 0.005), second.yTop, second.z - 0.006],
        [s * 0.32, 0.48, -0.82],
        pillarF,
      )
    }

    // Smoothly curved roof sections + side glass/cargo walls
    for (let i = 1; i < nCab - 2; i++) {
      const a = cab[i],
        b = cab[i + 1]
      const dz = b.z - a.z || 1
      const roofSlope = -(b.yTop - a.yTop) / dz
      const nrA = norm3(0, 1, roofSlope)
      const nrB = norm3(0, 1, roofSlope)
      smoothQuad(
        [-a.wTop, a.yTop, a.z],
        [a.wTop, a.yTop, a.z],
        [b.wTop, b.yTop, b.z],
        [-b.wTop, b.yTop, b.z],
        nrA,
        nrA,
        nrB,
        nrB,
        b.roofFace ?? defaultRoof,
      )
      for (const s of [-1, 1] as const) {
        // Side roof header rail
        const na = cabSideN(i, s),
          nb = cabSideN(i + 1, s)
        quad(
          [s * (a.wTop + 0.004), a.yTop - 0.042, a.z],
          [s * (b.wTop + 0.004), b.yTop - 0.042, b.z],
          [s * (b.wTop + 0.004), b.yTop, b.z],
          [s * (a.wTop + 0.004), a.yTop, a.z],
          [s, 0.4, 0],
          pillarF,
        )
        // Smooth side window or cargo wall panel (ZERO diagonal crease!)
        smoothQuad(
          [s * a.wBase, a.yBase, a.z],
          [s * b.wBase, b.yBase, b.z],
          [s * b.wTop, b.yTop, b.z],
          [s * a.wTop, a.yTop, a.z],
          na,
          nb,
          nb,
          na,
          b.sideFace ?? glassF,
        )
      }
    }

    // Front side triangle beside A-pillar (first -> second), using unified smooth side normal!
    for (const s of [-1, 1] as const) {
      const nSide = cabSideN(1, s)
      smoothTri(
        [s * first.wBase, first.yBase, first.z],
        [s * second.wBase, second.yBase, second.z],
        [s * second.wTop, second.yTop, second.z],
        nSide,
        nSide,
        nSide,
        second.sideFace ?? glassF,
      )
      // Side A-pillar trim
      quad(
        [s * (first.wBase + 0.006), first.yBase, first.z],
        [s * (first.wBase + 0.006), first.yBase, first.z + 0.075],
        [s * (second.wTop + 0.006), second.yTop, second.z + 0.075],
        [s * (second.wTop + 0.006), second.yTop, second.z],
        nSide,
        pillarF,
      )
    }

    // Rear window & non-degenerate tapered quarter glass + solid painted C/D-pillar sail!
    const rearF = addRearGlass ? glassF : (last.sideFace ?? pillarF)
    const rwSlope = norm3(0, last.z - prev.z, prev.yTop - last.yBase)
    const rwL = norm3(-0.16, rwSlope[1], rwSlope[2])
    const rwR = norm3(0.16, rwSlope[1], rwSlope[2])
    smoothQuad(
      [-prev.wTop, prev.yTop, prev.z],
      [prev.wTop, prev.yTop, prev.z],
      [last.wBase, last.yBase, last.z],
      [-last.wBase, last.yBase, last.z],
      rwL,
      rwR,
      rwR,
      rwL,
      rearF,
    )
    for (const s of [-1, 1] as const) {
      const nRearSide = cabSideN(nCab - 2, s)
      // Keep a non-degenerate quarter window trapezoid/triangle + clean solid C/D-pillar sail
      // sharing the exact same smooth outward side normal (ZERO harsh light/dark split!)
      const frac = 0.54
      const qZ = prev.z + (last.z - prev.z) * frac
      const qY = prev.yBase + (last.yBase - prev.yBase) * frac
      const qW = prev.wBase + (last.wBase - prev.wBase) * frac
      const cTopZ = prev.z + (last.z - prev.z) * 0.24
      const cTopY = prev.yTop + (last.yBase - prev.yTop) * 0.24
      const cTopW = prev.wTop + (last.wBase - prev.wTop) * 0.24

      // Quarter glass panel (clean quad when height > 0.08m, else single smooth triangle)
      smoothQuad(
        [s * prev.wBase, prev.yBase, prev.z],
        [s * qW, qY, qZ],
        [s * cTopW, cTopY, cTopZ],
        [s * prev.wTop, prev.yTop, prev.z],
        nRearSide,
        nRearSide,
        nRearSide,
        nRearSide,
        last.sideFace ?? glassF,
      )
      // Solid C/D-pillar sail behind quarter glass
      smoothTri(
        [s * qW, qY, qZ],
        [s * last.wBase, last.yBase, last.z],
        [s * cTopW, cTopY, cTopZ],
        nRearSide,
        nRearSide,
        nRearSide,
        pillarF,
      )
      // Rear window frame pillar edges
      const pw = 0.09
      quad(
        [s * (prev.wTop + 0.004), prev.yTop, prev.z + 0.006],
        [s * (prev.wTop - pw), prev.yTop, prev.z + 0.006],
        [s * (last.wBase - pw), last.yBase, last.z + 0.006],
        [s * (last.wBase + 0.004), last.yBase, last.z + 0.006],
        [s * 0.3, 0.45, 0.82],
        pillarF,
      )
    }

    // Sleek dark B-pillar vertical divider
    if (nCab >= 4) {
      const midIdx = Math.floor(nCab / 2)
      const mid = cab[midIdx]
      const bF = mid.sideFace === glassF || !mid.sideFace ? F_GLOSS_BLACK : pillarF
      for (const s of [-1, 1] as const) {
        const nMid = cabSideN(midIdx, s)
        quad(
          [s * (mid.wBase + 0.005), mid.yBase, mid.z - 0.04],
          [s * (mid.wBase + 0.005), mid.yBase, mid.z + 0.04],
          [s * (mid.wTop + 0.005), mid.yTop, mid.z + 0.04],
          [s * (mid.wTop + 0.005), mid.yTop, mid.z - 0.04],
          nMid,
          bF,
        )
      }
    }
  }

  function addWingMirrors(wBelt: number, yBelt: number, zFront: number, f: Finish) {
    for (const s of [-1, 1] as const) {
      box(s * (wBelt + 0.075), yBelt + 0.065, zFront + 0.18, 0.15, 0.09, 0.11, f)
    }
  }

  function addDoorHandles(wMid: number, yHandle: number, zs: number[], f: Finish = F_STEEL) {
    for (const s of [-1, 1] as const) {
      for (const z of zs) {
        panelX(s * (wMid + 0.008), z - 0.085, z + 0.085, yHandle - 0.016, yHandle + 0.016, s, f)
      }
    }
  }

  // Rounder 14-segment wheels with slightly wider, more planted tires and
  // recessed dark circular wheel-well shadow rings (never sticking below sill!).
  function addWheels(spec: FleetModelSpec, wheelInset = 0.025, treadWidth = 0.26, archTrim = false) {
    const { halfWidth: w, axle, tire } = spec
    const segs = 14
    for (const side of [-1, 1] as const) {
      const outer = side * (w + wheelInset)
      const inner = outer - side * treadWidth
      for (const z of [-axle, axle]) {
        if (archTrim) {
          // Crisp SUV/truck matte-black fender flare strictly around upper tire perimeter
          const archR = tire * 1.07
          const archOuter = side * (w + 0.008)
          for (let k = 0; k < 6; k++) {
            const a0 = -Math.PI * 0.44 + (k / 6) * Math.PI * 0.88
            const a1 = -Math.PI * 0.44 + ((k + 1) / 6) * Math.PI * 0.88
            const z0 = z + Math.sin(a0) * archR,
              y0 = tire + Math.cos(a0) * archR
            const z1 = z + Math.sin(a1) * archR,
              y1 = tire + Math.cos(a1) * archR
            const z0o = z + Math.sin(a0) * (archR + 0.065),
              y0o = tire + Math.cos(a0) * (archR + 0.065)
            const z1o = z + Math.sin(a1) * (archR + 0.065),
              y1o = tire + Math.cos(a1) * (archR + 0.065)
            quad([archOuter, y0, z0], [archOuter, y1, z1], [archOuter, y1o, z1o], [archOuter, y0o, z0o], [side, 0, 0], F_PLASTIC)
          }
        }
        const rim = (i: number): Finish => [Math.sin((i * 2 * Math.PI) / segs), Math.cos((i * 2 * Math.PI) / segs), 0, 3]
        const at = (u: number, i: number): Vec3 => [u, tire * (1 + rim(i)[1]), z + tire * rim(i)[0]]
        for (let i = 0; i < segs; i++) {
          const a0 = at(inner, i),
            b0 = at(outer, i),
            b1 = at(outer, i + 1),
            a1 = at(inner, i + 1)
          const am = ((i + 0.5) * 2 * Math.PI) / segs
          quad(a0, b0, b1, a1, [0, Math.cos(am), Math.sin(am)], F_DARK_TRIM)
          tri([outer, tire, z], b0, b1, [side, 0, 0], [0, 0, 0, 3], rim(i), rim(i + 1))
        }
      }
    }
  }

  function addRearWing(z: number, yBase: number, wingH: number, halfSpan: number, chord: number, fWing: Finish, fMount: Finish = F_GLOSS_BLACK) {
    const yTop = yBase + wingH
    box(0, yTop, z, halfSpan * 2, 0.042, chord, fWing)
    for (const s of [-1, 1] as const) {
      box(s * (halfSpan * 0.56), yBase + wingH * 0.5, z - 0.02, 0.032, wingH, chord * 0.65, fMount)
      box(s * halfSpan, yTop - 0.01, z, 0.026, 0.125, chord * 1.12, fMount)
    }
  }

  function build(): T.BufferGeometry {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
    geo.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
    geo.setAttribute('finish', new T.Float32BufferAttribute(colors, 4))
    return geo
  }

  return {
    tri,
    quad,
    smoothTri,
    smoothQuad,
    panelZ,
    panelX,
    ovalLens,
    box,
    cylY,
    loftBody,
    loftGreenhouse,
    addWingMirrors,
    addDoorHandles,
    addWheels,
    addRearWing,
    build,
  }
}

function vehicle(spec: FleetModelSpec): T.BufferGeometry {
  const override = meshOverrides.get(spec.id)
  if (override) return override.geo

  const b = createBuilder()
  const { halfWidth: w, end, sill, roof, silhouette } = spec

  switch (silhouette) {
    case 'tesla_sedan': {
      // Tesla Model 3: sleek curved grille-less aero nose, curved tumblehome flanks,
      // continuous arched fastback teardrop panoramic glass roof flowing right to subtle ducktail!
      b.loftBody(
        [
          { z: -end, yBot: 0.21, yMid: 0.44, yBelt: 0.58, yCrown: 0.61, wBot: w * 0.78, wMid: w * 0.86, wBelt: w * 0.76, lower: F_PAINT },
          { z: -end + 0.28, yBot: 0.19, yMid: 0.49, yBelt: 0.72, yCrown: 0.76, wBot: w * 0.90, wMid: w * 0.97, wBelt: w * 0.89, lower: F_PAINT },
          { z: -1.35, yBot: 0.18, yMid: 0.52, yBelt: 0.83, yCrown: 0.87, wBot: w * 0.94, wMid: w, wBelt: w * 0.94, lower: F_PAINT },
          { z: -1.04, yBot: 0.18, yMid: 0.53, yBelt: sill, yCrown: sill + 0.03, wBot: w * 0.95, wMid: w, wBelt: w * 0.94, lower: F_PLASTIC },
          { z: 1.18, yBot: 0.19, yMid: 0.56, yBelt: sill + 0.05, yCrown: sill + 0.08, wBot: w * 0.95, wMid: w * 1.01, wBelt: w * 0.94, lower: F_PLASTIC },
          { z: end - 0.48, yBot: 0.23, yMid: 0.60, yBelt: sill + 0.09, yCrown: sill + 0.11, wBot: w * 0.91, wMid: w * 0.97, wBelt: w * 0.90, lower: F_PAINT },
          { z: end - 0.14, yBot: 0.27, yMid: 0.60, yBelt: sill + 0.08, yCrown: sill + 0.09, wBot: w * 0.84, wMid: w * 0.91, wBelt: w * 0.85, lower: F_PAINT },
          { z: end, yBot: 0.30, yMid: 0.58, yBelt: sill + 0.03, yCrown: sill + 0.04, wBot: w * 0.76, wMid: w * 0.83, wBelt: w * 0.78, lower: F_PLASTIC },
        ],
        F_PAINT,
        F_PLASTIC,
        true,
      )
      // Smooth 5-station arched Tesla teardrop fastback canopy!
      b.loftGreenhouse(
        [
          { z: -1.04, yBase: sill, yTop: sill, wBase: w * 0.90, wTop: w * 0.90 },
          { z: -0.34, yBase: sill + 0.01, yTop: roof - 0.03, wBase: w * 0.91, wTop: w * 0.72, roofFace: F_GLASS },
          { z: 0.18, yBase: sill + 0.02, yTop: roof, wBase: w * 0.91, wTop: w * 0.71, roofFace: F_GLASS },
          { z: 0.78, yBase: sill + 0.04, yTop: roof - 0.06, wBase: w * 0.90, wTop: w * 0.69, roofFace: F_GLASS },
          { z: end - 0.34, yBase: sill + 0.09, yTop: sill + 0.09, wBase: w * 0.86, wTop: w * 0.86 },
        ],
        F_GLASS,
        F_PAINT,
      )
      // Slim lower grille-less intake slot & rear license plate
      b.panelZ(-end - 0.055, 0, 0.24, w * 0.82, 0.10, -1, F_DARK_TRIM)
      b.panelZ(end + 0.055, 0, 0.44, 0.36, 0.14, 1, F_PLATE)
      for (const s of [-1, 1] as const) {
        // Swept Highland/Model 3 razor-thin curved LED headlights
        b.quad(
          [s * (w * 0.36), 0.54, -end - 0.036],
          [s * (w * 0.76), 0.62, -end + 0.16],
          [s * (w * 0.76), 0.67, -end + 0.20],
          [s * (w * 0.36), 0.58, -end - 0.028],
          [s * 0.35, 0.42, -0.84],
          F_DRL,
        )
        b.panelZ(-end - 0.048, s * (w * 0.48), 0.52, 0.28, 0.045, -1, F_BEAM)
        // Sleek C-shaped wrap-around Tesla LED taillights
        b.panelZ(end + 0.044, s * (w * 0.48), sill - 0.12, 0.42, 0.095, 1, F_TAIL)
        b.quad(
          [s * (w * 0.88), sill - 0.12, end - 0.22],
          [s * (w * 0.79), sill - 0.12, end + 0.044],
          [s * (w * 0.79), sill - 0.025, end + 0.044],
          [s * (w * 0.88), sill - 0.025, end - 0.22],
          [s * 0.84, 0.1, 0.52],
          F_TAIL,
        )
      }
      b.addWingMirrors(w * 0.92, sill, -1.02, F_PAINT)
      b.addDoorHandles(w, sill - 0.14, [-0.08, 0.80], F_GLOSS_BLACK)
      b.addWheels(spec, 0.02, 0.26, false)
      break
    }

    case 'tesla_crossover': {
      // Tesla Model Y: taller rounded egg-fastback EV crossover, curved nose, arched panoramic dome!
      b.loftBody(
        [
          { z: -end, yBot: 0.23, yMid: 0.50, yBelt: 0.68, yCrown: 0.72, wBot: w * 0.79, wMid: w * 0.87, wBelt: w * 0.78, lower: F_PLASTIC },
          { z: -end + 0.32, yBot: 0.21, yMid: 0.55, yBelt: 0.84, yCrown: 0.88, wBot: w * 0.91, wMid: w * 0.98, wBelt: w * 0.91, lower: F_PLASTIC },
          { z: -1.36, yBot: 0.21, yMid: 0.58, yBelt: 0.95, yCrown: 0.99, wBot: w * 0.95, wMid: w, wBelt: w * 0.95, lower: F_PLASTIC },
          { z: -1.04, yBot: 0.21, yMid: 0.59, yBelt: sill, yCrown: sill + 0.03, wBot: w * 0.95, wMid: w, wBelt: w * 0.95, lower: F_PLASTIC },
          { z: 1.24, yBot: 0.22, yMid: 0.63, yBelt: sill + 0.06, yCrown: sill + 0.09, wBot: w * 0.95, wMid: w * 1.01, wBelt: w * 0.95, lower: F_PLASTIC },
          { z: end - 0.40, yBot: 0.26, yMid: 0.66, yBelt: sill + 0.11, yCrown: sill + 0.13, wBot: w * 0.90, wMid: w * 0.96, wBelt: w * 0.90, lower: F_PLASTIC },
          { z: end - 0.12, yBot: 0.29, yMid: 0.66, yBelt: sill + 0.10, yCrown: sill + 0.11, wBot: w * 0.84, wMid: w * 0.90, wBelt: w * 0.84, lower: F_PLASTIC },
          { z: end, yBot: 0.32, yMid: 0.64, yBelt: sill + 0.06, yCrown: sill + 0.07, wBot: w * 0.77, wMid: w * 0.84, wBelt: w * 0.79, lower: F_PLASTIC },
        ],
        F_PAINT,
        F_PLASTIC,
        true,
      )
      // Signature Model Y rounded egg-arch panoramic glass fastback roof!
      b.loftGreenhouse(
        [
          { z: -1.06, yBase: sill, yTop: sill, wBase: w * 0.91, wTop: w * 0.91 },
          { z: -0.36, yBase: sill + 0.01, yTop: roof - 0.04, wBase: w * 0.92, wTop: w * 0.74, roofFace: F_GLASS },
          { z: 0.22, yBase: sill + 0.03, yTop: roof, wBase: w * 0.92, wTop: w * 0.73, roofFace: F_GLASS },
          { z: 0.92, yBase: sill + 0.06, yTop: roof - 0.07, wBase: w * 0.91, wTop: w * 0.70, roofFace: F_GLASS },
          { z: end - 0.20, yBase: sill + 0.10, yTop: sill + 0.10, wBase: w * 0.85, wTop: w * 0.85 },
        ],
        F_GLASS,
        F_PAINT,
      )
      b.panelZ(-end - 0.055, 0, 0.27, w * 0.88, 0.12, -1, F_DARK_TRIM)
      b.panelZ(end + 0.055, 0, 0.48, 0.36, 0.14, 1, F_PLATE)
      for (const s of [-1, 1] as const) {
        b.quad(
          [s * (w * 0.36), 0.62, -end - 0.036],
          [s * (w * 0.78), 0.72, -end + 0.18],
          [s * (w * 0.78), 0.77, -end + 0.22],
          [s * (w * 0.36), 0.67, -end - 0.028],
          [s * 0.35, 0.42, -0.84],
          F_DRL,
        )
        b.panelZ(-end - 0.048, s * (w * 0.48), 0.60, 0.28, 0.05, -1, F_BEAM)
        b.panelZ(end + 0.044, s * (w * 0.50), sill - 0.12, 0.44, 0.105, 1, F_TAIL)
        b.quad(
          [s * (w * 0.89), sill - 0.12, end - 0.22],
          [s * (w * 0.80), sill - 0.12, end + 0.044],
          [s * (w * 0.80), sill - 0.015, end + 0.044],
          [s * (w * 0.89), sill - 0.015, end - 0.22],
          [s * 0.84, 0.1, 0.52],
          F_TAIL,
        )
      }
      b.addWingMirrors(w * 0.93, sill, -1.04, F_PAINT)
      b.addDoorHandles(w, sill - 0.15, [-0.10, 0.84], F_GLOSS_BLACK)
      b.addWheels(spec, 0.02, 0.26, true)
      break
    }

    case 'tesla_flagship': {
      // Tesla Model S / Model X Flagship EV: longer, wider, lower athletic fastback liftback,
      // sleek black chrome-delete trim, long sculpted hood, razor LED blades & smoked rear bar!
      b.loftBody(
        [
          { z: -end, yBot: 0.19, yMid: 0.43, yBelt: 0.58, yCrown: 0.62, wBot: w * 0.80, wMid: w * 0.89, wBelt: w * 0.81, lower: F_GLOSS_BLACK },
          { z: -end + 0.34, yBot: 0.18, yMid: 0.49, yBelt: 0.74, yCrown: 0.78, wBot: w * 0.92, wMid: w * 0.98, wBelt: w * 0.92, lower: F_PAINT },
          { z: -1.42, yBot: 0.18, yMid: 0.52, yBelt: 0.84, yCrown: 0.88, wBot: w * 0.95, wMid: w, wBelt: w * 0.95, lower: F_PAINT },
          { z: -1.08, yBot: 0.18, yMid: 0.53, yBelt: sill, yCrown: sill + 0.03, wBot: w * 0.96, wMid: w, wBelt: w * 0.96, lower: F_GLOSS_BLACK },
          { z: 1.32, yBot: 0.19, yMid: 0.57, yBelt: sill + 0.05, yCrown: sill + 0.08, wBot: w * 0.96, wMid: w * 1.02, wBelt: w * 0.96, lower: F_GLOSS_BLACK },
          { z: end - 0.46, yBot: 0.23, yMid: 0.60, yBelt: sill + 0.08, yCrown: sill + 0.10, wBot: w * 0.91, wMid: w * 0.98, wBelt: w * 0.91, lower: F_PAINT },
          { z: end - 0.14, yBot: 0.27, yMid: 0.59, yBelt: sill + 0.06, yCrown: sill + 0.08, wBot: w * 0.85, wMid: w * 0.91, wBelt: w * 0.86, lower: F_GLOSS_BLACK },
          { z: end, yBot: 0.30, yMid: 0.57, yBelt: sill + 0.02, yCrown: sill + 0.03, wBot: w * 0.78, wMid: w * 0.84, wBelt: w * 0.80, lower: F_GLOSS_BLACK },
        ],
        F_PAINT,
        F_GLOSS_BLACK,
        true,
      )
      b.loftGreenhouse(
        [
          { z: -1.06, yBase: sill, yTop: sill, wBase: w * 0.91, wTop: w * 0.91 },
          { z: -0.32, yBase: sill + 0.01, yTop: roof - 0.02, wBase: w * 0.92, wTop: w * 0.72, roofFace: F_GLASS },
          { z: 0.28, yBase: sill + 0.02, yTop: roof, wBase: w * 0.92, wTop: w * 0.71, roofFace: F_GLASS },
          { z: 0.94, yBase: sill + 0.04, yTop: roof - 0.06, wBase: w * 0.91, wTop: w * 0.69, roofFace: F_GLASS },
          { z: end - 0.30, yBase: sill + 0.08, yTop: sill + 0.08, wBase: w * 0.87, wTop: w * 0.87 },
        ],
        F_GLASS,
        F_GLOSS_BLACK,
      )
      b.panelZ(-end - 0.052, 0, 0.24, w * 1.12, 0.11, -1, F_DARK_TRIM)
      b.panelZ(-end - 0.052, 0, 0.56, 0.38, 0.035, -1, F_GLOSS_BLACK)
      b.panelZ(end + 0.048, 0, sill - 0.08, w * 1.54, 0.045, 1, F_GLOSS_BLACK)
      b.panelZ(end + 0.046, 0, 0.43, 0.36, 0.14, 1, F_PLATE)
      for (const s of [-1, 1] as const) {
        b.quad(
          [s * (w * 0.34), 0.55, -end - 0.036],
          [s * (w * 0.78), 0.63, -end + 0.18],
          [s * (w * 0.78), 0.68, -end + 0.22],
          [s * (w * 0.34), 0.59, -end - 0.028],
          [s * 0.34, 0.40, -0.85],
          F_DRL,
        )
        b.panelZ(-end - 0.048, s * (w * 0.52), 0.53, 0.32, 0.045, -1, F_BEAM)
        b.panelZ(end + 0.046, s * (w * 0.52), sill - 0.14, 0.46, 0.09, 1, F_TAIL)
        b.quad(
          [s * (w * 0.90), sill - 0.14, end - 0.24],
          [s * (w * 0.81), sill - 0.14, end + 0.044],
          [s * (w * 0.81), sill - 0.05, end + 0.044],
          [s * (w * 0.90), sill - 0.05, end - 0.24],
          [s * 0.84, 0.1, 0.52],
          F_TAIL,
        )
      }
      b.addWingMirrors(w * 0.93, sill, -1.04, F_GLOSS_BLACK)
      b.addDoorHandles(w, sill - 0.14, [-0.10, 0.88], F_GLOSS_BLACK)
      b.addWheels(spec, 0.025, 0.28, false)
      break
    }

    case 'vta_bus': {
      // Santa Clara VTA 40-ft Transit Bus: Arctic White upper body, signature VTA Electric Blue
      // lower skirt & sweeping accent band, glowing amber LED route headsign, panoramic side windows,
      // roof HVAC/battery fairing, amber roof clearance markers, vertical rear red LED tail strips!
      b.loftBody(
        [
          { z: -end, yBot: 0.34, yMid: 0.82, yBelt: sill, wBot: w * 0.96, wMid: w, wBelt: w * 0.99, lower: F_VTA_BLUE, mid: F_VTA_BLUE },
          { z: -end + 0.28, yBot: 0.32, yMid: 0.84, yBelt: sill, wBot: w * 0.98, wMid: w, wBelt: w, lower: F_VTA_BLUE, mid: F_VTA_BLUE },
          { z: end - 0.22, yBot: 0.32, yMid: 0.84, yBelt: sill, wBot: w * 0.98, wMid: w, wBelt: w, lower: F_VTA_BLUE, mid: F_VTA_BLUE },
          { z: end, yBot: 0.36, yMid: 0.86, yBelt: sill, wBot: w * 0.96, wMid: w, wBelt: w * 0.99, lower: F_VTA_BLUE, mid: F_VTA_BLUE },
        ],
        F_PAINT,
        F_VTA_BLUE,
        false,
      )
      // Full-length transit bus passenger greenhouse (massive dark tinted side windows + white roof!)
      b.loftGreenhouse(
        [
          { z: -end + 0.02, yBase: sill, yTop: sill, wBase: w * 0.98, wTop: w * 0.98 },
          { z: -end + 0.28, yBase: sill, yTop: roof - 0.12, wBase: w * 0.99, wTop: w * 0.96, roofFace: F_PAINT, sideFace: F_GLASS },
          { z: -1.8, yBase: sill, yTop: roof - 0.12, wBase: w * 0.99, wTop: w * 0.96, roofFace: F_PAINT, sideFace: F_GLASS },
          { z: 1.8, yBase: sill, yTop: roof - 0.12, wBase: w * 0.99, wTop: w * 0.96, roofFace: F_PAINT, sideFace: F_GLASS },
          { z: end - 0.18, yBase: sill, yTop: roof - 0.12, wBase: w * 0.99, wTop: w * 0.96, roofFace: F_PAINT, sideFace: F_GLASS },
          { z: end - 0.02, yBase: sill, yTop: sill, wBase: w * 0.98, wTop: w * 0.98, sideFace: F_PAINT },
        ],
        F_PAINT,
        F_PAINT,
        F_GLASS,
        false,
      )
      // Roof-mounted VTA HVAC / zero-emission battery fairing pod
      b.box(0, roof - 0.02, 0.35, w * 1.46, 0.24, 6.2, F_FIXED_WHITE, F_FIXED_WHITE)
      b.box(0, roof - 0.04, -3.55, w * 1.32, 0.18, 1.2, F_FIXED_SILVER)
      // Signature VTA teal-cyan + white side livery stripes & dark passenger window mullions
      for (const s of [-1, 1] as const) {
        b.panelX(s * (w + 0.008), -end + 0.3, end - 0.2, 1.06, 1.22, s, F_PAINT)
        b.panelX(s * (w + 0.011), -end + 0.3, end - 0.2, 0.96, 1.06, s, F_VTA_TEAL)
        b.panelX(s * (w + 0.011), -end + 0.3, end - 0.2, roof - 0.28, roof - 0.14, s, F_VTA_BLUE)
        // Side window vertical mullions along 40-ft coach
        for (const mz of [-3.6, -2.0, -0.4, 1.2, 2.8, 4.2]) {
          b.panelX(s * (w + 0.006), mz - 0.045, mz + 0.045, sill, roof - 0.26, s, F_DARK_TRIM)
        }
        // Tall forward transit bus mirrors
        b.box(s * (w + 0.14), 1.95, -end + 0.12, 0.12, 0.44, 0.12, F_DARK_TRIM)
        // Front headlights + rear vertical bus tail clusters
        b.panelZ(-end - 0.014, s * (w * 0.72), 0.72, 0.34, 0.16, -1, F_BEAM)
        b.panelZ(-end - 0.016, s * (w * 0.86), 0.72, 0.10, 0.16, -1, F_AMBER)
        b.panelZ(end + 0.014, s * (w * 0.80), 0.96, 0.18, 0.96, 1, F_TAIL)
      }
      // Iconic glowing AMBER LED VTA destination headsign above front windshield ("500 GREAT MALL" / "66 MILPITAS")!
      b.panelZ(-end - 0.01, 0, roof - 0.44, w * 1.56, 0.26, -1, F_DARK_TRIM)
      b.panelZ(-end - 0.016, 0, roof - 0.37, w * 1.38, 0.13, -1, F_AMBER)
      // Front black rubber transit bumper & rear engine louver grille + high 3rd brake light
      b.box(0, 0.44, -end - 0.06, w * 1.96, 0.18, 0.14, F_DARK_TRIM)
      b.box(0, 0.44, end + 0.05, w * 1.96, 0.18, 0.12, F_DARK_TRIM)
      b.panelZ(end + 0.012, 0, 1.28, w * 1.25, 0.74, 1, F_FIXED_WHITE)
      b.panelZ(end + 0.014, 0, roof - 0.22, 0.88, 0.08, 1, F_TAIL)
      for (const mx of [-0.95, 0, 0.95]) {
        b.panelZ(-end - 0.014, mx, roof - 0.14, 0.12, 0.06, -1, F_AMBER)
        b.panelZ(end + 0.014, mx, roof - 0.12, 0.12, 0.06, 1, F_TAIL)
      }
      b.addWheels(spec, 0.02, 0.32, false)
      break
    }

    case 'subaru_wagon': {
      // Subaru Outback / WRX Wagon: long athletic Bay Area estate silhouette, raised roof rails + crossbars,
      // protective matte-black cladding, sculpted hood scoop, C-clamp LED DRLs & long cargo quarter glass!
      b.loftBody(
        [
          { z: -end, yBot: 0.25, yMid: 0.54, yBelt: sill - 0.14, yCrown: sill - 0.10, wBot: w * 0.84, wMid: w * 0.92, wBelt: w * 0.86, lower: F_PLASTIC },
          { z: -end + 0.34, yBot: 0.23, yMid: 0.57, yBelt: sill - 0.02, yCrown: sill + 0.01, wBot: w * 0.94, wMid: w, wBelt: w * 0.95, lower: F_PLASTIC },
          { z: -1.04, yBot: 0.23, yMid: 0.58, yBelt: sill, yCrown: sill + 0.02, wBot: w * 0.95, wMid: w, wBelt: w * 0.95, lower: F_PLASTIC },
          { z: end - 0.26, yBot: 0.25, yMid: 0.60, yBelt: sill + 0.04, yCrown: sill + 0.06, wBot: w * 0.94, wMid: w, wBelt: w * 0.94, lower: F_PLASTIC },
          { z: end, yBot: 0.29, yMid: 0.62, yBelt: sill + 0.04, yCrown: sill + 0.05, wBot: w * 0.86, wMid: w * 0.92, wBelt: w * 0.88, lower: F_PLASTIC },
        ],
        F_PAINT,
        F_PLASTIC,
        true,
      )
      b.loftGreenhouse(
        [
          { z: -1.04, yBase: sill, yTop: sill, wBase: w * 0.90, wTop: w * 0.90 },
          { z: -0.36, yBase: sill, yTop: roof, wBase: w * 0.91, wTop: w * 0.76, roofFace: F_PAINT },
          { z: 0.68, yBase: sill + 0.02, yTop: roof - 0.01, wBase: w * 0.91, wTop: w * 0.75, roofFace: F_PAINT },
          { z: end - 0.44, yBase: sill + 0.03, yTop: roof - 0.04, wBase: w * 0.90, wTop: w * 0.73, roofFace: F_PAINT },
          { z: end - 0.06, yBase: sill + 0.04, yTop: sill + 0.04, wBase: w * 0.86, wTop: w * 0.86 },
        ],
        F_PAINT,
        F_PAINT,
      )
      // Iconic Subaru raised roof rails + twin adventure crossbars + subtle hood scoop!
      for (const s of [-1, 1] as const) {
        b.box(s * (w * 0.73), roof + 0.048, 0.62, 0.055, 0.065, 2.26, F_DARK_TRIM)
      }
      b.box(0, roof + 0.075, -0.05, w * 1.48, 0.032, 0.08, F_DARK_TRIM)
      b.box(0, roof + 0.070, 1.18, w * 1.46, 0.032, 0.08, F_DARK_TRIM)
      b.box(0, sill - 0.02, -1.46, 0.46, 0.04, 0.30, F_DARK_TRIM)
      // Hexagonal Subaru front grille + C-shaped LED DRLs + wide wagon tail lamps
      b.panelZ(-end - 0.048, 0, 0.44, 0.90, 0.28, -1, F_DARK_TRIM)
      b.panelZ(-end - 0.052, 0, 0.58, 0.82, 0.035, -1, F_CHROME)
      for (const s of [-1, 1] as const) {
        b.panelZ(-end - 0.052, s * (w * 0.60), sill - 0.26, 0.34, 0.095, -1, F_BEAM)
        b.panelZ(-end - 0.056, s * (w * 0.60), sill - 0.28, 0.32, 0.032, -1, F_DRL)
        b.panelZ(end + 0.048, s * (w * 0.58), sill - 0.16, 0.44, 0.14, 1, F_TAIL)
      }
      b.panelZ(end + 0.044, 0, 0.50, 0.36, 0.14, 1, F_PLATE)
      b.addWingMirrors(w * 0.92, sill, -1.02, F_PAINT)
      b.addDoorHandles(w, sill - 0.15, [-0.18, 0.80], F_PAINT)
      b.addWheels(spec, 0.02, 0.26, true)
      break
    }

    case 'classic_jdm_euro': {
      // Classic 80s/90s JDM / Euro Enthusiast Coupe (Skyline R32/R34, E30/E46 M3, NSX, 280Z, RX-7):
      // crisp muscular box-flared fenders, low 3-box greenhouse, quad round headlights, decklid wing,
      // AND 4 iconic glowing round red Skyline-style tail rings!
      b.loftBody(
        [
          { z: -end, yBot: 0.17, yMid: 0.42, yBelt: 0.68, wBot: w * 0.88, wMid: w * 0.94, wBelt: w * 0.90, lower: F_DARK_TRIM },
          { z: -end + 0.30, yBot: 0.16, yMid: 0.46, yBelt: 0.78, wBot: w * 0.96, wMid: w * 1.02, wBelt: w * 0.97, lower: F_PAINT },
          { z: -0.92, yBot: 0.16, yMid: 0.47, yBelt: sill, wBot: w * 0.95, wMid: w * 0.99, wBelt: w * 0.95, lower: F_DARK_TRIM },
          { z: 0.92, yBot: 0.17, yMid: 0.50, yBelt: sill + 0.03, wBot: w * 0.96, wMid: w * 1.03, wBelt: w * 0.97, lower: F_DARK_TRIM },
          { z: end - 0.26, yBot: 0.20, yMid: 0.54, yBelt: sill + 0.05, wBot: w * 0.94, wMid: w * 1.01, wBelt: w * 0.95, lower: F_DARK_TRIM },
          { z: end, yBot: 0.24, yMid: 0.54, yBelt: sill + 0.04, wBot: w * 0.88, wMid: w * 0.94, wBelt: w * 0.90, lower: F_DARK_TRIM },
        ],
        F_PAINT,
        F_DARK_TRIM,
        false,
      )
      // Crisp classic 3-box coupe cabin with slim vintage pillars
      b.loftGreenhouse(
        [
          { z: -0.92, yBase: sill, yTop: sill, wBase: w * 0.90, wTop: w * 0.90 },
          { z: -0.34, yBase: sill, yTop: roof, wBase: w * 0.90, wTop: w * 0.74, roofFace: F_PAINT },
          { z: 0.62, yBase: sill + 0.02, yTop: roof - 0.01, wBase: w * 0.90, wTop: w * 0.73, roofFace: F_PAINT },
          { z: 1.38, yBase: sill + 0.04, yTop: sill + 0.04, wBase: w * 0.88, wTop: w * 0.88 },
        ],
        F_PAINT,
        F_PAINT,
      )
      // Front aggressive chin lip + dark retro horizontal headlight/grille fascia + quad round headlamps!
      b.box(0, 0.16, -end - 0.035, w * 1.84, 0.045, 0.14, F_DARK_TRIM)
      b.panelZ(-end - 0.008, 0, 0.46, w * 1.72, 0.19, -1, F_DARK_TRIM)
      b.panelZ(-end - 0.008, 0, 0.22, w * 1.24, 0.16, -1, F_DARK_TRIM)
      // Dark rear garnish panel housing ICONIC QUAD ROUND RED SKYLINE/CLASSIC TAIL LIGHTS!
      b.panelZ(end + 0.008, 0, sill - 0.18, w * 1.74, 0.20, 1, F_DARK_TRIM)
      for (const s of [-1, 1] as const) {
        // Quad round retro front headlights (outer + inner pair)
        b.ovalLens(s * (w * 0.70), 0.555, -end - 0.016, 0.088, 0.072, 0, [0, 0, -1], F_BEAM, 10)
        b.ovalLens(s * (w * 0.46), 0.555, -end - 0.016, 0.078, 0.065, 0, [0, 0, -1], F_DRL, 10)
        // Iconic quad round glowing red Skyline GT-R / classic taillights!
        b.ovalLens(s * (w * 0.68), sill - 0.08, end + 0.016, 0.086, 0.080, 0, [0, 0, 1], F_TAIL, 12)
        b.ovalLens(s * (w * 0.44), sill - 0.08, end + 0.016, 0.072, 0.068, 0, [0, 0, 1], F_TAIL, 12)
        // Dual chrome exhaust tips
        b.box(s * 0.52, 0.25, end + 0.025, 0.095, 0.075, 0.09, F_CHROME)
      }
      b.panelZ(end + 0.010, 0, 0.42, 0.36, 0.14, 1, F_PLATE)
      // Classic box-style R34 / E30 M3 rear wing
      b.addRearWing(end - 0.16, sill + 0.04, 0.20, w * 0.87, 0.22, F_PAINT, F_PAINT)
      b.addWingMirrors(w * 0.91, sill, -0.90, F_PAINT)
      b.addWheels(spec, 0.025, 0.26, false)
      break
    }

    case 'cybertruck': {
      // Tesla Cybertruck: intentionally flat planar stainless origami wedge + full-width front/rear LED lightbars!
      b.loftBody(
        [
          { z: -end, yBot: 0.36, yMid: 0.58, yBelt: 1.06, wBot: w * 0.88, wMid: w * 0.93, wBelt: w * 0.91, lower: F_PLASTIC, top: F_STAINLESS },
          { z: -1.55, yBot: 0.33, yMid: 0.58, yBelt: 1.18, wBot: w * 0.96, wMid: w, wBelt: w * 0.98, lower: F_PLASTIC, top: F_STAINLESS },
          { z: -0.22, yBot: 0.33, yMid: 0.58, yBelt: 1.24, wBot: w * 0.97, wMid: w, wBelt: w * 0.98, lower: F_PLASTIC, top: F_STAINLESS },
          { z: end, yBot: 0.38, yMid: 0.62, yBelt: 1.26, wBot: w * 0.94, wMid: w * 0.98, wBelt: w * 0.96, lower: F_PLASTIC, top: F_DARK_TRIM },
        ],
        F_STAINLESS,
        F_PLASTIC,
        false,
      )
      const zNose = -1.58,
        zPeak = -0.22,
        zRear = end - 0.04
      b.quad(
        [-w * 0.92, 1.18, zNose],
        [w * 0.92, 1.18, zNose],
        [w * 0.72, roof, zPeak],
        [-w * 0.72, roof, zPeak],
        [0, 0.5, -0.86],
        F_GLASS,
      )
      b.quad(
        [-w * 0.72, roof, zPeak],
        [w * 0.72, roof, zPeak],
        [w * 0.92, 1.26, zRear],
        [-w * 0.92, 1.26, zRear],
        [0, 0.88, 0.45],
        F_GLOSS_BLACK,
      )
      for (const s of [-1, 1] as const) {
        b.tri(
          [s * (w * 0.95), 1.18, zNose],
          [s * (w * 0.96), 1.24, 0.72],
          [s * (w * 0.72), roof, zPeak],
          [s, 0.25, 0],
          F_GLASS,
        )
        b.tri(
          [s * (w * 0.96), 1.24, 0.72],
          [s * (w * 0.95), 1.26, zRear],
          [s * (w * 0.72), roof, zPeak],
          [s, 0.22, 0],
          F_STAINLESS,
        )
        b.quad(
          [s * (w * 0.94), 1.18, zNose - 0.01],
          [s * (w * 0.84), 1.18, zNose - 0.01],
          [s * (w * 0.64), roof, zPeak - 0.01],
          [s * (w * 0.74), roof, zPeak - 0.01],
          [s * 0.3, 0.5, -0.8],
          F_STAINLESS,
        )
      }
      b.panelZ(-end - 0.012, 0, 1.0, w * 1.76, 0.055, -1, F_DRL)
      b.panelZ(-end - 0.01, 0, 0.48, w * 1.66, 0.14, -1, F_DARK_TRIM)
      for (const s of [-1, 1] as const) b.panelZ(-end - 0.014, s * (w * 0.68), 0.54, 0.22, 0.05, -1, F_BEAM)
      b.panelZ(end + 0.012, 0, 1.17, w * 1.84, 0.06, 1, F_TAIL)
      b.panelZ(end + 0.01, 0, 0.52, 0.38, 0.15, 1, F_PLATE)
      b.addWheels(spec, 0.025, 0.28, true)
      break
    }

    case 'rivian_suv':
    case 'rivian_pickup': {
      // Rivian R1S (SUV) & R1T (Pickup): flat proud hood, vertical rounded-box front fascia,
      // FULL-WIDTH WHITE LED LIGHTBAR + TWO TALL VERTICAL STADIUM HEADLIGHTS, full-width rear red lightbar!
      const isTruck = silhouette === 'rivian_pickup'
      b.loftBody(
        [
          { z: -end, yBot: 0.32, yMid: 0.60, yBelt: sill - 0.04, wBot: w * 0.90, wMid: w * 0.97, wBelt: w * 0.94, lower: F_PLASTIC },
          { z: -end + 0.26, yBot: 0.30, yMid: 0.60, yBelt: sill, wBot: w * 0.96, wMid: w, wBelt: w * 0.97, lower: F_PLASTIC },
          { z: -1.16, yBot: 0.30, yMid: 0.60, yBelt: sill, wBot: w * 0.97, wMid: w, wBelt: w * 0.97, lower: F_PLASTIC },
          { z: isTruck ? 0.92 : end - 0.24, yBot: 0.30, yMid: 0.62, yBelt: sill + 0.02, wBot: w * 0.97, wMid: w, wBelt: w * 0.97, lower: F_PLASTIC },
          {
            z: end,
            yBot: 0.34,
            yMid: 0.64,
            yBelt: sill + 0.02,
            wBot: w * 0.91,
            wMid: w * 0.96,
            wBelt: w * 0.93,
            lower: F_PLASTIC,
            top: isTruck ? F_DARK_TRIM : F_PAINT,
          },
        ],
        F_PAINT,
        F_PLASTIC,
        false,
      )
      if (isTruck) {
        b.loftGreenhouse(
          [
            { z: -1.14, yBase: sill, yTop: sill, wBase: w * 0.92, wTop: w * 0.92 },
            { z: -0.58, yBase: sill, yTop: roof, wBase: w * 0.93, wTop: w * 0.81, roofFace: F_GLASS },
            { z: 0.78, yBase: sill + 0.01, yTop: roof, wBase: w * 0.93, wTop: w * 0.81, roofFace: F_GLASS },
            { z: 0.96, yBase: sill + 0.02, yTop: sill + 0.02, wBase: w * 0.92, wTop: w * 0.92 },
          ],
          F_GLASS,
          F_GLOSS_BLACK,
        )
        b.box(0, sill + 0.015, (0.98 + end - 0.12) * 0.5, w * 1.66, 0.03, end - 1.12, F_DARK_TRIM)
        for (const s of [-1, 1] as const) {
          b.box(s * (w * 0.90), sill + 0.04, (0.96 + end - 0.05) * 0.5, 0.1, 0.06, end - 1.0, F_PAINT)
        }
      } else {
        b.loftGreenhouse(
          [
            { z: -1.14, yBase: sill, yTop: sill, wBase: w * 0.92, wTop: w * 0.92 },
            { z: -0.56, yBase: sill, yTop: roof, wBase: w * 0.93, wTop: w * 0.82, roofFace: F_GLASS },
            { z: 0.42, yBase: sill + 0.01, yTop: roof, wBase: w * 0.93, wTop: w * 0.82, roofFace: F_GLASS },
            { z: end - 0.42, yBase: sill + 0.02, yTop: roof - 0.01, wBase: w * 0.92, wTop: w * 0.80, roofFace: F_GLASS },
            { z: end - 0.08, yBase: sill + 0.02, yTop: sill + 0.02, wBase: w * 0.90, wTop: w * 0.90 },
          ],
          F_GLASS,
          F_GLOSS_BLACK,
        )
        for (const s of [-1, 1] as const) {
          b.box(s * (w * 0.82), roof + 0.01, 0.72, 0.04, 0.035, 2.55, F_CHROME)
        }
      }
      // SIGNATURE RIVIAN FRONT FASCIA: dark horizontal band + FULL-WIDTH LED LIGHTBAR + TWO OVAL STADIUM HEADLIGHTS!
      b.panelZ(-end - 0.008, 0, sill - 0.34, w * 1.80, 0.22, -1, F_GLOSS_BLACK)
      b.panelZ(-end - 0.014, 0, sill - 0.25, w * 1.76, 0.075, -1, F_DRL)
      for (const s of [-1, 1] as const) {
        const sx = s * (w * 0.62)
        b.ovalLens(sx, sill - 0.23, -end - 0.016, 0.115, 0.175, 0, [0, 0, -1], F_GLOSS_BLACK, 12)
        b.ovalLens(sx, sill - 0.23, -end - 0.020, 0.082, 0.150, 0, [0, 0, -1], F_DRL, 12)
        b.ovalLens(sx, sill - 0.23, -end - 0.024, 0.048, 0.082, 0, [0, 0, -1], F_BEAM, 10)
        b.panelZ(-end - 0.012, s * (w * 0.42), 0.42, 0.09, 0.06, -1, F_CHROME)
      }
      b.panelZ(-end - 0.01, 0, 0.35, w * 0.85, 0.12, -1, F_STEEL)
      b.panelZ(end + 0.010, 0, sill - 0.24, w * 1.78, 0.14, 1, F_GLOSS_BLACK)
      b.panelZ(end + 0.016, 0, sill - 0.21, w * 1.76, 0.085, 1, F_TAIL)
      b.panelZ(end + 0.012, 0, 0.56, 0.36, 0.15, 1, F_PLATE)
      b.addWingMirrors(w * 0.94, sill, -1.14, F_GLOSS_BLACK)
      b.addDoorHandles(w, sill - 0.15, [-0.28, 0.52], F_CHROME)
      b.addWheels(spec, 0.025, 0.28, true)
      break
    }

    case 'rivian_edv': {
      // Amazon Prime Rivian Electric Delivery Van: smiling dark front fascia + round Rivian headlights + vertical rear LEDs
      b.loftBody(
        [
          { z: -end, yBot: 0.32, yMid: 0.64, yBelt: 1.18, wBot: w * 0.88, wMid: w * 0.96, wBelt: w * 0.94, lower: F_PLASTIC },
          { z: -end + 0.42, yBot: 0.30, yMid: 0.64, yBelt: sill, wBot: w * 0.96, wMid: w, wBelt: w * 0.98, lower: F_PLASTIC },
          { z: end - 0.18, yBot: 0.30, yMid: 0.64, yBelt: sill, wBot: w * 0.96, wMid: w, wBelt: w * 0.98, lower: F_PLASTIC },
          { z: end, yBot: 0.32, yMid: 0.66, yBelt: sill, wBot: w * 0.92, wMid: w * 0.97, wBelt: w * 0.96, lower: F_PLASTIC },
        ],
        F_PAINT,
        F_PLASTIC,
        false,
      )
      b.loftGreenhouse(
        [
          { z: -end + 0.40, yBase: sill, yTop: sill, wBase: w * 0.96, wTop: w * 0.96 },
          { z: -end + 1.12, yBase: sill, yTop: roof, wBase: w * 0.97, wTop: w * 0.90, roofFace: F_PAINT, sideFace: F_GLASS },
          { z: -end + 2.05, yBase: sill, yTop: roof, wBase: w * 0.97, wTop: w * 0.90, roofFace: F_PAINT, sideFace: F_GLASS },
          { z: end - 0.14, yBase: sill, yTop: roof, wBase: w * 0.97, wTop: w * 0.91, roofFace: F_PAINT, sideFace: F_PAINT },
          { z: end - 0.02, yBase: sill, yTop: sill, wBase: w * 0.95, wTop: w * 0.95, sideFace: F_PAINT },
        ],
        F_PAINT,
        F_PAINT,
        F_GLASS,
        false,
      )
      for (const s of [-1, 1] as const) {
        b.panelX(s * (w * 0.985), -0.45, end - 0.45, 1.48, 1.62, s, F_LIDAR)
        b.panelX(s * (w * 0.985), -end + 0.5, end - 0.2, 0.34, 0.62, s, F_PLASTIC)
      }
      b.panelZ(-end - 0.01, 0, 0.68, w * 1.68, 0.34, -1, F_GLOSS_BLACK)
      for (const s of [-1, 1] as const) {
        b.ovalLens(s * (w * 0.64), 0.84, -end - 0.018, 0.12, 0.12, 0, [0, 0, -1], F_DRL, 12)
        b.ovalLens(s * (w * 0.64), 0.84, -end - 0.022, 0.07, 0.07, 0, [0, 0, -1], F_BEAM, 10)
        b.panelZ(end + 0.012, s * (w * 0.80), 1.05, 0.13, 1.12, 1, F_TAIL)
      }
      b.box(0, 0.40, end + 0.08, w * 1.88, 0.12, 0.18, F_PLASTIC)
      b.panelZ(end + 0.012, 0, roof - 0.14, 0.62, 0.07, 1, F_TAIL)
      b.addWingMirrors(w * 0.96, sill + 0.12, -end + 0.75, F_PLASTIC)
      b.addWheels(spec, 0.02, 0.26, true)
      break
    }

    case 'waymo_suv': {
      // Waymo Jaguar I-PACE: smooth athletic white crossover, black roof, ELEVATED SPINNING LIDAR DOME & SENSOR PODS!
      b.loftBody(
        [
          { z: -end, yBot: 0.22, yMid: 0.52, yBelt: 0.76, yCrown: 0.80, wBot: w * 0.83, wMid: w * 0.91, wBelt: w * 0.85, lower: F_GLOSS_BLACK },
          { z: -end + 0.34, yBot: 0.21, yMid: 0.57, yBelt: 0.90, yCrown: 0.93, wBot: w * 0.94, wMid: w, wBelt: w * 0.95, lower: F_GLOSS_BLACK },
          { z: -1.14, yBot: 0.21, yMid: 0.59, yBelt: sill, yCrown: sill + 0.03, wBot: w * 0.96, wMid: w, wBelt: w * 0.95, lower: F_GLOSS_BLACK },
          { z: 1.54, yBot: 0.23, yMid: 0.63, yBelt: sill + 0.06, yCrown: sill + 0.08, wBot: w * 0.96, wMid: w, wBelt: w * 0.94, lower: F_GLOSS_BLACK },
          { z: end, yBot: 0.29, yMid: 0.64, yBelt: sill + 0.06, yCrown: sill + 0.07, wBot: w * 0.84, wMid: w * 0.90, wBelt: w * 0.86, lower: F_GLOSS_BLACK },
        ],
        F_PAINT,
        F_GLOSS_BLACK,
        true,
      )
      b.loftGreenhouse(
        [
          { z: -1.12, yBase: sill, yTop: sill, wBase: w * 0.91, wTop: w * 0.91 },
          { z: -0.34, yBase: sill, yTop: roof, wBase: w * 0.92, wTop: w * 0.75, roofFace: F_GLOSS_BLACK },
          { z: 0.86, yBase: sill + 0.04, yTop: roof - 0.01, wBase: w * 0.91, wTop: w * 0.74, roofFace: F_GLOSS_BLACK },
          { z: end - 0.14, yBase: sill + 0.06, yTop: sill + 0.06, wBase: w * 0.85, wTop: w * 0.85 },
        ],
        F_GLOSS_BLACK,
        F_GLOSS_BLACK,
      )
      b.box(0, roof + 0.06, 0.12, w * 1.18, 0.09, 0.68, F_FIXED_WHITE, F_GLOSS_BLACK)
      b.box(0, roof + 0.11, 0.12, w * 0.56, 0.07, 0.58, F_GLOSS_BLACK)
      b.cylY(0, roof + 0.14, roof + 0.28, 0.12, 0.21, 0.21, 14, F_LIDAR, F_GLOSS_BLACK)
      b.cylY(0, roof + 0.28, roof + 0.37, 0.12, 0.18, 0.18, 14, F_FIXED_WHITE, F_GLOSS_BLACK)
      b.box(0, roof + 0.06, -0.34, 0.42, 0.09, 0.14, F_GLOSS_BLACK)
      b.box(0, roof + 0.06, 0.88, 0.36, 0.08, 0.16, F_GLOSS_BLACK)
      for (const s of [-1, 1] as const) {
        b.box(s * (w + 0.055), sill - 0.04, -1.16, 0.12, 0.11, 0.22, F_GLOSS_BLACK, F_LIDAR)
        b.panelZ(-end - 0.055, s * (w * 0.56), 0.66, 0.32, 0.06, -1, F_DRL)
        b.panelZ(-end - 0.060, s * (w * 0.54), 0.62, 0.22, 0.05, -1, F_BEAM)
        b.panelZ(end + 0.055, s * (w * 0.54), sill - 0.12, 0.36, 0.09, 1, F_TAIL)
      }
      b.panelZ(-end - 0.052, 0, 0.42, 0.72, 0.26, -1, F_GLOSS_BLACK)
      b.box(0, 0.52, -end - 0.075, 0.16, 0.12, 0.08, F_LIDAR)
      b.box(0, 0.54, end + 0.07, 0.14, 0.10, 0.07, F_LIDAR)
      b.addWingMirrors(w * 0.93, sill, -1.12, F_FIXED_WHITE)
      b.addWheels(spec, 0.02, 0.26, false)
      break
    }

    case 'lucid_sedan': {
      // Lucid Air: ultra-low wide curved luxury EV fastback, silver roof arch canopy, full-width front & rear lightbars
      b.loftBody(
        [
          { z: -end, yBot: 0.19, yMid: 0.43, yBelt: 0.62, yCrown: 0.66, wBot: w * 0.82, wMid: w * 0.90, wBelt: w * 0.84, lower: F_PAINT },
          { z: -end + 0.36, yBot: 0.18, yMid: 0.48, yBelt: 0.78, yCrown: 0.82, wBot: w * 0.94, wMid: w, wBelt: w * 0.95, lower: F_PAINT },
          { z: -1.08, yBot: 0.18, yMid: 0.52, yBelt: sill, yCrown: sill + 0.03, wBot: w * 0.96, wMid: w, wBelt: w * 0.96, lower: F_GLOSS_BLACK },
          { z: 1.52, yBot: 0.20, yMid: 0.56, yBelt: sill + 0.04, yCrown: sill + 0.06, wBot: w * 0.96, wMid: w, wBelt: w * 0.95, lower: F_GLOSS_BLACK },
          { z: end - 0.24, yBot: 0.24, yMid: 0.58, yBelt: sill + 0.05, yCrown: sill + 0.06, wBot: w * 0.90, wMid: w * 0.95, wBelt: w * 0.90, lower: F_GLOSS_BLACK },
          { z: end, yBot: 0.27, yMid: 0.56, yBelt: sill + 0.03, yCrown: sill + 0.04, wBot: w * 0.82, wMid: w * 0.88, wBelt: w * 0.84, lower: F_GLOSS_BLACK },
        ],
        F_PAINT,
        F_GLOSS_BLACK,
        true,
      )
      b.loftGreenhouse(
        [
          { z: -1.06, yBase: sill, yTop: sill, wBase: w * 0.91, wTop: w * 0.91 },
          { z: -0.28, yBase: sill, yTop: roof - 0.02, wBase: w * 0.92, wTop: w * 0.73, roofFace: F_GLASS },
          { z: 0.34, yBase: sill + 0.01, yTop: roof, wBase: w * 0.92, wTop: w * 0.72, roofFace: F_GLASS },
          { z: 0.92, yBase: sill + 0.02, yTop: roof - 0.04, wBase: w * 0.91, wTop: w * 0.71, roofFace: F_GLASS },
          { z: 1.92, yBase: sill + 0.04, yTop: sill + 0.04, wBase: w * 0.87, wTop: w * 0.87 },
        ],
        F_GLASS,
        F_FIXED_SILVER,
      )
      b.panelZ(-end - 0.058, 0, 0.56, w * 1.62, 0.045, -1, F_DRL)
      b.panelZ(-end - 0.055, 0, 0.605, w * 1.56, 0.032, -1, F_CHROME)
      b.panelZ(-end - 0.052, 0, 0.24, w * 1.08, 0.10, -1, F_DARK_TRIM)
      b.panelZ(end + 0.055, 0, sill - 0.12, w * 1.64, 0.052, 1, F_TAIL)
      b.panelZ(end + 0.052, 0, 0.42, 0.36, 0.14, 1, F_PLATE)
      b.addWingMirrors(w * 0.94, sill, -1.06, F_PAINT)
      b.addDoorHandles(w, sill - 0.14, [-0.12, 0.88], F_CHROME)
      b.addWheels(spec, 0.02, 0.26, false)
      break
    }

    case 'prius_hatch': {
      // Toyota Prius: unmistakable sharp Kammback wedge hatchback with dark split lower rear glass!
      b.loftBody(
        [
          { z: -end, yBot: 0.21, yMid: 0.44, yBelt: 0.62, yCrown: 0.65, wBot: w * 0.79, wMid: w * 0.88, wBelt: w * 0.80, lower: F_PAINT },
          { z: -end + 0.40, yBot: 0.20, yMid: 0.50, yBelt: 0.79, yCrown: 0.83, wBot: w * 0.93, wMid: w, wBelt: w * 0.93, lower: F_PAINT },
          { z: -1.12, yBot: 0.20, yMid: 0.53, yBelt: sill, yCrown: sill + 0.03, wBot: w * 0.95, wMid: w, wBelt: w * 0.94, lower: F_PLASTIC },
          { z: 1.56, yBot: 0.22, yMid: 0.58, yBelt: sill + 0.09, yCrown: sill + 0.11, wBot: w * 0.94, wMid: w, wBelt: w * 0.93, lower: F_PLASTIC },
          { z: end, yBot: 0.28, yMid: 0.62, yBelt: sill + 0.12, yCrown: sill + 0.13, wBot: w * 0.83, wMid: w * 0.89, wBelt: w * 0.85, lower: F_PLASTIC },
        ],
        F_PAINT,
        F_PLASTIC,
        true,
      )
      b.loftGreenhouse(
        [
          { z: -1.16, yBase: sill - 0.02, yTop: sill - 0.02, wBase: w * 0.90, wTop: w * 0.90 },
          { z: -0.18, yBase: sill + 0.01, yTop: roof, wBase: w * 0.91, wTop: w * 0.72, roofFace: F_PAINT },
          { z: 0.62, yBase: sill + 0.05, yTop: roof - 0.03, wBase: w * 0.90, wTop: w * 0.71, roofFace: F_PAINT },
          { z: end - 0.04, yBase: sill + 0.12, yTop: sill + 0.12, wBase: w * 0.84, wTop: w * 0.84 },
        ],
        F_PAINT,
        F_GLOSS_BLACK,
      )
      b.panelZ(end + 0.052, 0, sill - 0.12, w * 1.44, 0.20, 1, F_GLASS)
      b.panelZ(end + 0.058, 0, sill + 0.05, w * 1.56, 0.052, 1, F_TAIL)
      b.panelZ(-end - 0.052, 0, 0.26, w * 0.92, 0.15, -1, F_DARK_TRIM)
      for (const s of [-1, 1] as const) {
        b.panelZ(-end - 0.056, s * (w * 0.54), 0.52, 0.32, 0.055, -1, F_DRL)
        b.panelZ(-end - 0.060, s * (w * 0.52), 0.48, 0.22, 0.045, -1, F_BEAM)
      }
      b.addWingMirrors(w * 0.91, sill, -1.12, F_PAINT)
      b.addDoorHandles(w, sill - 0.14, [-0.14, 0.78], F_PAINT)
      b.addWheels(spec, 0.02, 0.24, false)
      break
    }

    case 'porsche_911': {
      // Porsche 911 (992 GT3): rounded sculpted front nose & raised curved front fender barrels
      // with ROUNDED OVAL FROG-EYE GLASS HEADLIGHT PODS, iconic sweeping 5-station teardrop fastback
      // flowing directly into wide muscular rear hips, 992 full-width red LED lightbar + GT3 wing!
      b.loftBody(
        [
          { z: -end, yBot: 0.16, yMid: 0.36, yBelt: 0.50, yCrown: 0.48, wBot: w * 0.76, wMid: w * 0.86, wBelt: w * 0.78, lower: F_DARK_TRIM },
          { z: -end + 0.32, yBot: 0.15, yMid: 0.42, yBelt: 0.67, yCrown: 0.63, wBot: w * 0.90, wMid: w * 0.97, wBelt: w * 0.91, lower: F_PAINT },
          { z: -1.36, yBot: 0.15, yMid: 0.45, yBelt: 0.78, yCrown: 0.74, wBot: w * 0.93, wMid: w * 0.99, wBelt: w * 0.93, lower: F_PAINT },
          { z: -0.92, yBot: 0.15, yMid: 0.46, yBelt: sill, yCrown: sill + 0.01, wBot: w * 0.93, wMid: w * 0.97, wBelt: w * 0.92, lower: F_PAINT },
          { z: 0.45, yBot: 0.15, yMid: 0.48, yBelt: sill + 0.03, yCrown: sill + 0.05, wBot: w * 0.95, wMid: w * 1.02, wBelt: w * 0.96, lower: F_PAINT },
          { z: 1.24, yBot: 0.17, yMid: 0.52, yBelt: sill + 0.08, yCrown: sill + 0.09, wBot: w * 0.97, wMid: w * 1.05, wBelt: w * 0.99, lower: F_PAINT }, // Wide muscular 911 rear haunches!
          { z: end - 0.28, yBot: 0.21, yMid: 0.54, yBelt: sill + 0.06, yCrown: sill + 0.07, wBot: w * 0.92, wMid: w * 0.99, wBelt: w * 0.94, lower: F_DARK_TRIM },
          { z: end, yBot: 0.26, yMid: 0.52, yBelt: sill + 0.01, yCrown: sill + 0.02, wBot: w * 0.82, wMid: w * 0.89, wBelt: w * 0.84, lower: F_DARK_TRIM },
        ],
        F_PAINT,
        F_DARK_TRIM,
        true,
      )
      // Iconic 5-station curved 911 teardrop roofline sweeping seamlessly into rear engine deck!
      b.loftGreenhouse(
        [
          { z: -0.94, yBase: sill, yTop: sill, wBase: w * 0.87, wTop: w * 0.87 },
          { z: -0.34, yBase: sill + 0.01, yTop: roof - 0.02, wBase: w * 0.88, wTop: w * 0.67, roofFace: F_PAINT },
          { z: 0.14, yBase: sill + 0.02, yTop: roof, wBase: w * 0.89, wTop: w * 0.66, roofFace: F_PAINT },
          { z: 0.72, yBase: sill + 0.04, yTop: roof - 0.08, wBase: w * 0.90, wTop: w * 0.65, roofFace: F_PAINT },
          { z: end - 0.24, yBase: sill + 0.06, yTop: sill + 0.06, wBase: w * 0.86, wTop: w * 0.86 },
        ],
        F_PAINT,
        F_PAINT,
      )
      // Sculpted rounded Porsche front fender crowns + ROUNDED OVAL FROG-EYE GLASS HEADLIGHT PODS!
      for (const s of [-1, 1] as const) {
        const fx = s * (w * 0.68)
        // Smooth rounded fender hump flanking the lower central frunk hood
        const fz0 = -end + 0.12,
          fz1 = -1.28,
          fz2 = -0.92
        const nTop: Vec3 = [s * 0.25, 0.94, -0.22]
        const nOut: Vec3 = [s * 0.85, 0.45, -0.22]
        const nIn: Vec3 = [-s * 0.6, 0.76, -0.2]
        b.smoothQuad(
          [fx - 0.12, 0.62, fz0],
          [fx + 0.12, 0.62, fz0],
          [fx + 0.14, 0.80, fz1],
          [fx - 0.14, 0.80, fz1],
          nIn,
          nOut,
          nOut,
          nIn,
          F_PAINT,
        )
        b.smoothQuad(
          [fx - 0.14, 0.80, fz1],
          [fx + 0.14, 0.80, fz1],
          [fx + 0.12, 0.83, fz2],
          [fx - 0.12, 0.83, fz2],
          nTop,
          nTop,
          nTop,
          nTop,
          F_PAINT,
        )
        // Iconic OVAL 911 frog-eye headlamp bezel (dark chrome ring + 4-point DRL halo + projector core!)
        b.ovalLens(fx, 0.655, -end + 0.20, 0.125, 0.088, 0.135, [s * 0.14, 0.72, -0.68], F_GLOSS_BLACK, 12)
        b.ovalLens(fx, 0.662, -end + 0.195, 0.102, 0.072, 0.110, [s * 0.14, 0.72, -0.68], F_DRL, 12)
        b.ovalLens(fx, 0.667, -end + 0.190, 0.056, 0.042, 0.062, [s * 0.14, 0.72, -0.68], F_BEAM, 10)
        // Lower front bumper slim LED DRL strip & twin cooling intakes
        b.panelZ(-end - 0.052, s * (w * 0.52), 0.39, 0.28, 0.032, -1, F_DRL)
        b.panelZ(-end - 0.048, s * (w * 0.48), 0.20, 0.42, 0.15, -1, F_DARK_TRIM)
        // Twin central GT3 exhaust tips
        b.box(s * 0.15, 0.27, end + 0.05, 0.095, 0.075, 0.08, F_CHROME)
      }
      b.panelZ(-end - 0.048, 0, 0.20, 0.50, 0.14, -1, F_DARK_TRIM)
      // Signature 992 recessed black rear vent band + FULL-WIDTH RED LED LIGHTBAR + GT3 swan-neck rear wing!
      b.panelZ(end + 0.048, 0, sill - 0.15, w * 1.66, 0.12, 1, F_GLOSS_BLACK)
      b.panelZ(end + 0.056, 0, sill - 0.115, w * 1.64, 0.052, 1, F_TAIL)
      b.panelZ(end + 0.050, 0, 0.38, 0.36, 0.13, 1, F_PLATE)
      b.addRearWing(end - 0.14, sill + 0.05, 0.24, w * 0.88, 0.24, F_PAINT, F_GLOSS_BLACK)
      b.addWingMirrors(w * 0.89, sill, -0.92, F_PAINT)
      b.addWheels(spec, 0.035, 0.28, false)
      break
    }

    case 'touge_coupe': {
      // Bay Area Touge Sports Coupe (M3 / RX-7 / NSX / WRX STi / Civic Type R)
      b.loftBody(
        [
          { z: -end, yBot: 0.16, yMid: 0.40, yBelt: 0.62, yCrown: 0.65, wBot: w * 0.84, wMid: w * 0.91, wBelt: w * 0.85, lower: F_DARK_TRIM },
          { z: -end + 0.34, yBot: 0.16, yMid: 0.45, yBelt: 0.77, yCrown: 0.80, wBot: w * 0.95, wMid: w, wBelt: w * 0.95, lower: F_PAINT },
          { z: -0.92, yBot: 0.16, yMid: 0.48, yBelt: sill, yCrown: sill + 0.03, wBot: w * 0.95, wMid: w, wBelt: w * 0.95, lower: F_DARK_TRIM },
          { z: 1.44, yBot: 0.18, yMid: 0.54, yBelt: sill + 0.06, yCrown: sill + 0.08, wBot: w * 0.96, wMid: w * 1.03, wBelt: w * 0.96, lower: F_DARK_TRIM },
          { z: end, yBot: 0.24, yMid: 0.56, yBelt: sill + 0.07, yCrown: sill + 0.08, wBot: w * 0.86, wMid: w * 0.92, wBelt: w * 0.88, lower: F_DARK_TRIM },
        ],
        F_PAINT,
        F_DARK_TRIM,
        true,
      )
      b.loftGreenhouse(
        [
          { z: -0.92, yBase: sill, yTop: sill, wBase: w * 0.90, wTop: w * 0.90 },
          { z: -0.22, yBase: sill, yTop: roof, wBase: w * 0.90, wTop: w * 0.71, roofFace: F_PAINT },
          { z: 0.64, yBase: sill + 0.03, yTop: roof - 0.02, wBase: w * 0.90, wTop: w * 0.70, roofFace: F_PAINT },
          { z: 1.58, yBase: sill + 0.06, yTop: sill + 0.06, wBase: w * 0.87, wTop: w * 0.87 },
        ],
        F_PAINT,
        F_PAINT,
      )
      b.box(0, 0.15, -end - 0.05, w * 1.82, 0.04, 0.16, F_GLOSS_BLACK)
      b.box(0, 0.81, -1.34, 0.50, 0.04, 0.34, F_GLOSS_BLACK)
      b.panelZ(-end - 0.052, 0, 0.22, w * 1.08, 0.22, -1, F_DARK_TRIM)
      for (const s of [-1, 1] as const) {
        b.panelZ(-end - 0.056, s * (w * 0.58), 0.50, 0.34, 0.08, -1, F_BEAM)
        b.panelZ(-end - 0.060, s * (w * 0.58), 0.47, 0.30, 0.03, -1, F_DRL)
        b.panelZ(end + 0.054, s * (w * 0.54), sill - 0.10, 0.40, 0.125, 1, F_TAIL)
        b.box(s * 0.54, 0.26, end + 0.05, 0.10, 0.08, 0.09, F_CHROME)
      }
      b.panelZ(end + 0.050, 0, 0.40, 0.36, 0.13, 1, F_PLATE)
      b.addRearWing(end - 0.14, sill + 0.07, 0.23, w * 0.88, 0.22, F_GLOSS_BLACK, F_GLOSS_BLACK)
      b.addWingMirrors(w * 0.91, sill, -0.92, F_PAINT)
      b.addWheels(spec, 0.025, 0.27, false)
      break
    }

    case 'roadster': {
      // Honda S2000 / Mazda Miata: compact nimble curved sports roadster with matte soft-top
      b.loftBody(
        [
          { z: -end, yBot: 0.16, yMid: 0.38, yBelt: 0.58, yCrown: 0.61, wBot: w * 0.81, wMid: w * 0.89, wBelt: w * 0.82, lower: F_PAINT },
          { z: -end + 0.34, yBot: 0.16, yMid: 0.43, yBelt: 0.73, yCrown: 0.76, wBot: w * 0.94, wMid: w, wBelt: w * 0.94, lower: F_PAINT },
          { z: -0.52, yBot: 0.16, yMid: 0.46, yBelt: sill, yCrown: sill + 0.03, wBot: w * 0.94, wMid: w, wBelt: w * 0.94, lower: F_PAINT },
          { z: 1.38, yBot: 0.18, yMid: 0.50, yBelt: sill + 0.05, yCrown: sill + 0.07, wBot: w * 0.94, wMid: w * 1.01, wBelt: w * 0.94, lower: F_PAINT },
          { z: end, yBot: 0.24, yMid: 0.52, yBelt: sill + 0.03, yCrown: sill + 0.04, wBot: w * 0.82, wMid: w * 0.88, wBelt: w * 0.83, lower: F_DARK_TRIM },
        ],
        F_PAINT,
        F_PAINT,
        true,
      )
      b.loftGreenhouse(
        [
          { z: -0.52, yBase: sill, yTop: sill, wBase: w * 0.88, wTop: w * 0.88 },
          { z: 0.02, yBase: sill, yTop: roof, wBase: w * 0.88, wTop: w * 0.70, roofFace: F_SOFT_TOP, sideFace: F_GLASS },
          { z: 0.72, yBase: sill + 0.02, yTop: roof - 0.03, wBase: w * 0.87, wTop: w * 0.68, roofFace: F_SOFT_TOP, sideFace: F_SOFT_TOP },
          { z: 1.24, yBase: sill + 0.04, yTop: sill + 0.04, wBase: w * 0.84, wTop: w * 0.84, sideFace: F_SOFT_TOP },
        ],
        F_SOFT_TOP,
        F_PAINT,
        F_GLASS,
        true,
      )
      b.panelZ(-end - 0.052, 0, 0.23, w * 1.00, 0.18, -1, F_DARK_TRIM)
      for (const s of [-1, 1] as const) {
        b.panelZ(-end - 0.056, s * (w * 0.56), 0.47, 0.32, 0.08, -1, F_BEAM)
        b.panelZ(-end - 0.060, s * (w * 0.56), 0.45, 0.28, 0.028, -1, F_DRL)
        b.panelZ(end + 0.054, s * (w * 0.52), sill - 0.12, 0.36, 0.105, 1, F_TAIL)
        b.box(s * 0.48, 0.26, end + 0.05, 0.09, 0.07, 0.08, F_CHROME)
      }
      b.panelZ(end + 0.050, 0, 0.38, 0.34, 0.13, 1, F_PLATE)
      b.addWingMirrors(w * 0.89, sill, -0.52, F_PAINT)
      b.addWheels(spec, 0.02, 0.25, false)
      break
    }

    case 'police_suv': {
      // Milpitas PD / CHP Ford Police Interceptor Utility: panda black-and-white livery + push bumper + red/blue lightbar!
      b.loftBody(
        [
          { z: -end, yBot: 0.28, yMid: 0.60, yBelt: sill - 0.08, wBot: w * 0.88, wMid: w * 0.95, wBelt: w * 0.91, lower: F_PLASTIC, mid: F_PAINT },
          { z: -1.04, yBot: 0.27, yMid: 0.60, yBelt: sill, wBot: w * 0.96, wMid: w, wBelt: w * 0.96, lower: F_PLASTIC, mid: F_PAINT },
          { z: -0.98, yBot: 0.27, yMid: 0.60, yBelt: sill, wBot: w * 0.96, wMid: w, wBelt: w * 0.96, lower: F_PLASTIC, mid: F_FIXED_WHITE },
          { z: 0.92, yBot: 0.27, yMid: 0.62, yBelt: sill + 0.02, wBot: w * 0.96, wMid: w, wBelt: w * 0.96, lower: F_PLASTIC, mid: F_FIXED_WHITE },
          { z: 0.98, yBot: 0.28, yMid: 0.62, yBelt: sill + 0.02, wBot: w * 0.96, wMid: w, wBelt: w * 0.96, lower: F_PLASTIC, mid: F_PAINT },
          { z: end, yBot: 0.32, yMid: 0.64, yBelt: sill + 0.03, wBot: w * 0.88, wMid: w * 0.94, wBelt: w * 0.91, lower: F_PLASTIC, mid: F_PAINT },
        ],
        F_PAINT,
        F_PLASTIC,
        false,
      )
      b.loftGreenhouse(
        [
          { z: -1.04, yBase: sill, yTop: sill, wBase: w * 0.92, wTop: w * 0.92 },
          { z: -0.44, yBase: sill, yTop: roof, wBase: w * 0.92, wTop: w * 0.78, roofFace: F_FIXED_WHITE },
          { z: 0.45, yBase: sill + 0.01, yTop: roof, wBase: w * 0.92, wTop: w * 0.78, roofFace: F_FIXED_WHITE },
          { z: end - 0.36, yBase: sill + 0.02, yTop: roof - 0.02, wBase: w * 0.91, wTop: w * 0.77, roofFace: F_FIXED_WHITE },
          { z: end - 0.06, yBase: sill + 0.03, yTop: sill + 0.03, wBase: w * 0.88, wTop: w * 0.88 },
        ],
        F_FIXED_WHITE,
        F_GLOSS_BLACK,
      )
      b.box(0, roof + 0.05, -0.02, w * 1.24, 0.04, 0.26, F_DARK_TRIM)
      b.box(-0.34, roof + 0.11, -0.02, 0.42, 0.095, 0.24, F_POL_RED)
      b.box(0, roof + 0.11, -0.02, 0.24, 0.095, 0.24, F_DRL)
      b.box(0.34, roof + 0.11, -0.02, 0.42, 0.095, 0.24, F_POL_BLUE)
      b.box(0, 0.62, -end - 0.09, 0.96, 0.07, 0.07, F_DARK_TRIM)
      b.box(0, 0.82, -end - 0.08, 0.96, 0.06, 0.06, F_DARK_TRIM)
      for (const s of [-1, 1] as const) {
        b.box(s * 0.42, 0.62, -end - 0.08, 0.08, 0.56, 0.11, F_DARK_TRIM)
        b.panelZ(-end - 0.012, s * (w * 0.64), sill - 0.26, 0.32, 0.11, -1, F_BEAM)
        b.panelZ(-end - 0.015, s * (w * 0.64), sill - 0.28, 0.28, 0.035, -1, F_DRL)
        b.panelZ(end + 0.012, s * (w * 0.60), sill - 0.22, 0.36, 0.16, 1, F_TAIL)
        b.panelZ(end - 0.32, s * 0.34, roof - 0.05, 0.28, 0.055, 1, s < 0 ? F_POL_RED : F_POL_BLUE)
      }
      b.panelZ(-end - 0.008, 0, sill - 0.36, 0.92, 0.28, -1, F_DARK_TRIM)
      b.panelZ(end + 0.010, 0, 0.56, 0.36, 0.15, 1, F_PLATE)
      b.addWingMirrors(w * 0.93, sill, -1.04, F_GLOSS_BLACK)
      b.addWheels(spec, 0.02, 0.26, true)
      break
    }

    case 'box_truck': {
      const cabBack = -end + 1.92
      b.loftBody(
        [
          { z: -end, yBot: 0.36, yMid: 0.72, yBelt: sill, wBot: w * 0.86, wMid: w * 0.92, wBelt: w * 0.90, lower: F_PLASTIC },
          { z: -end + 0.18, yBot: 0.36, yMid: 0.72, yBelt: sill, wBot: w * 0.90, wMid: w * 0.94, wBelt: w * 0.92, lower: F_PLASTIC },
          { z: cabBack, yBot: 0.36, yMid: 0.72, yBelt: sill, wBot: w * 0.90, wMid: w * 0.94, wBelt: w * 0.92, lower: F_PLASTIC },
        ],
        F_PAINT,
        F_PLASTIC,
        false,
      )
      b.loftGreenhouse(
        [
          { z: -end + 0.04, yBase: sill, yTop: sill, wBase: w * 0.89, wTop: w * 0.89 },
          { z: -end + 0.34, yBase: sill, yTop: 2.30, wBase: w * 0.90, wTop: w * 0.86, roofFace: F_PAINT },
          { z: cabBack - 0.08, yBase: sill, yTop: 2.30, wBase: w * 0.90, wTop: w * 0.86, roofFace: F_PAINT },
          { z: cabBack, yBase: sill, yTop: sill, wBase: w * 0.90, wTop: w * 0.90, sideFace: F_PAINT },
        ],
        F_PAINT,
        F_PAINT,
        F_GLASS,
        false,
      )
      b.box(0, 0.66, (cabBack + end) * 0.5, w * 1.44, 0.36, end - cabBack - 0.2, F_DARK_TRIM)
      const boxLen = end - cabBack - 0.08
      const boxCz = cabBack + 0.08 + boxLen * 0.5
      const boxH = roof - 0.88
      b.box(0, 0.88 + boxH * 0.5, boxCz, w * 2.0, boxH, boxLen, F_CARGO_WHITE, F_FIXED_WHITE)
      for (const s of [-1, 1] as const) {
        b.panelX(s * (w + 0.008), cabBack + 0.1, end - 0.04, 0.88, 0.98, s, F_STEEL)
        b.panelX(s * (w + 0.008), cabBack + 0.1, end - 0.04, roof - 0.08, roof, s, F_STEEL)
      }
      b.panelZ(-end - 0.01, 0, 0.86, w * 1.36, 0.32, -1, F_DARK_TRIM)
      b.panelZ(-end - 0.014, 0, 0.96, w * 1.24, 0.04, -1, F_CHROME)
      for (const s of [-1, 1] as const) {
        b.panelZ(-end - 0.015, s * (w * 0.68), 0.72, 0.28, 0.16, -1, F_BEAM)
        b.panelZ(-end - 0.015, s * (w * 0.82), 0.72, 0.09, 0.16, -1, F_AMBER)
        b.box(s * (w + 0.09), 1.66, -end + 0.34, 0.10, 0.38, 0.12, F_DARK_TRIM)
        b.panelZ(end + 0.012, s * (w * 0.76), 0.74, 0.34, 0.14, 1, F_TAIL)
      }
      for (const mx of [-0.72, 0, 0.72]) {
        b.panelZ(cabBack + 0.07, mx, roof - 0.09, 0.11, 0.06, -1, F_AMBER)
        b.panelZ(end + 0.012, mx, roof - 0.09, 0.11, 0.06, 1, F_TAIL)
      }
      b.box(0, 0.48, end - 0.04, w * 1.76, 0.10, 0.12, F_STEEL)
      b.addWheels(spec, 0.02, 0.29, false)
      break
    }

    case 'sprinter_van': {
      // Polished Mercedes Sprinter / Ford Transit high-roof van: smoother curved aero hood/nose,
      // subtle low roof commercial utility rack, DRL headlight brows, rear barn-door seam + 3rd brake light!
      b.loftBody(
        [
          { z: -end, yBot: 0.30, yMid: 0.60, yBelt: 1.00, yCrown: 1.04, wBot: w * 0.84, wMid: w * 0.92, wBelt: w * 0.89, lower: F_PLASTIC },
          { z: -end + 0.54, yBot: 0.28, yMid: 0.62, yBelt: sill, yCrown: sill + 0.02, wBot: w * 0.95, wMid: w, wBelt: w * 0.97, lower: F_PLASTIC },
          { z: end - 0.16, yBot: 0.28, yMid: 0.62, yBelt: sill, yCrown: sill + 0.01, wBot: w * 0.95, wMid: w, wBelt: w * 0.97, lower: F_PLASTIC },
          { z: end, yBot: 0.32, yMid: 0.64, yBelt: sill, yCrown: sill + 0.01, wBot: w * 0.91, wMid: w * 0.96, wBelt: w * 0.95, lower: F_PLASTIC },
        ],
        F_PAINT,
        F_PLASTIC,
        true,
      )
      b.loftGreenhouse(
        [
          { z: -end + 0.54, yBase: sill, yTop: sill, wBase: w * 0.95, wTop: w * 0.95 },
          { z: -end + 1.32, yBase: sill, yTop: roof, wBase: w * 0.96, wTop: w * 0.87, roofFace: F_PAINT, sideFace: F_GLASS },
          { z: -end + 2.15, yBase: sill, yTop: roof, wBase: w * 0.96, wTop: w * 0.87, roofFace: F_PAINT, sideFace: F_GLASS },
          { z: end - 0.12, yBase: sill, yTop: roof, wBase: w * 0.96, wTop: w * 0.88, roofFace: F_PAINT, sideFace: F_PAINT },
          { z: end - 0.02, yBase: sill, yTop: sill, wBase: w * 0.94, wTop: w * 0.94, sideFace: F_PAINT },
        ],
        F_PAINT,
        F_PAINT,
        F_GLASS,
        false,
      )
      // Subtle low commercial roof utility rack & crossbars
      for (const s of [-1, 1] as const) {
        b.box(s * (w * 0.80), roof + 0.055, 0.62, 0.05, 0.07, 3.65, F_STEEL)
      }
      for (const rz of [-0.95, 0.65, 2.25]) {
        b.box(0, roof + 0.085, rz, w * 1.62, 0.035, 0.07, F_STEEL)
      }
      b.panelZ(-end - 0.05, 0, 0.68, 1.04, 0.28, -1, F_DARK_TRIM)
      b.panelZ(-end - 0.054, 0, 0.82, 0.96, 0.032, -1, F_CHROME)
      b.panelZ(-end - 0.054, 0, 0.74, 0.96, 0.028, -1, F_CHROME)
      for (const s of [-1, 1] as const) {
        b.panelZ(-end - 0.054, s * (w * 0.66), 0.74, 0.30, 0.14, -1, F_BEAM)
        b.panelZ(-end - 0.058, s * (w * 0.66), 0.71, 0.28, 0.03, -1, F_DRL)
        b.panelZ(end + 0.044, s * (w * 0.80), 0.94, 0.16, 0.76, 1, F_TAIL)
        b.panelX(s * (w + 0.008), -0.45, end - 0.35, sill - 0.04, sill, s, F_DARK_TRIM)
        b.panelX(s * (w + 0.008), -end + 0.6, end - 0.2, 0.32, 0.56, s, F_PLASTIC)
      }
      // Rear barn-door center split seam, high 3rd brake light, rear step bumper
      b.panelZ(end + 0.042, 0, 0.66, 0.025, roof - 0.72, 1, F_DARK_TRIM)
      b.panelZ(end + 0.044, 0, roof - 0.14, 0.56, 0.065, 1, F_TAIL)
      b.box(0, 0.40, end + 0.07, w * 1.82, 0.10, 0.14, F_PLASTIC)
      b.panelZ(end + 0.044, 0, 0.54, 0.36, 0.15, 1, F_PLATE)
      b.addWingMirrors(w * 0.95, sill + 0.10, -end + 0.88, F_PLASTIC)
      b.addWheels(spec, 0.02, 0.26, true)
      break
    }

    case 'pickup': {
      // Polished Ford F-150 / Toyota Tacoma Crew Cab Pickup: sculpted power-dome hood,
      // bold twin-bar truck grille, signature C-clamp DRL headlights, chrome step bumper & cab 3rd brake light!
      b.loftBody(
        [
          { z: -end, yBot: 0.32, yMid: 0.62, yBelt: sill - 0.06, yCrown: sill - 0.03, wBot: w * 0.89, wMid: w * 0.96, wBelt: w * 0.93, lower: F_PLASTIC },
          { z: -end + 0.28, yBot: 0.31, yMid: 0.62, yBelt: sill, yCrown: sill + 0.03, wBot: w * 0.96, wMid: w, wBelt: w * 0.96, lower: F_PLASTIC },
          { z: 0.84, yBot: 0.31, yMid: 0.62, yBelt: sill, yCrown: sill + 0.02, wBot: w * 0.96, wMid: w, wBelt: w * 0.96, lower: F_PLASTIC },
          { z: end, yBot: 0.34, yMid: 0.64, yBelt: sill + 0.02, wBot: w * 0.92, wMid: w * 0.97, wBelt: w * 0.94, lower: F_PLASTIC, top: F_DARK_TRIM },
        ],
        F_PAINT,
        F_PLASTIC,
        false,
      )
      b.loftGreenhouse(
        [
          { z: -1.06, yBase: sill, yTop: sill, wBase: w * 0.91, wTop: w * 0.91 },
          { z: -0.52, yBase: sill, yTop: roof, wBase: w * 0.92, wTop: w * 0.79, roofFace: F_PAINT },
          { z: 0.68, yBase: sill, yTop: roof, wBase: w * 0.92, wTop: w * 0.79, roofFace: F_PAINT },
          { z: 0.84, yBase: sill, yTop: sill, wBase: w * 0.91, wTop: w * 0.91 },
        ],
        F_PAINT,
        F_PAINT,
      )
      // Open lined pickup bed rails + rear cab roof 3rd brake light (CHMSL)
      b.box(0, sill + 0.015, (0.86 + end - 0.12) * 0.5, w * 1.66, 0.03, end - 1.0, F_DARK_TRIM)
      for (const s of [-1, 1] as const) {
        b.box(s * (w * 0.90), sill + 0.04, (0.86 + end - 0.05) * 0.5, 0.10, 0.06, end - 0.90, F_PLASTIC)
      }
      b.panelZ(0.84 + 0.01, 0, roof - 0.06, 0.34, 0.05, 1, F_TAIL)
      // Bold F-150 / Tacoma front grille with twin chrome bars + C-clamp LED DRL headlights!
      b.panelZ(-end - 0.01, 0, sill - 0.40, 1.12, 0.36, -1, F_DARK_TRIM)
      b.panelZ(-end - 0.014, 0, sill - 0.18, 1.06, 0.042, -1, F_CHROME)
      b.panelZ(-end - 0.014, 0, sill - 0.30, 1.06, 0.042, -1, F_CHROME)
      b.box(0, 0.48, -end - 0.04, w * 1.84, 0.14, 0.08, F_CHROME)
      b.box(0, 0.46, end + 0.05, w * 1.84, 0.14, 0.12, F_CHROME)
      for (const s of [-1, 1] as const) {
        b.panelZ(-end - 0.014, s * (w * 0.70), sill - 0.32, 0.26, 0.22, -1, F_BEAM)
        // Iconic F-150 / Tacoma outer C-clamp LED DRL surround + amber marker
        b.panelZ(-end - 0.018, s * (w * 0.83), sill - 0.34, 0.055, 0.26, -1, F_DRL)
        b.panelZ(-end - 0.018, s * (w * 0.72), sill - 0.11, 0.24, 0.042, -1, F_DRL)
        b.panelZ(-end - 0.018, s * (w * 0.85), sill - 0.26, 0.05, 0.11, -1, F_AMBER)
        b.panelZ(end + 0.014, s * (w * 0.78), sill - 0.44, 0.18, 0.44, 1, F_TAIL)
      }
      b.panelZ(end + 0.012, 0, 0.56, 0.38, 0.15, 1, F_PLATE)
      b.addWingMirrors(w * 0.93, sill, -1.04, F_PLASTIC)
      b.addDoorHandles(w, sill - 0.16, [-0.30, 0.42], F_PLASTIC)
      b.addWheels(spec, 0.025, 0.28, true)
      break
    }

    case 'minivan': {
      b.loftBody(
        [
          { z: -end, yBot: 0.24, yMid: 0.52, yBelt: 0.80, yCrown: 0.83, wBot: w * 0.84, wMid: w * 0.91, wBelt: w * 0.86, lower: F_PAINT },
          { z: -end + 0.36, yBot: 0.22, yMid: 0.56, yBelt: 0.94, yCrown: 0.97, wBot: w * 0.95, wMid: w, wBelt: w * 0.95, lower: F_PAINT },
          { z: -1.32, yBot: 0.22, yMid: 0.58, yBelt: sill, yCrown: sill + 0.02, wBot: w * 0.97, wMid: w, wBelt: w * 0.96, lower: F_PLASTIC },
          { z: end - 0.22, yBot: 0.24, yMid: 0.60, yBelt: sill + 0.03, yCrown: sill + 0.04, wBot: w * 0.96, wMid: w, wBelt: w * 0.94, lower: F_PLASTIC },
          { z: end, yBot: 0.28, yMid: 0.62, yBelt: sill + 0.03, yCrown: sill + 0.04, wBot: w * 0.87, wMid: w * 0.93, wBelt: w * 0.90, lower: F_PLASTIC },
        ],
        F_PAINT,
        F_PLASTIC,
        true,
      )
      b.loftGreenhouse(
        [
          { z: -1.32, yBase: sill, yTop: sill, wBase: w * 0.92, wTop: w * 0.92 },
          { z: -0.58, yBase: sill, yTop: roof, wBase: w * 0.93, wTop: w * 0.79, roofFace: F_PAINT },
          { z: 0.44, yBase: sill + 0.01, yTop: roof, wBase: w * 0.93, wTop: w * 0.79, roofFace: F_PAINT },
          { z: end - 0.36, yBase: sill + 0.02, yTop: roof - 0.03, wBase: w * 0.91, wTop: w * 0.77, roofFace: F_PAINT },
          { z: end - 0.05, yBase: sill + 0.03, yTop: sill + 0.03, wBase: w * 0.88, wTop: w * 0.88 },
        ],
        F_PAINT,
        F_PAINT,
      )
      b.panelZ(-end - 0.052, 0, 0.35, w * 1.12, 0.24, -1, F_DARK_TRIM)
      b.panelZ(-end - 0.056, 0, 0.65, w * 0.92, 0.045, -1, F_CHROME)
      for (const s of [-1, 1] as const) {
        b.panelZ(-end - 0.058, s * (w * 0.60), 0.65, 0.34, 0.095, -1, F_BEAM)
        b.panelZ(end + 0.054, s * (w * 0.58), sill - 0.18, 0.42, 0.15, 1, F_TAIL)
        b.panelX(s * (w * 0.965), 0.72, end - 0.28, sill - 0.03, sill + 0.005, s, F_DARK_TRIM)
      }
      b.panelZ(end + 0.050, 0, 0.54, 0.36, 0.14, 1, F_PLATE)
      b.addWingMirrors(w * 0.93, sill, -1.30, F_PAINT)
      b.addDoorHandles(w, sill - 0.16, [-0.26, 0.58], F_CHROME)
      b.addWheels(spec, 0.02, 0.25, false)
      break
    }

    case 'rav4_suv':
    case 'compact_suv':
    case 'luxury_suv': {
      const isRav4 = silhouette === 'rav4_suv'
      const isLux = silhouette === 'luxury_suv'
      const lowerF = isLux ? F_PAINT : F_PLASTIC
      b.loftBody(
        [
          { z: -end, yBot: 0.26, yMid: 0.55, yBelt: sill - 0.12, yCrown: sill - 0.09, wBot: w * 0.84, wMid: w * 0.92, wBelt: w * 0.87, lower: lowerF },
          { z: -end + 0.32, yBot: 0.24, yMid: 0.58, yBelt: sill - 0.02, yCrown: sill + 0.01, wBot: w * 0.94, wMid: w, wBelt: w * 0.95, lower: lowerF },
          { z: -1.04, yBot: 0.24, yMid: 0.59, yBelt: sill, yCrown: sill + 0.02, wBot: w * 0.95, wMid: w, wBelt: w * 0.95, lower: lowerF },
          { z: end - 0.24, yBot: 0.26, yMid: 0.62, yBelt: sill + 0.04, yCrown: sill + 0.06, wBot: w * 0.94, wMid: w, wBelt: w * 0.94, lower: lowerF },
          { z: end, yBot: 0.30, yMid: 0.64, yBelt: sill + 0.04, yCrown: sill + 0.05, wBot: w * 0.86, wMid: w * 0.92, wBelt: w * 0.88, lower: F_PLASTIC },
        ],
        F_PAINT,
        lowerF,
        true,
      )
      b.loftGreenhouse(
        [
          { z: -1.04, yBase: sill, yTop: sill, wBase: w * 0.90, wTop: w * 0.90 },
          { z: -0.38, yBase: sill, yTop: roof, wBase: w * 0.91, wTop: w * 0.77, roofFace: isLux ? F_GLASS : F_PAINT },
          { z: 0.52, yBase: sill + 0.02, yTop: roof, wBase: w * 0.91, wTop: w * 0.77, roofFace: isLux ? F_GLASS : F_PAINT },
          {
            z: end - (isLux ? 0.54 : 0.34),
            yBase: sill + 0.03,
            yTop: roof - (isLux ? 0.05 : 0.02),
            wBase: w * 0.90,
            wTop: w * 0.75,
            roofFace: F_PAINT,
          },
          { z: end - 0.06, yBase: sill + 0.04, yTop: sill + 0.04, wBase: w * 0.87, wTop: w * 0.87 },
        ],
        F_PAINT,
        isLux ? F_GLOSS_BLACK : F_PAINT,
      )
      if (!isLux) {
        for (const s of [-1, 1] as const) {
          b.box(s * (w * 0.74), roof + 0.035, 0.55, 0.05, 0.05, 2.05, F_DARK_TRIM)
        }
      }
      b.panelZ(-end - 0.052, 0, 0.43, isLux ? 0.94 : 0.88, isLux ? 0.38 : 0.28, -1, F_DARK_TRIM)
      if (isLux) {
        b.panelZ(-end - 0.056, 0, 0.80, 0.98, 0.03, -1, F_CHROME)
        b.panelZ(-end - 0.056, 0, 0.43, 0.90, 0.03, -1, F_CHROME)
        b.panelZ(end + 0.055, 0, sill - 0.14, w * 1.60, 0.062, 1, F_TAIL)
      } else {
        b.panelZ(-end - 0.056, 0, 0.64, 0.84, 0.032, -1, F_STEEL)
      }
      for (const s of [-1, 1] as const) {
        b.panelZ(-end - 0.058, s * (w * 0.60), sill - 0.26, 0.32, 0.095, -1, F_BEAM)
        b.panelZ(-end - 0.061, s * (w * 0.60), sill - 0.28, 0.28, 0.03, -1, F_DRL)
        if (!isLux) {
          if (isRav4) {
            b.panelZ(end + 0.055, s * (w * 0.56), sill - 0.20, 0.38, 0.135, 1, F_TAIL)
          } else {
            b.panelZ(end + 0.055, s * (w * 0.72), sill - 0.18, 0.18, 0.44, 1, F_TAIL)
          }
        }
      }
      b.panelZ(end + 0.050, 0, 0.52, 0.36, 0.14, 1, F_PLATE)
      b.addWingMirrors(w * 0.92, sill, -1.02, F_PAINT)
      b.addDoorHandles(w, sill - 0.16, [-0.20, 0.74], isLux ? F_CHROME : F_PAINT)
      b.addWheels(spec, 0.02, 0.26, !isLux)
      break
    }

    case 'commuter_sedan':
    default: {
      b.loftBody(
        [
          { z: -end, yBot: 0.20, yMid: 0.45, yBelt: 0.67, yCrown: 0.70, wBot: w * 0.82, wMid: w * 0.90, wBelt: w * 0.84, lower: F_PAINT },
          { z: -end + 0.34, yBot: 0.19, yMid: 0.50, yBelt: 0.81, yCrown: 0.84, wBot: w * 0.94, wMid: w, wBelt: w * 0.94, lower: F_PAINT },
          { z: -1.04, yBot: 0.19, yMid: 0.53, yBelt: sill, yCrown: sill + 0.02, wBot: w * 0.95, wMid: w, wBelt: w * 0.95, lower: F_PLASTIC },
          { z: 1.48, yBot: 0.21, yMid: 0.56, yBelt: sill + 0.04, yCrown: sill + 0.06, wBot: w * 0.95, wMid: w, wBelt: w * 0.94, lower: F_PLASTIC },
          { z: end - 0.22, yBot: 0.24, yMid: 0.58, yBelt: sill + 0.05, yCrown: sill + 0.06, wBot: w * 0.89, wMid: w * 0.95, wBelt: w * 0.90, lower: F_PAINT },
          { z: end, yBot: 0.28, yMid: 0.58, yBelt: sill + 0.03, yCrown: sill + 0.04, wBot: w * 0.81, wMid: w * 0.88, wBelt: w * 0.83, lower: F_PLASTIC },
        ],
        F_PAINT,
        F_PLASTIC,
        true,
      )
      b.loftGreenhouse(
        [
          { z: -1.04, yBase: sill, yTop: sill, wBase: w * 0.90, wTop: w * 0.90 },
          { z: -0.32, yBase: sill, yTop: roof, wBase: w * 0.91, wTop: w * 0.73, roofFace: F_PAINT },
          { z: 0.66, yBase: sill + 0.02, yTop: roof - 0.01, wBase: w * 0.90, wTop: w * 0.72, roofFace: F_PAINT },
          { z: 1.50, yBase: sill + 0.04, yTop: sill + 0.04, wBase: w * 0.87, wTop: w * 0.87 },
        ],
        F_PAINT,
        F_PAINT,
      )
      b.panelZ(-end - 0.052, 0, 0.29, w * 1.00, 0.22, -1, F_DARK_TRIM)
      b.panelZ(-end - 0.056, 0, 0.54, w * 0.82, 0.03, -1, F_CHROME)
      b.panelZ(end + 0.050, 0, 0.44, 0.36, 0.14, 1, F_PLATE)
      for (const s of [-1, 1] as const) {
        b.panelZ(-end - 0.058, s * (w * 0.58), 0.55, 0.34, 0.095, -1, F_BEAM)
        b.panelZ(-end - 0.061, s * (w * 0.58), 0.53, 0.30, 0.028, -1, F_DRL)
        b.panelZ(end + 0.054, s * (w * 0.56), sill - 0.14, 0.40, 0.125, 1, F_TAIL)
        b.quad(
          [s * (w * 0.91), sill - 0.14, end - 0.22],
          [s * (w * 0.83), sill - 0.14, end + 0.02],
          [s * (w * 0.83), sill - 0.02, end + 0.02],
          [s * (w * 0.91), sill - 0.02, end - 0.22],
          [s * 0.85, 0.1, 0.5],
          F_TAIL,
        )
      }
      b.addWingMirrors(w * 0.91, sill, -1.04, F_PAINT)
      b.addDoorHandles(w, sill - 0.15, [-0.12, 0.82], F_STEEL)
      b.addWheels(spec, 0.02, 0.25, false)
      break
    }
  }

  return b.build()
}

export { models, vehicle, finishes, paints }

export function parkedCar(
  batch: Batches,
  map: Terrain,
  decor: Flat,
  x: number,
  z: number,
  yaw: number,
  seed: number,
  deliveryColor?: string,
) {
  // Deterministic 2-channel hash so streaming tiles in any order reproduces
  // identical parked Bay Area vehicles and OEM paint choices.
  const key = Math.imul(Math.floor(seed * 65537) ^ 0x65f21, 0x45d9f3b)
  const hash1 = Math.imul(key ^ (key >>> 16), 0x45d9f3b) >>> 0
  const hash2 = Math.imul((hash1 ^ 0x9e3779b9) >>> 0, 0x27d4eb2d) >>> 0
  const uModel = hash1 / 4294967296
  const uColor = hash2 / 4294967296

  const { spec: model, color } = pickFleetVehicle(uModel, uColor, {
    x,
    z,
    roadType: 'parked',
    deliveryStorage: deliveryColor !== undefined,
  })

  if (!batch.parts.has(model.name)) {
    const override = meshOverrides.get(model.id)
    batch.parts.set(model.name, { geo: override?.geo ?? vehicle(model), mat: override?.mat ?? finishes })
  }
  const c = Math.cos(yaw),
    s = Math.sin(yaw),
    d = model.axle
  const h = (u: number, v: number) => map.height(x + c * u - s * v, z + s * u + c * v)
  const a = h(-0.8, -d),
    b = h(0.8, -d),
    e = h(-0.8, d),
    f = h(0.8, d)
  const pitch = Math.atan2(a + b - e - f, 4 * d),
    roll = Math.atan2(b + f - a - e, 3.2)
  const o = batch.obj
  o.position.set(x, (a + b + e + f) / 4 - 0.008, z)
  o.rotation.set(pitch, -yaw, roll, 'YXZ')
  o.scale.setScalar(1)
  batch.put(model.name, deliveryColor ?? color)
  decor.shadows.push([x - 0.18, z + 0.035, model.end + 0.34, yaw, model.halfWidth])
  return model
}

export function parkingLamp(batch: Batches, map: Terrain, decor: Flat, x: number, z: number, yaw: number) {
  const add = batch.frame(x, map.height(x, z), z, -yaw)
  const pole = '#534d5d'
  add('cylinder', 0, 0.37, 0, 0.78, 1.15, 0.78, '#ae988a')
  add('cylinder', 0, 0.75, 0, 0.795, 0.16, 0.795, '#eab057')
  add('box', 0, 4.82, 0, 0.175, 7.86, 0.175, pole)
  add('box', 0, 8.59, 0, 0.14, 0.12, 1.94, pole)
  for (const s of [-1, 1]) {
    add('box', 0, 8.6, s * 1.19, 0.62, 0.22, 0.92, pole)
    add('box', 0, 8.47, s * 1.19, 0.58, 0.076, 0.88, '#ffedbd', 0, true)
  }
  decor.shadows.push([x - 0.3, z, 0.88])
  decor.lights.push([x, z, 12])
}

export function cartCorral(batch: Batches, map: Terrain, decor: Flat, x: number, z: number, yaw: number) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  const frame = (v: number) => {
    const u = x - s * v,
      w = z + c * v
    return batch.frame(u, map.height(u, w), w, -yaw)
  }
  const add = frame(0),
    rail = '#bab7bc',
    accent = '#b63647'
  for (const side of [-1, 1]) {
    add('box', side * 0.865, 0.9, 0, 0.07, 0.07, 3.84, rail)
    add('box', side * 0.865, 0.55, 0, 0.07, 0.21, 3.8, accent)
    for (const v of [-1.86, 0, 1.86]) add('cylinder', side * 0.865, 0.31, v, 0.078, 1.19, 0.078, rail)
  }
  add('box', 0, 0.89, 1.86, 1.78, 0.08, 0.08, rail)
  add('cylinder', 0, 1.13, 1.86, 0.094, 2.71, 0.094, rail)
  add('box', 0, 2.35, 1.86, 1.03, 0.63, 0.09, accent)
  // Shopping cart pictogram visible from either end.
  for (const u of [-0.17, 0.17]) add('box', u, 2.18, 1.86, 0.063, 0.063, 0.108, '#fff3dc')
  add('box', 0, 2.35, 1.86, 0.48, 0.17, 0.108, '#fff3dc')
  add('box', 0.224, 2.42, 1.86, 0.048, 0.23, 0.108, '#fff3dc')
  add('box', 0.271, 2.52, 1.86, 0.14, 0.04, 0.108, '#fff3dc')
  // Nested trolleys, staggered between two return lanes.
  for (const side of [-1, 1]) {
    const u = side * 0.4
    for (let i = 0; i < (side > 0 ? 4 : 2); i++) {
      const v = 1.21 - i * 0.43,
        cart = frame(v)
      cart('box', u, 0.69, 0, 0.54, 0.34, 0.66, '#85889a')
      cart('box', u, 0.86, 0, 0.57, 0.04, 0.68, rail)
      cart('box', u, 0.99, -0.39, 0.59, 0.055, 0.055, accent)
      for (const k of [-1, 1]) {
        cart('box', u + k * 0.23, 0.56, -0.37, 0.035, 0.85, 0.035, rail)
        cart('box', u + k * 0.23, 0.08, -0.37, 0.074, 0.16, 0.14, '#342c3f')
      }
    }
  }
  for (const v of [-0.26, 0.99]) decor.shadows.push([x - v * s, z + v * c, 1.03])
}
