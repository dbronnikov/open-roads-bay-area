import * as T from 'three'
import type { Flat } from '../ground'
import type { Terrain } from '../map'
import { vehicleLight, type RoadLights } from '../roadLighting'

// Hermina to Pescadero, north walk then south. Gutter lip x/z in game
// metres, then the outward miter vector. Fit OSM sidewalks 923035876 and 923035875
// to the 10 m carriageway of way 8935198. End short of the crossings.
// © OpenStreetMap contributors, ODbL 1.0. City of Milpitas pavement
// section 648, ramp records 3586/3583 and 3587/3582, details 410/427/430.
const runs = [
  [
    [-2598.89, -927.85, 0.18, -0.98],
    [-2595.75, -927.61, -0.072, -0.997],
    [-2498.53, -934.63, -0.182, -0.989],
    [-2475.03, -941.7, -0.321, -0.948],
    [-2407.16, -967.32, -0.353, -0.936],
    [-2403.12, -969.4, -0.51, -0.86],
  ],
  [
    [-2598.37, -916.38, 0.37, 0.93],
    [-2594.61, -917.52, 0.072, 0.997],
    [-2496.69, -924.59, 0.182, 0.989],
    [-2471.77, -932.08, 0.321, 0.948],
    [-2403.14, -957.99, 0.353, 0.936],
    [-2399.41, -958.93, 0.14, 0.99],
  ],
]

// Lateral position, height above terrain, concrete colour. Keep the
// gutter shallow on the 2 m ground grid. The back edge falls into grade.
const profile = [
  [0, -0.022, 0x393843],
  [0.035, 0.036, 0x988e86],
  [0.32, 0.023, 0x8a817c],
  [0.406, 0.022, 0x50494a],
  [0.45, 0.147, 0x978a81],
  [0.472, 0.164, 0xd9cbbb],
  [0.61, 0.164, 0xb2aaa0],
  [0.65, 0.165, 0xb9b1ab],
  [1.806, 0.189, 0xaea6a2],
  [1.83, 0.182, 0x908378],
  [1.88, 0.028, 0x554e47],
  [1.94, -0.024, 0x39363c],
].map(([offset, rise, color]) => ({ offset, rise, tint: new T.Color(color) }))

