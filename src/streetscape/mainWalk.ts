import * as T from 'three'
import { libraryXZ, libraryYaw } from '../librarySite'
import type { Props } from './props'
import { assets } from '../survey'
import { onNorthMain } from './mainLights'
import { palms } from './mainPalms'

// Cross sections [south, curb, back, curb rise] in the library survey frame.
// Interpolate between returns, leaving the asphalt and access flares open.
// Concrete paths follow 798981802/4/6/7 and 1447883990. Curb offsets fit the
// v15 carriageways, which differ from the lidar by up to several metres.
type Section = [number, number, number, number?]
type Strip = { sections: Section[]; island?: boolean }

const library: Strip[] = [
  // West then east, approaching Weller. Stop at the side-road crossings.
  {
    sections: [
      [-107, 11.9, 15.2, 0.05],
      [-100, 14.64, 19.1],
      [-92, 17.63, 23.1],
      [-84, 19.6, 24.2],
      [-80.6, 20.46, 25.7],
      [-79.25, 20.77, 26.6, 0.035],
      [-77.15, 21.23, 28, 0.035],
      [-75.9, 21.5, 29.75],
      [-74, 22.23, 30.7],
      [-72.9, 23.14, 30.9],
      [-72, 24.55, 30.96],
      [-71.7, 26.03, 31, 0.045],
    ],
  },
  {
    sections: [
      [-107, -3.1, -6.7, 0.05],
      [-97, 0.98, -3.8],
      [-89, 4.14, -0.6],
      [-81, 6.08, 1.68],
      [-79.25, 6.52, 2.36, 0.035],
      [-77.15, 7.01, 2.9, 0.035],
      [-75.9, 7.25, 3.02],
      [-74, 7.11, 2.6],
      [-72.9, 6.74, 2.46],
      [-71.7, 5.83, 2.4],
      [-71.1, 4.8, 2.32, 0.045],
    ],
  },
  {
    sections: [
      [-60.7, 6.45, 3.9, 0.04],
      [-59.6, 8.47, 4.06],
      [-58, 9.89, 4.44],
      [-56.4, 10.58, 4.84],
      [-54.88, 10.91, 5.06],
      [-53.55, 10.94, 5.23, 0.035],
    ],
  },
  // West walk. The midblock crossing runs just north of the parking access.
  {
    sections: [
      [-56.3, 28.4, 32.53, 0.045],
      [-55.8, 27.26, 32.54],
      [-54.68, 26.26, 32.56, 0.035],
      [-52.72, 25.72, 32.53, 0.035],
      [-51.4, 25.64, 32.28],
      [-47, 25.76, 31.48],
      [-35, 26.3, 31.42],
      [-22, 26.4, 31.62],
      [12, 26.37, 31.92],
      [16, 26.23, 31.89],
      [17.36, 25.91, 31.88, 0.03],
      [19.42, 25.91, 31.87, 0.03],
      [20.36, 26.15, 31.88],
      [21.26, 26.66, 31.91],
      [21.87, 27.66, 31.94, 0.079],
      [22.06, 28.94, 31.94, 0.036],
    ],
  },
  {
    sections: [
      [33.18, 28.68, 32.01, 0.036],
      [33.48, 27.09, 32.04, 0.085],
      [34.2, 26.2, 32.04],
      [35.26, 25.94, 32.06],
      [52, 26, 31.77],
      [58, 26.06, 31.63],
      [61, 26.94, 31.6],
      [69.8, 27.24, 31.6],
      [71.15, 27.3, 31.76, 0.035],
      [73.15, 27.41, 32.08, 0.035],
      [74.56, 27.51, 32.59],
      [76.4, 27.86, 33.05],
      [77.85, 28.66, 33.31],
      [78.65, 29.79, 33.49, 0.089],
      [78.95, 31.06, 33.54, 0.037],
    ],
  },
  // East landing between the library model and the open garage drive.
  {
    sections: [
      [71.04, 11.83, 6.25, 0.034],
      [73.05, 11.88, 6.28, 0.034],
      [74.3, 11.58, 6.36],
      [75.65, 10.89, 6.51],
      [76.6, 9.28, 6.62, 0.04],
    ],
  },
  {
    island: true,
    sections: [
      [-33.25, 18.91, 19.38],
      [-32.68, 18.35, 19.88],
      [-30.83, 17.9, 20.19],
      [-28.66, 17.61, 20.23],
      [-15, 17.57, 20.23],
      [12.8, 17.65, 20.23],
      [15.5, 17.77, 20.22],
      [16.25, 18.03, 20.04],
      [16.76, 18.55, 19.55],
      [16.84, 18.82, 19.28],
    ],
  },
]

