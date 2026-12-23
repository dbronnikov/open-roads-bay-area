// Eroded soil and thin rock ledges over steep positive 3DEP cross-slopes.
// All strips terminate below the ground skin. Neither ground heights nor
// road polygons are written here. No roadside infrastructure is inferred.
import * as T from 'three'
import { start as felterStart, end as felterEnd } from './felter'
import { riseCut } from './riseSite'
import { hollowBank } from './calaverasHollow'
import { STRIDE, type Terrain } from './map.ts'
import { clearVerge, habitat, mix, randomAt, type Section } from './sierraData'

const bands = [0.8, 1.56, 2.1, 2.52, 2.93, 3.12, 3.65, 4.28, 4.6, 5.13, 5.97, 6.33, 7.6, 9.2, 10.6]
const relief = [0, 0.13, 0.35, 0.67, 0.62, 0.57, 0.95, 1.09, 0.89, 0.84, 0.99, 0.82, 0.49, 0.12, 0]
const dark = [0.58, 0.64, 0.69, 0.8, 1, 0.52, 0.76, 0.86, 1.16, 0.61, 0.83, 0.97, 0.98, 0.84, 0.78]

function bank(map: Terrain, sections: Section[]) {
  const vertices: number[] = [],
    colors: number[] = [],
    indices: number[] = []
  const row = bands.length
  // Adjacent cells can stop at the clearance envelope of a hairpin or
  // visitor feature. Check both neighbors before exposing a bank end.
  const active = new Map<number, boolean>()
  function allowed(index: number, side: number) {
    const key = index * 2 + side
    const known = active.get(key)
    if (known !== undefined) return known
    const a = habitat.sections[index],
      b = habitat.sections[index + 1]
    if (!a || !b || a.x < 1410) return false
    if (a.s >= felterStart && a.s < felterEnd) return false
    const left = a.side[side],
      right = b.side[side],
      sign = side * 2 - 1
    if (Math.max(left.cut, right.cut) < 0.29 || Math.max(left.pitch, right.pitch) < 0.16) return false
    for (let j = 0; j <= 4; j++) {
      const t = j * 0.25,
        dist = sign * (mix(a.half, b.half, t) + 5)
      const x = mix(a.x, b.x, t) + mix(a.nx, b.nx, t) * dist
      const z = mix(a.z, b.z, t) + mix(a.nz, b.nz, t) * dist
      if (clearVerge(x, z, 5) || map.closest(x, z).margin < 4) {
        active.set(key, false)
        return false
      }
    }
    active.set(key, true)
    return true
  }
  for (const a of sections) {
    const idx = (a.s - habitat.sections[0].s) / 4,
      b = habitat.sections[idx + 1]
    if (!b || a.x < 1410) continue
    for (let side = 0; side < 2; side++) {
      const left = a.side[side],
        right = b.side[side]
      if (!allowed(idx, side)) continue
      const startFree = !allowed(idx - 1, side),
        endFree = !allowed(idx + 1, side)
      const sign = side * 2 - 1
      // Four profiles per longitudinal four metres. The final profile is
      // identical to the adjacent segment's first, including across cells.
      const data: number[] = []
      for (let j = 0; j <= 4; j++) {
        const t = j * 0.25,
          s = a.s + j
        if (side === 0 && s > 500 && s < 676) {
          riseCut(map, data, s, Math.min(1, startFree ? 2 * t : 1, endFree ? 2 * (1 - t) : 1))
          continue
        }
        if (side === 0 && s > 1072 && s < 1232) {
          hollowBank(map, data, a, b, t, Math.min(1, startFree ? 2 * t : 1, endFree ? 2 * (1 - t) : 1))
          continue
        }
        const cx = mix(a.x, b.x, t),
          cz = mix(a.z, b.z, t)
        const nx = sign * mix(a.nx, b.nx, t),
          nz = sign * mix(a.nz, b.nz, t)
        const w = mix(a.half, b.half, t)
        const x = cx + nx * (w + 5),
          z = cz + nz * (w + 5)
        const field = habitat.at(x, z)
        const k = T.MathUtils.smoothstep(mix(left.cut, right.cut, t), 0.29, 0.91)
        const slope = T.MathUtils.smoothstep(mix(left.pitch, right.pitch, t), 0.16, 0.51)
        const trim = 1 - 0.62 * field.trees - 0.24 * field.scrub
        const random = randomAt(s * 2123 + side)
        const bite = 0.68 + 0.21 * Math.sin(0.49 * s) + 0.56 * random() + 0.19 * Math.sin(0.81 * s)
        const taper = Math.min(1, startFree ? 2 * t : 1, endFree ? 2 * (1 - t) : 1)
        const height = k * slope * trim * bite * taper
        const fold = 0.38 * Math.sin(0.31 * s) + 0.26 * Math.sin(0.128 * s) + 0.25 * random()
        const warmth = 0.13 * Math.sin(0.035 * s) + 0.19 * random()
        for (let m = 0; m < row; m++) {
          const dist = bands[m] + w + fold + random() * 0.13
          const u = cx + nx * dist,
            v = cz + nz * dist
          const h = map.height(u, v)
          const rise = relief[m] * height
          const shift = rise * (0.59 + random() * 0.24)
          const y = h - 0.25 + rise * (0.8 + random() * 0.21)
          const shade = dark[m] * (0.72 + 0.3 * random()) * (0.62 + 0.38 * trim)
          data.push(
            u - nx * shift,
            y,
            v - nz * shift,
            (0.285 + warmth * 0.26) * shade,
            (0.187 + warmth * 0.12) * shade,
            (0.131 + warmth * 0.08) * shade,
          )
        }
      }
      const start = vertices.length / 3
      for (let k = 0; k < data.length; k += 6) {
        vertices.push(data[k], data[k + 1], data[k + 2])
        colors.push(data[k + 3], data[k + 4], data[k + 5])
      }
      for (let j = 0; j < 4; j++)
        for (let m = 0; m < row - 1; m++) {
          const k = start + j * row + m
          indices.push(k, k + row, k + 1, k + 1, k + row, k + row + 1)
        }
    }
  }
  if (!indices.length) return
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setIndex(indices)
  return geo
}

