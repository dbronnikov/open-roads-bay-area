import * as T from 'three'
import { descentSky } from './sierraAir.ts'
import type { Batches } from './batch'
import type { Terrain } from './map'
import { habitat, mix, randomAt } from './sierraData.ts'

// USGS 3DEP, Santa Clara County 2020. Right shoulder relief in cm, every 4 m
// from loop station 15344 to 15592. Datum is 0.6 m INSIDE the paved edge.
// Columns are metres beyond that edge, in the order given below.
const offsets = [0.65, 1.9, 3.3, 5, 7.5, 11]
const relief = [
  [15, 36, 46, 54, 61, 68],
  [16, 43, 56, 62, 74, 85],
  [17, 48, 65, 76, 88, 101],
  [10, 42, 70, 85, 101, 113],
  [10, 46, 74, 90, 110, 127],
  [16, 60, 95, 102, 109, 136],
  [8, 52, 87, 98, 120, 147],
  [-3, 34, 87, 99, 117, 152],
  [-8, 22, 84, 100, 122, 161],
  [-5, 23, 87, 102, 127, 172],
  [-2, 22, 81, 102, 127, 189],
  [-6, 12, 74, 112, 136, 205],
  [-6, 5, 70, 130, 166, 245],
  [-7, 11, 75, 136, 208, 292],
  [-6, 27, 109, 176, 234, 292],
  [1, 46, 137, 209, 246, 300],
  [7, 64, 163, 233, 268, 338],
  [14, 92, 205, 272, 298, 372],
  [16, 96, 219, 289, 314, 399],
  [19, 99, 224, 299, 332, 411],
  [35, 138, 258, 316, 349, 433],
  [49, 157, 264, 322, 356, 433],
  [57, 168, 273, 318, 355, 435],
  [50, 159, 251, 307, 343, 420],
  [40, 145, 245, 301, 335, 414],
  [18, 103, 217, 290, 330, 414],
  [29, 127, 235, 298, 342, 429],
  [42, 141, 242, 291, 329, 424],
  [36, 138, 234, 286, 323, 421],
  [20, 117, 221, 280, 318, 405],
  [5, 75, 186, 264, 310, 399],
  [25, 118, 216, 272, 320, 418],
  [29, 106, 187, 255, 324, 408],
  [36, 128, 215, 271, 320, 401],
  [45, 155, 230, 275, 319, 397],
  [29, 117, 202, 264, 308, 386],
  [19, 87, 163, 249, 303, 378],
  [14, 80, 166, 248, 304, 381],
  [22, 97, 188, 263, 315, 395],
  [20, 85, 180, 261, 313, 395],
  [17, 77, 175, 268, 317, 393],
  [22, 95, 191, 268, 323, 391],
  [22, 89, 184, 267, 325, 392],
  [15, 92, 186, 260, 323, 387],
  [12, 88, 176, 250, 320, 382],
  [10, 77, 176, 251, 314, 376],
  [10, 70, 166, 241, 306, 368],
  [7, 60, 154, 235, 299, 361],
  [4, 56, 145, 217, 294, 357],
  [3, 42, 119, 206, 291, 350],
  [1, 37, 121, 211, 288, 342],
  [3, 47, 148, 235, 286, 338],
  [4, 52, 154, 229, 280, 335],
  [17, 83, 165, 225, 265, 320],
  [15, 68, 143, 196, 238, 284],
  [8, 56, 131, 186, 232, 273],
  [4, 41, 119, 179, 225, 269],
  [1, 38, 112, 177, 218, 268],
  [1, 30, 96, 171, 215, 272],
  [2, 35, 100, 175, 220, 276],
  [2, 37, 100, 174, 222, 279],
  [6, 52, 117, 176, 222, 278],
  [5, 50, 122, 184, 215, 267],
]

// One opaque mesh in the existing 192 m cell. The measured crossfall
// rejoins the graded ground under the field and at the toe of the bank.
const cx = 5856,
  cz = 2592
const smooth = T.MathUtils.smoothstep
const cuts = [0.76, 1.02, 1.34, 1.6, 1.9, 2.24, 2.49, 2.88, 3.3, 3.74, 4.3, 5, 6.2, 7.5, 9, 11]
let material: T.ShaderMaterial

