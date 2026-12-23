import * as T from 'three'
import type { Terrain } from './map'
import { habitat, mix, randomAt } from './sierraData'
import { cross, end, fenceLines, start } from './felter'
import { vehicleLight, type RoadLights } from './roadLighting'

const rows = [
  0.28, 0.49, 0.65, 0.91, 1.24, 1.56, 1.9, 2.33, 2.8, 3.3, 3.86, 4.42, 5, 5.68, 6.4, 7.5, 8.8, 10, 11,
]
type Point = { x: number; y: number; z: number }

// One buffer for the measured shoulders, dry channel, turf edges and fences.
// No change to elevation queries, lane geometry or the contact surface.
export function felterGeometry(map: Terrain) {
  const points: number[] = [],
    colors: number[] = [],
    idx: number[] = []
  const rand = randomAt(17759825)
  function vertex(x: number, y: number, z: number, r: number, g: number, b: number) {
    points.push(x, y, z)
    colors.push(r, g, b)
    return points.length / 3 - 1
  }
  function quad(a: number, b: number, c: number, d: number) {
    idx.push(a, b, c, c, b, d)
  }
  for (const side of [-1, 1]) {
    let previous = 0
    for (let s = start; s <= end; s++) {
      const sample = cross(map, s, side)
      // The four-metre survey chord can cut inside the actual lane on
      // tight bends. Set back the buried edge using the pavement query.
      const toe = sample(rows[0])
      const trim = Math.max(0, 0.43 - map.closest(toe.x, toe.z).margin)
      const row = points.length / 3
      for (let j = 0; j < rows.length; j++) {
        const d = rows[j] + trim * (1 - T.MathUtils.smoothstep(rows[j], 0.28, 1.9))
        const p = sample(d)
        // Keep the surveyed rows exact and break up the inclined faces
        // between them. Negative red encodes distance for the ground shader.
        const split = ![0.65, 1.9, 3.3, 5, 7.5, 11].includes(d)
        const rib = split ? Math.min(0.13, Math.max(0, p.y - p.base) * 0.19) * (rand() - 0.48) : 0
        const y = mix(p.base - 0.19, p.y + rib, T.MathUtils.smoothstep(rows[j], 0.28, 0.78))
        const i = vertex(p.x, y, p.z, -d, p.shoulder, p.bed)
        if (s > start && j > 0) quad(previous + j - 1, previous + j, i - 1, i)
      }
      previous = row
      // Small bunches near the lip, with a few longer seed stalks.
      if (s <= start || s >= end || rand() < 0.24) continue
      for (let j = 0; j < 3; j++) {
        const d = 1.1 + rand() ** 2 * 4.6
        const p = sample(d)
        if (p.bed > 0.24 || p.shoulder > 0.64) continue
        const dry = rand(),
          size = (0.16 + rand() * 0.24) * (1 - p.bed)
        for (let i = 0; i < 6; i++) {
          const a = rand() * 6.283,
            r = rand() * 0.19
          const x = p.x + Math.cos(a) * r,
            z = p.z + Math.sin(a) * r
          const y = Math.max(p.y, p.base),
            h = size * (0.63 + rand() * 0.62)
          const tipX = x - h * 0.32 + Math.cos(a) * 0.18,
            tipZ = z + Math.sin(a) * 0.17
          const k = vertex(x - 0.038, y - 0.23, z - 0.02, 0.075, 0.046, 0.018)
          vertex(x + 0.04, y - 0.23, z + 0.02, 0.12, 0.073, 0.023)
          vertex(tipX, y + h, tipZ, 0.36 + 0.48 * dry, 0.34 + 0.29 * dry, 0.097 + 0.13 * dry)
          idx.push(k, k + 1, k + 2)
        }
      }
    }
  }

  // Square-cut, weathered posts. Rails terminate inside the posts. The
  // closer, denser upper trace gets a third board and a paler finish.
  function timber(a: Point, b: Point, w: number, depth: number, tint: number) {
    const dir = new T.Vector3(b.x - a.x, b.y - a.y, b.z - a.z).normalize()
    const across = Math.abs(dir.y) > 0.99 ? new T.Vector3(1, 0, 0) : new T.Vector3(dir.z, 0, -dir.x).normalize()
    const up = new T.Vector3().crossVectors(dir, across)
    const k = points.length / 3
    for (const p of [a, b]) {
      for (let j = 0; j < 4; j++) {
        const u = (j === 0 || j === 3 ? -0.5 : 0.5) * w
        const v = (j < 2 ? -0.5 : 0.5) * depth
        const l = tint * (0.8 + 0.24 * rand()) * (Math.abs(dir.y) > 0.99 && p === a ? 0.32 : 1)
        vertex(
          p.x + u * across.x + v * up.x,
          p.y + v * up.y,
          p.z + u * across.z + v * up.z,
          l,
          l * 0.83,
          l * 0.6,
        )
      }
    }
    for (let j = 0; j < 4; j++) {
      const l = k + ((j + 1) % 4)
      quad(k + j, l, k + j + 4, l + 4)
    }
    quad(k + 4, k + 5, k + 7, k + 6)
    quad(k, k + 1, k + 3, k + 2)
  }
  for (const [run, path] of fenceLines(map).entries()) {
    let prev: Point | undefined
    const upper = run === 2
    const tint = upper ? 0.64 : 0.335
    for (const p of path) {
      const h = (upper ? 1.4 : 1.48) + (rand() - 0.5) * 0.08
      timber({ ...p, y: p.y - 0.36 }, { ...p, y: p.y + h }, 0.16, 0.16, tint * (0.86 + rand() * 0.19))
      if (prev) {
        for (const k of upper ? [0.42, 0.82, 1.22] : [0.63, 1.26]) {
          timber(
            { ...prev, y: prev.y + k },
            { ...p, y: p.y + k },
            0.076,
            upper ? 0.145 : 0.115,
            tint * (0.81 + 0.21 * rand()),
          )
        }
      }
      prev = p
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setIndex(idx)
  return geo
}

export function felterBanks(
  scene: T.Scene,
  map: Terrain,
  grain: T.Texture,
  lights: RoadLights,
  night: boolean,
) {
  let mesh: T.Mesh<T.BufferGeometry, T.ShaderMaterial> | undefined
  return (x: number, z: number) => {
    const near = x > 5400 && x < 6060 && z > -505 && z < 345
    if (!near) {
      if (mesh) {
        scene.remove(mesh)
        mesh.geometry.dispose()
        mesh.material.dispose()
        mesh = undefined
      }
      return
    }
    if (mesh) return
    const mat = new T.ShaderMaterial({
      side: T.DoubleSide,
      vertexColors: true,
      transparent: true,
      forceSinglePass: true,
      uniforms: {
        ...lights,
        ...habitat.uniforms,
        grain: { value: grain },
        night: { value: Number(night) },
        haze: { value: scene.fog?.color ?? new T.Color('#ad8993') },
      },
      vertexShader: /* glsl */ `
        varying vec3 p, tone;
        void main() {
          p=position;
          tone=color;
          gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 p, tone;
        uniform vec3 haze;
        uniform sampler2D grain, svShadows;
        uniform vec2 svCenter;
        uniform float night, svDay;
        ${vehicleLight}
        float grit(vec2 a) { return texture2D(grain,a/256.).r-.5; }
        void main() {
          float d=distance(p,cameraPosition);
          if(d>238.) discard;
          vec3 n=normalize(cross(dFdx(p),dFdy(p)));
          if(n.y<-.2) n=-n;
          vec2 sc=(p.xz-svCenter)/320.;
          float shade=texture2D(svShadows,sc+.5).r*(1.-smoothstep(.31,.485,length(sc)));
          vec3 c=tone;
          if(tone.r<0.) {
            vec2 q=vec2(p.x*.73-p.z*.61,p.y-.062*p.z);
            float wash=grit(p.xz*1.28);
            float split=grit(q*vec2(1.36,11.)+wash);
            float rock=grit(p.xz*4.2+p.y*5.3);
            float fleck=grit(p.xz*27.);
            float loam=clamp(.46+.5*wash+.38*split+.47*rock+.33*fleck,0.,1.);
            vec3 slate=mix(vec3(.12,.066,.042),vec3(.53,.33,.185),loam);
            vec3 turf=mix(vec3(.13,.097,.027),vec3(.61,.415,.139),loam);
            float cap=smoothstep(2.3,6.4,-tone.r+1.76*wash+rock);
            c=mix(slate,turf,cap*smoothstep(.52,.98,n.y));
            c=mix(c,vec3(.31,.231,.157)*(.52+loam+.51*fleck),tone.g);
            c=mix(c,vec3(.069,.05,.032)*(.71+loam+.44*rock),tone.b);
            c*=.84+.46*fleck+.24*rock+.32*split;
          } else {
            float grainLine=grit(vec2(p.x*.74+p.z*.49,p.y*39.));
            c*=.91+.26*grainLine+.095*grit(p.xz*21.);
          }
          float sun=clamp(dot(n,vec3(.81,.49,-.28)),0.,1.);
          c*=mix(vec3(.39,.405,.53),vec3(.63,.68,.75),svDay)+sun*vec3(.64,.51,.32);
          c*=mix(vec3(1.),vec3(.39,.44,.62),night);
          c*=mix(vec3(1.),vec3(.27,.34,.52),min(1.,shade));
          c=vehicleLight(c,p);
          gl_FragColor=vec4(mix(c,haze,1.-exp(-d*d*.000007)),1.-smoothstep(166.,238.,d));
          #include <colorspace_fragment>
        }`,
    })
    mesh = new T.Mesh(felterGeometry(map), mat)
    mesh.name = 'Felter pasture bends'
    mesh.renderOrder = -4
    scene.add(mesh)
  }
}