const south: Strip[] = [
  {
    sections: [
      [92, 30.85, 33.38, 0.037],
      [92.48, 29.65, 33.39, 0.065],
      [93.18, 28.86, 33.41],
      [94.38, 28.24, 33.43],
      [96, 28.02, 33.42],
      [109.84, 28.41, 33.34],
      [113.1, 28.12, 33.94],
      [118.36, 26.89, 34.44],
      [125.6, 26.62, 34.29],
      [136, 26.27, 34.24],
      [139.44, 26.15, 33.94],
      [142, 26.05, 32.74, 0.054],
    ],
  },
  {
    sections: [
      [88.05, 9.01, 5.23, 0.04],
      [89.16, 10.89, 5.33],
      [90.56, 11.76, 5.55],
      [92, 12.03, 5.68],
      [111, 12.07, 5.93],
      [117.1, 12.61, 5.92],
      [123.2, 12.58, 5.94],
      [142, 12.12, 6.71, 0.054],
    ],
  },
  {
    island: true,
    sections: [
      [93.4, 18.72, 19.18],
      [93.62, 18.13, 19.72],
      [94.24, 17.85, 20.15],
      [95.1, 17.73, 20.28],
      [108.76, 17.79, 20.46],
      [109.99, 18, 20.34],
      [110.65, 18.32, 20.07],
      [111.15, 18.75, 19.68],
      [111.34, 18.99, 19.42],
    ],
  },
]

// Retire only seeded trunks rooted in the new strips. Leave the parcel
// models, other verges and the generator's sequence of random draws intact.
const [east, southOrigin] = libraryXZ(0, 0)
const c = Math.cos(libraryYaw),
  s = Math.sin(libraryYaw)
const lampPoints = assets.lights
  .filter(([id]) => onNorthMain(id))
  .map(([, x, z]) => [(x - east) * c - (z - southOrigin) * s, (x - east) * s + (z - southOrigin) * c])
export function onMainWalk(x: number, z: number) {
  if (x < -2078 || x > -2010 || z < 198 || z > 451) return false
  const u = (x - east) * c - (z - southOrigin) * s
  const v = (x - east) * s + (z - southOrigin) * c
  for (const { sections } of u < 85 ? library : south) {
    if (u < sections[0][0] || u > sections.at(-1)![0]) continue
    for (let i = 1; i < sections.length; i++) {
      const [a, l, r] = sections[i - 1],
        [b, p, q] = sections[i]
      if (u > b) continue
      const t = (u - a) / (b - a)
      if ((v - l - (p - l) * t) * (v - r - (q - r) * t) <= 0) return true
      break
    }
  }
  return false
}