function finish() {
  const day = habitat.uniforms.svDay.value
  const night = !day && new URLSearchParams(location.search).has('night')
  // A mipmapped, deterministic grain field avoids crawling speckles
  // while moving past the cut at a low angle.
  const rng = randomAt(1454579225)
  const grain = new T.DataTexture(
    Uint8Array.from({ length: 16384 }, () => rng() * 256),
    128,
    128,
    T.RedFormat,
  )
  grain.wrapS = grain.wrapT = T.RepeatWrapping
  grain.generateMipmaps = true
  grain.minFilter = T.LinearMipmapLinearFilter
  grain.magFilter = T.LinearFilter
  grain.needsUpdate = true
  return new T.ShaderMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    uniforms: {
      grain: { value: grain },
      light: { value: day ? 1 : night ? 0.28 : 0.64 },
      air: { value: new T.Color(day ? '#b7bbcb' : night ? '#625773' : '#ab8798') },
    },
    vertexShader: /* glsl */ `
      varying vec3 p, tint;
      void main() {
        p = position;
        tint = color;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 p, tint;
      uniform vec3 air;
      uniform float light;
      uniform sampler2D grain;
      float noiseAt(vec2 st) {
        return texture2D(grain,st/128.).r-.5;
      }
      void main() {
        float d=distance(p,cameraPosition-vec3(5856.,480.,2592.));
        vec3 c=tint;
        if(tint.r<0.) {
          // The bank carries distance from pavement, grass fraction and
          // mottling. Sediment runs along the slope, with a broken turf cap.
          vec3 n=normalize(cross(dFdx(p),dFdy(p)));
          float u=p.x*.81+p.z*.51;
          vec2 uv=vec2(u,p.y-.09*u);
          float fold=noiseAt(uv*vec2(.47,1.36));
          float drift=noiseAt(uv*vec2(1.83,.73));
          float flake=noiseAt(uv*vec2(5.,16.));
          float grit=noiseAt(uv*48.);
          float wash=noiseAt(uv*vec2(1.7,6.)+fold+.41*drift);
          float layer=noiseAt(uv*vec2(2.,23.)+drift*2.+fold*4.);
          float shade=clamp(.29+.38*tint.b+.39*fold+.26*drift+.43*wash+.26*layer,0.,1.);
          float dry=smoothstep(.14,.78,tint.g+.54*drift+.45*wash+.24*flake);
          vec3 earth=mix(vec3(.084,.052,.038),vec3(.41,.277,.183),shade);
          vec3 straw=mix(vec3(.22,.115,.035),vec3(.59,.393,.126),.26+.42*shade+.41*wash);
          // Wind-combed straw at the upper edge, with pale grains in
          // the ochre soil and occasional darker seams of fine material.
          float stems=noiseAt(uv*vec2(32.,5.)+drift);
          straw*=1.+.54*stems+.19*drift;
          earth*=1.-.34*smoothstep(.19,.39,layer-.45*wash);
          c=mix(earth,straw,dry);
          c*=.65+.53*max(0.,dot(n,vec3(.82,.48,-.31)))+.13*n.y;
          c*=.65+.35*smoothstep(.88,1.87,-tint.r);
          c*=1.+.58*grit+.32*flake+.36*layer;
        }
        c*=mix(vec3(.14,.195,.31),vec3(1.),light);
        gl_FragColor=vec4(mix(c,air,1.-exp(-d*d*.000006)),1.);
        #include <colorspace_fragment>
      }`,
  })
}