function slabs(map: Terrain, flat: Flat) {
  const positions: number[] = [],
    colors: number[] = [],
    uv: number[] = [],
    indices: number[] = []
  const pads = flat.paving
    .filter((p) => p.driveway && p.x > -2615 && p.x < -2380 && p.z > -985 && p.z < -902)
    .map((p) => ({ ...p, c: Math.cos(p.yaw), s: Math.sin(p.yaw) }))
  const shade = flat.shadows.filter(
    ([x, z, r, , w]) => !w && r > 1 && x > -2610 && x < -2390 && z > -982 && z < -904,
  )
  function clearance(u: number, v: number) {
    let gap = Infinity
    for (const p of pads) {
      const rx = u - p.x,
        rz = v - p.z
      if (Math.abs(rx) > 18 || Math.abs(rz) > 18) continue
      gap = Math.min(
        gap,
        Math.max(Math.abs(rx * p.c + rz * p.s) - p.w / 2, Math.abs(rz * p.c - rx * p.s) - p.d / 2),
      )
    }
    return gap
  }
  for (const run of runs) {
    let station = 0
    for (let i = 1; i < run.length; i++) {
      const a = run[i - 1],
        b = run[i]
      const length = Math.hypot(b[0] - a[0], b[1] - a[1])
      const count = Math.ceil(length / 0.49)
      for (let j = i === 1 ? 0 : 1; j <= count; j++) {
        const at = (k: number) => T.MathUtils.lerp(a[k], b[k], j / count)
        const t = station + (length * j) / count
        const end = Math.min(t, i === run.length - 1 ? length * (1 - j / count) : Infinity)
        const x = at(0),
          z = at(1),
          dx = at(2),
          dz = at(3)
        // Keep a half-metre spacing on flares. Elsewhere one in
        // three cross sections suffices to follow the ground mesh.
        if (j % 3 && j < count && end > 3) {
          const gap = clearance(x + dx, z + dz)
          if (gap > 3 || gap < -0.65) continue
        }
        let sun = 1
        for (const [u, v, r] of shade) {
          const d = Math.hypot(x + dx - u, z + dz - v)
          if (d < r) sun *= 0.64 + 0.36 * T.MathUtils.smoothstep(d, r * 0.57, r)
        }
        // Follow the skew of the actual streamed apron. Flare the toe
        // before the rear of the walk. Across the opening the entire
        // profile lies flat with a small rendering bias above terrain.
        for (const [k, { offset, rise, tint }] of profile.entries()) {
          const u = x + dx * offset,
            v = z + dz * offset
          const gap = Math.min(end, clearance(u, v))
          const lift = T.MathUtils.smoothstep(gap, 0.5, 2.35 - 0.31 * offset)
          const h = T.MathUtils.lerp(Math.min(0.021, rise), rise, lift)
          const n = positions.length / 3,
            m = profile.length
          positions.push(u, map.height(u, v) + (end === 0 ? -0.012 : h), v)
          colors.push(tint.r * sun, tint.g * sun, tint.b * sun)
          uv.push(t, offset)
          if (j && k) indices.push(n - m - 1, n - m, n, n, n - 1, n - m - 1)
        }
      }
      station += length
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setIndex(indices)
  return geo
}

// Reuse ground noise and the car's own headlamps, brakes and contact shadow.
// The scoring fades at grazing angles before individual joints alias.
function concrete(lights: RoadLights, grain: T.Texture, night: boolean) {
  const mat = new T.MeshBasicMaterial({ side: T.DoubleSide, vertexColors: true })
  mat.customProgramCacheKey = () => 'laguna-' + night
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, lights, { grain: { value: grain } })
    const varyings = 'varying vec2 slab; varying vec3 pointOnWalk;\n'
    shader.vertexShader =
      varyings +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      slab = uv;
      pointOnWalk = position;
    `,
      )
    shader.fragmentShader =
      varyings +
      vehicleLight +
      'uniform sampler2D grain;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      float span = max(.001, fwidth(slab.x));
      float joint = abs(fract(slab.x/3.6576 + .5)-.5)*3.6576;
      float score = abs(fract(slab.x/1.2192 + .5)-.5)*1.2192;
      float line = min(joint*.62, slab.y>.61 ? score : 4.);
      float cut = (1.-smoothstep(.003,.017+.4*span,line))/(1.+span*5.);
      float seam = 1.-smoothstep(.003,.018+.34*fwidth(slab.y),abs(slab.y-.61));
      float wash = texture2D(grain,slab*.082).r-.5;
      float broom = texture2D(grain,slab*vec2(.32,.043)).r-.5;
      float batch = texture2D(grain,vec2(floor(slab.x/3.6576)*.17,.41)).r-.5;
      float farMix = smoothstep(8.,29.,distance(cameraPosition,pointOnWalk));
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.33,.30,.28),.74*farMix);
      diffuseColor.rgb *= 1. + .21*wash + .16*broom + .13*batch
                            - (1.-farMix)*(.69*cut + .43*seam);
      ${night ? 'diffuseColor.rgb *= vec3(.31,.39,.53);' : ''}
      diffuseColor.rgb = vehicleLight(diffuseColor.rgb,pointOnWalk);
    `,
      )
  }
  return mat
}

export function lagunaWalk(
  scene: T.Scene,
  map: Terrain,
  flats: (x: number, z: number, size: number) => Flat,
  lights: RoadLights,
  grain: T.Texture,
  night: boolean,
) {
  let mesh: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial> | undefined
  return (x: number, z: number) => {
    const d = Math.hypot(x + 2500, z + 943)
    // All adjacent apron districts are resident before sampling flat data.
    if (d < 290 && !mesh) {
      mesh = new T.Mesh(slabs(map, flats(-2620, -990, 250)), concrete(lights, grain, night))
      mesh.name = 'Laguna Drive walks'
      scene.add(mesh)
    } else if (mesh && d > 390) {
      scene.remove(mesh)
      mesh.geometry.dispose()
      mesh.material.dispose()
      mesh = undefined
    }
  }
}