// Shared shader program across both streamed walk meshes. Metre-space grooves and transverse
// aggregate bands fade below a pixel. No texture requests or per-frame loops.
function material() {
  const m = new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true })
  m.customProgramCacheKey = () => 'north-main-concrete'
  m.onBeforeCompile = (shader) => {
    const vary = 'varying vec3 slab;\n'
    shader.vertexShader =
      vary +
      'attribute vec3 paving;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nslab = paving;')
    shader.fragmentShader =
      vary +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      vec2 p=slab.xy;
      vec2 f=max(fwidth(p),vec2(.002));
      vec2 k=fract(floor(p*54.)*vec2(.1031,.11369));
      float grain=slab.z>.5 ? fract(31.*dot(k,k.yx+.197))-.5 : 0.;
      vec2 cell=vec2(1.52,1.36);
      vec2 joint=abs(fract(p/cell+.5)-.5)*cell;
      vec2 seam=1.-smoothstep(.006-f,.012+f,joint);
      float edge=max(seam.x,seam.y);
      float fade=1.-smoothstep(.08,.47,max(f.x,f.y));
      vec3 c=diffuseColor.rgb;
      if(slab.z>.5){
        float band=1.-smoothstep(.21-f.x,.21+f.x,abs(mod(p.x+4.56,9.12)-4.56));
        float shade=fract(dot(floor(p/cell),vec2(.187,.394)));
        c*=mix(vec3(.912),vec3(.795,.631,.487),band);
        c*=1.+(shade-.5)*.082;
        if(slab.z>1.5){
          vec2 dots=(fract(p*16.)-.5)*2.;
          c*=1.+.23*(1.-smoothstep(.24,.43,length(dots)))*fade;
        }
      }
      diffuseColor.rgb=c*(1.+.145*grain*fade-.49*edge*fade);
    `,
      )
  }
  return m
}

type Vertex = [number, number, number]
export function walkway({ map, batch }: Props, lower: boolean, wells: number[][]) {
  const base = lower ? 114 : 0
  const pos: number[] = [],
    tile: number[] = [],
    rgb: number[] = []
  const offsets = [...wells, ...palms, ...(lower ? [[97.98, 10.23]] : [[39.67, 30.82]])]
  const day = location.search.includes('daylight')
  const lamps = lampPoints.filter(([u]) => lower ? u > 85 : u < 85)
  const hue = new T.Color()
  function quad(a: Vertex, b: Vertex, c: Vertex, d: Vertex, col: number, kind = 0) {
    for (const [u, v, y] of [a, b, c, a, c, d]) {
      pos.push(u - base, y, v)
      tile.push(u, v, kind)
      hue.setHex(col)
      for (const [x, z] of offsets) {
        const r = (x - u) ** 2 + (z - v) ** 2
        if (r < 13) hue.multiplyScalar(0.26 + 0.74 * Math.min(1, r / 13))
      }
      if (!day)
        for (const [x, z] of lamps) {
          const r = (x - u) ** 2 + (z - v) ** 2
          if (r > 35) continue
          const warm = (1 - r / 35) ** 2 * 1.88
          hue.r += 0.33 * warm
          hue.g += 0.15 * warm
          hue.b += 0.043 * warm
        }
      rgb.push(hue.r, hue.g, hue.b)
    }
  }

  for (const { sections, island } of lower ? south : library) {
    const section = ([u, near, far, rise = 0.147]: Section) => {
      const side = Math.sign(far - near)
      const width = Math.abs(far - near)
      const edge = Math.min(0.195, width * 0.24)
      function point(d: number, h: number): Vertex {
        const v = near + side * d
        return [u, v, h + map.height(...libraryXZ(u, v))]
      }
      const p = [point(0, -0.08), point(0, rise - 0.025), point(0.032, rise), point(edge, rise)]
      const surface = island ? 0.147 : rise
      p.push(
        point(edge + 0.23 * (width - 2 * edge), surface),
        point(width * 0.5, 0.147),
        point(width * 0.75, 0.147),
      )
      if (island)
        p.push(
          point(width - edge, 0.147),
          point(width - 0.032, 0.147),
          point(width, 0.122),
          point(width, -0.08),
        )
      else p.push(point(width, 0.147), point(width, -0.08))
      return p
    }
    const face = 0x978e8a,
      bullnose = 0xd8cdba,
      top = island ? 0xb4a699 : 0xc2bdb3
    const cols = island
      ? [face, bullnose, bullnose, top, top, top, top, bullnose, bullnose, face]
      : [face, bullnose, bullnose, top, top, top, top, face]
    let prev = section(sections[0])
    for (let k = 1; k < sections.length; ++k) {
      const [x, a, b, h = 0.147] = sections[k - 1],
        [y, c, d, j = 0.147] = sections[k]
      const count = Math.ceil(Math.max(y - x, Math.abs(c - a), Math.abs(d - b)) / 1.04)
      for (let i = 1; i <= count; i++) {
        const t = i / count,
          u = x + (y - x) * t
        const next = section([u, a + (c - a) * t, b + (d - b) * t, h + (j - h) * t])
        const warning = h <= 0.035 && j <= 0.035
        for (let n = 0; n < cols.length; n++) {
          const stud = n === 3 && warning
          quad(
            prev[n],
            prev[n + 1],
            next[n + 1],
            next[n],
            stud ? 0xd8a641 : cols[n],
            stud ? 2 : n >= 3 && n <= 6 ? 1 : 0,
          )
        }
        prev = next
      }
    }
    for (const end of [section(sections[0]), prev]) {
      const bottom = ([x, z]: Vertex): Vertex => [x, z, map.height(...libraryXZ(x, z)) - 0.08]
      for (let n = 1; n < end.length - 2; n++)
        quad(bottom(end[n]), end[n], end[n + 1], bottom(end[n + 1]), face)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('paving', new T.Float32BufferAttribute(tile, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  geo.computeVertexNormals()
  const mat = material()
  const mesh = new T.Mesh(geo, mat)
  const [x, z] = libraryXZ(base, 0)
  mesh.position.set(x, 0, z)
  mesh.rotation.y = libraryYaw
  mesh.userData.release = () => mat.dispose()
  batch.attach(mesh)
}