export function sierraDescent(batch: Batches, map: Terrain) {
  const start = (15344 - habitat.sections[0].s) / 4
  const random = randomAt(15480)
  const pos: number[] = [],
    colors: number[] = [],
    indices: number[] = []
  function vertex(x: number, y: number, z: number, r: number, g: number, b: number) {
    pos.push(x - cx, y - 480, z - cz)
    colors.push(r, g, b)
    return pos.length / 3 - 1
  }
  const length = (relief.length - 1) * 4
  function cross(m: number, off: number, side: number) {
    const i = Math.min(Math.floor(m / 4), relief.length - 2),
      t = m / 4 - i
    const a = habitat.sections[start + i],
      b = habitat.sections[start + i + 1]
    const nx = mix(a.nx, b.nx, t),
      nz = mix(a.nz, b.nz, t)
    const u = mix(a.x, b.x, t),
      v = mix(a.z, b.z, t),
      half = mix(a.half, b.half, t)
    const x = u + side * nx * (half + off),
      z = v + side * nz * (half + off)
    const h = map.height(x, z)
    if (side < 0) return { x, y: h, z }
    const datum = map.height(u + nx * (half - 0.6), v + nz * (half - 0.6))
    const k = offsets.findIndex((d) => d >= off)
    const f = (off - offsets[k - 1]) / (offsets[k] - offsets[k - 1])
    const row = (j: number) => mix(relief[j][k - 1], relief[j][k], f)
    const target = datum + mix(row(i), row(i + 1), t) * 0.01
    const fade = smooth(Math.min(m, length - m), 0, 14) * smooth(off, 0.76, 1.42) * (1 - smooth(off, 7.5, 11))
    // Decimetre-scale irregularities only between the measured profiles.
    const ripple = Math.sin(f * Math.PI) * (0.16 * Math.sin(m * 0.72 + off) + 0.078 * Math.sin(m * 2.6))
    return { x, y: mix(h - 0.18, target + ripple, fade), z }
  }
  for (let m = 0; m <= length; m++) {
    const turf = 3.6 + 0.59 * Math.sin(m * 0.25) + 0.26 * Math.sin(m * 0.68) + random() * 0.42
    for (let j = 0; j < cuts.length; j++) {
      const d = cuts[j],
        { x, y, z } = cross(m, d, 1)
      const k = vertex(x, y, z, -d, smooth(d, turf - 1, turf + 1), random())
      if (m && j) {
        const a = k - cuts.length
        indices.push(a - 1, k - 1, a, a, k - 1, k)
      }
    }
  }

  // Dry seed stems form irregular drifts along the lip and on the falling
  // shoulder. Keep their roots below the rendered slope even across folds.
  function bunch(m: number, d: number, side: number, size: number, green: boolean) {
    const { x, y, z } = cross(m, d, side)
    const h = Math.max(y, map.height(x, z))
    const count = green ? 19 : 9
    for (let j = 0; j < count; j++) {
      const t = random() * 6.283,
        w = (green ? 0.135 : 0.052) * size
      const dx = Math.cos(t),
        dz = Math.sin(t)
      const spread = size * (0.09 + random() * (green ? 0.51 : 0.22))
      const u = x + dx * spread,
        v = z + dz * spread
      const a = size * (0.27 + 0.37 * random())
      const k = vertex(u - dz * w, h - 0.54, v + dx * w, 0.047, 0.029, 0.009)
      vertex(u + dz * w, h - 0.54, v - dx * w, 0.081, 0.064, 0.027)
      const l = 0.67 + 0.46 * random()
      if (green) {
        vertex(u + 0.22 * dx, h + a * 0.85, v + 0.22 * dz, 0.067 * l, 0.09 * l, 0.034 * l)
        vertex(u + 0.14 * dx + dz * w, h + a, v + 0.14 * dz - dx * w, 0.185 * l, 0.18 * l, 0.061 * l)
        indices.push(k, k + 1, k + 3, k + 3, k + 2, k)
      } else {
        vertex(u + 0.39 * a * dx - 0.16 * a, h + a, v + 0.39 * a * dz, 0.81 * l, 0.52 * l, 0.146 * l)
        indices.push(k, k + 1, k + 2)
      }
    }
  }
  for (let m = 4; m < length - 4; m++) {
    const patch = 0.5 + 0.25 * Math.sin(m * 0.33) + 0.25 * Math.sin(m * 0.84)
    for (let b = 0; b < 11 * patch; ++b) {
      const side = random() < 0.65 ? 1 : -1
      const d = side > 0 ? 3.65 + random() * 4.1 : 1.7 + random() * 4.4
      bunch(m + random(), d, side, 0.41 + random() * 0.58, false)
    }
    // Keep the toe clear on the inside of the sharpest curve. Move
    // these short stems up onto the bank to preserve the 48 m sightline.
    if (patch > 0.56) {
      const toe = 1.13 + 1.4 * (1 - smooth(Math.abs(m - 111), 18, 32))
      for (let j = 0; j < 4; j++) bunch(m + random(), toe + random() * 0.5, 1, 0.27 + random() * 0.54, false)
    }
    // Grow low, spreading clumps only on the 5 m scrub proxy. No new
    // tree silhouettes above the descending outside of the turn.
    const d = 3 + random() * 6
    const { x, z } = cross(m, d, -1)
    if (habitat.at(x, z).scrub > 0.2 && map.closest(x, z).margin > 2.8) {
      for (let j = 0; j < 3; j++) bunch(m + random() * 1.4, d + random(), -1, 0.52 + random() * 0.62, true)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setIndex(indices)
  const mesh = new T.Mesh(geo, (material ??= finish()))
  mesh.position.set(cx, 480, cz)
  mesh.name = 'Sierra Road west descent'
  batch.attach(mesh)
  descentSky(batch, cx, cz)
}