export function scarps(scene: T.Scene, map: Terrain, mobile: boolean) {
  const reach = mobile ? 238 : 284
  // Keep complete neighboring strips resident beyond the last visible vertex.
  const buffer = reach + 44
  const active = new Map<number, T.Mesh | null>()
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    vertexColors: true,
    transparent: true,
    forceSinglePass: true,
    depthWrite: true,
    uniforms: {
      day: habitat.uniforms.svDay,
      reach: { value: reach },
      fullReach: { value: mobile ? 162 : 202 },
    },
    vertexShader: `
      varying vec3 rock,tone;
      void main(){
        rock=position;
        tone=color;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      uniform float day,fullReach,reach;
      varying vec3 rock,tone;
      float fleck(vec2 p){
        vec3 r=fract(p.xyx*vec3(.1031,.1199,.1378));
        r+=dot(r,r.yzx+33.33);
        return fract((r.x+r.y)*r.z);
      }
      void main(){
        vec3 n=normalize(cross(dFdx(rock),dFdy(rock)));
        float opacity=1.-smoothstep(fullReach,reach,distance(rock.xz,cameraPosition.xz));
        if(opacity<=0.) discard;
        float sun=clamp(dot(n,vec3(.81,.47,-.26)),0.,1.);
        float vein=sin(rock.x*1.6+rock.z*.78+sin(rock.y*1.66));
        float wave=rock.y*4.1+rock.x*.56-rock.z*.38+.70*vein;
        float rib=sin(wave+sin(rock.x*.69+rock.z*.8)+.4*sin(wave*1.92));
        float grit=fleck(floor((rock.xz+rock.y*vec2(.64,.37))*12.));
        float d=distance(rock,cameraPosition);
        vec3 hue=mix(vec3(.47,.45,.56),vec3(.69,.71,.79),day)+vec3(.81,.71,.53)*sun;
        float fissure=smoothstep(-.97,-.75,rib);
        float grain=mix(.84+grit*.29,1.,smoothstep(10.,39.,d));
        vec3 solid=tone*hue*grain*(.72+.21*fissure+.08*rib+.08*vein);
        gl_FragColor=vec4(mix(solid,vec3(.42,.30,.35),1.-exp(-d*d*.000006)),opacity);
        #include <colorspace_fragment>
      }`,
  })
  return (x: number, z: number) => {
    const alive = new Set<number>()
    for (let j = Math.floor((z - buffer) / 192); j <= Math.floor((z + buffer) / 192); j++) {
      for (let i = Math.floor((x - buffer) / 192); i <= Math.floor((x + buffer) / 192); i++) {
        const key = i + j * STRIDE
        const sections = habitat.bins.get(key)
        if (!sections) continue
        alive.add(key)
        if (active.has(key)) continue
        const geo = bank(map, sections)
        const mesh = geo ? new T.Mesh(geo, material) : null
        if (mesh) {
          mesh.name = 'Sierra cut bank'
          mesh.renderOrder = -3
          scene.add(mesh)
        }
        active.set(key, mesh)
      }
    }
    for (const [key, mesh] of active)
      if (!alive.has(key)) {
        if (mesh) {
          scene.remove(mesh)
          mesh.geometry.dispose()
        }
        active.delete(key)
      }
  }
}
