import * as T from 'three'
import type { Batches } from './batch'
import type { Terrain } from './map'
import type { Block } from './storefronts'
import { libraryBase, libraryXZ, libraryYaw } from './librarySite'

export type Point = [number, number]
export type V = [number, number, number]
export const vertex = ([x, z]: Point, y: number): V => [x, y, z]

// Paint light directly onto the facade and plaza in metres. The three
// pendants and the grazers need no dynamic lights or shadow passes.
const plaster = /* glsl */ `
  vec3 p = localPoint;
  float grain=fract(52.982*fract(dot(floor(p*94.),vec3(.06711,.00584,.03174))));
  outgoingLight *= .971+.058*grain;
  if(p.y<.21 && p.z>-12.5 && diffuseColor.r>diffuseColor.g) {
    vec2 cut = abs(fract(vec2(p.x/1.95,p.z/1.53)+.5)-.5);
    vec2 aa = max(fwidth(p.xz)*.62,vec2(.003));
    vec2 joint = 1.-smoothstep(vec2(.002),aa+.006,cut);
    outgoingLight*=1.-.25*max(joint.x,joint.y);
    float spot=exp(-length(vec2((p.x-28.)*.26,(p.z+8.8)*.49)));
    float pool=exp(-length(vec2(p.x*.212,(p.z+.15)*.642)));
    outgoingLight+=NIGHT*vec3(.31,.18,.065)*(spot+pool);
  }
  float x=abs(p.x+.11);
  if (p.z > -13.) {
    float wash = 0.;
    if(x<18.7){
      vec3 t=vec3(min(abs(x-2.74),x),p.y-3.2,p.z+1.94);
      wash=1.35/(1.+dot(t,t)*.72);
      wash+=.48*exp(-abs(p.y-4.94)*.93-abs(p.z+.5)*.82);
      vec3 q=vec3(x-14.18,p.y-3.27,p.z+.83);
      wash+=.79*exp(-length(q*vec3(.32,.43,.83)));
      wash+=.42*exp(-length(vec3(x-7.52,p.y-2.87,p.z+3.1)));
      float porch = (1.-smoothstep(4.56,4.91,x))*(1.-smoothstep(-2.95,-.85,p.z));
      outgoingLight*=1.-.34*porch*(1.-smoothstep(4.52,5.96,p.y));
    }
    if(p.x>18.){
      vec3 q=vec3(p.x-32.,p.y-3.,p.z+10.);
      wash+=1.17*exp(-length(q*vec3(.134,.29,.31)));
      wash+=.61*exp(-length(vec3((p.x-42.)*.51,p.y*.37,p.z*.56)));
      wash+=.39*exp(-length(vec3((p.x-68.)*.26,(p.y-8.)*.14,p.z*.26)));
    }
    outgoingLight += diffuseColor.rgb * vec3(1.,.71,.38)*wash*NIGHT;
  }
  outgoingLight *= .71 + .29*smoothstep(-.23,1.1,p.y);
`

// Opaque, two-sided glazing with directional sky colour, broken reflected
// treeline and soft vertical strips of light. No back rooms or extra pass.
const glazing = /* glsl */ `
  vec3 r=reflect(normalize(worldPoint-cameraPosition),normalize(faceNormalWorld));
  float t = r.y;
  float side = r.x*.71+r.z*.91;
  float h = .074+.027*sin(side*32.)+.029*sin(43.*r.z+12.*r.x);
  h+=.009*sin(123.*side)+.005*sin(210.*r.z)+.003*cos(452.*r.x);
  vec3 sky=mix(vec3(.86,.44,.323),vec3(.117,.14,.36),smoothstep(.05,.36,t));
  sky=mix(sky,vec3(.032,.046,.15),smoothstep(.3,.72,t));
  sky=mix(vec3(.35,.61,.81),sky,NIGHT);
  sky=mix(vec3(.023,.059,.074),sky,smoothstep(h-.004,h+.005,t));
  float l = localPoint.x*.77+localPoint.z*.48+r.x*.77;
  float rib = pow(.5+.5*cos(13.*l),6.);
  float bars=smoothstep(.91,.98,sin(l*5.3));
  vec3 tint=outgoingLight;
  tint *= .68+.19*sin(l*2.38)+.16*rib;
  if (localPoint.x>18. && localPoint.x<54. && localPoint.z>-14.) {
    float s=localPoint.y+.32*r.y;
    float glow=1.-smoothstep(.012,.039,abs(s-2.782+.026*sin(l*1.92)));
    tint+=NIGHT*vec3(.99,.67,.25)*glow*(.42+.42*bars);
    tint*=.59+.41*smoothstep(1.,1.15,s);
  }
  if (localPoint.x>54. && localPoint.z>-12.2 && localPoint.y>3.5) {
    float towerLight=exp(-length(vec2((localPoint.x-65.7)*.27,(localPoint.y-6.87)*.22)));
    float stripes=pow(.5+.5*cos(22.*l),8.);
    tint=mix(tint,vec3(.021,.079,.278)+tint*.21,smoothstep(6.,14.5,localPoint.y)*NIGHT);
    tint+=NIGHT*(vec3(.93,.69,.84)*towerLight+vec3(.18,.135,.254)*stripes);
  }
  tint += bars*vec3(.081,.086,.1);
  float edge=pow(1.-abs(dot(normalize(worldPoint-cameraPosition),normalize(faceNormalWorld))),3.);
  outgoingLight=mix(tint,sky,.59-.26*NIGHT+edge*.3);
`

export function libraryModel(batch: Batches, map: Terrain, block: Block) {
  const day = location.search.includes('daylight')
  const [east, south] = libraryXZ(0, 0)
  const add = batch.frame(east, libraryBase, south, libraryYaw)
  function surface(isGlass: boolean, paving = false) {
    const pos: number[] = [],
      colors: number[] = []
    const color = new T.Color()
    function put(v: V, c: string) {
      pos.push(...v)
      color.set(c)
      colors.push(color.r, color.g, color.b)
    }
    function tri(a: V, b: V, c: V, col: string) {
      put(a, col)
      put(b, col)
      put(c, col)
    }
    function quad(a: V, b: V, c: V, d: V, col: string, upper = col) {
      put(a, col)
      put(b, col)
      put(c, upper)
      put(c, upper)
      put(d, upper)
      put(a, col)
    }
    function panel(a: Point, b: Point, lo: number, hi: number, col: string, upper = col) {
      quad(vertex(a, lo), vertex(b, lo), vertex(b, hi), vertex(a, hi), col, upper)
    }
    function lid(ring: Point[], y: number, col: string) {
      for (const [a, b, c] of T.ShapeUtils.triangulateShape(
        ring.map(([x, z]) => new T.Vector2(x, z)),
        [],
      ))
        tri(vertex(ring[c], y), vertex(ring[b], y), vertex(ring[a], y), col)
    }
    function build() {
      const geometry = new T.BufferGeometry()
      geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
      geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
      geometry.computeVertexNormals()
      const options = { vertexColors: true, side: T.DoubleSide }
      const mat = isGlass ? new T.MeshBasicMaterial(options) : new T.MeshLambertMaterial(options)
      if (paving) {
        mat.polygonOffset = true
        mat.polygonOffsetFactor = -0.5
        mat.polygonOffsetUnits = -1
      }
      mat.customProgramCacheKey = () => 'milpitas-library-' + isGlass + '-' + day
      mat.onBeforeCompile = (shader) => {
        const vars =
          'varying vec3 localPoint;\n' + (isGlass ? 'varying vec3 worldPoint, faceNormalWorld;\n' : '')
        shader.vertexShader =
          vars +
          shader.vertexShader.replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\nlocalPoint=position;\n' +
              (isGlass
                ? 'worldPoint=(modelMatrix*vec4(position,1.)).xyz; faceNormalWorld=mat3(modelMatrix)*normal;'
                : ''),
          )
        shader.fragmentShader =
          vars +
          'const float NIGHT=' +
          (day ? '0.' : '1.') +
          ';\n' +
          shader.fragmentShader.replace(
            '#include <opaque_fragment>',
            (isGlass ? glazing : plaster) + '\n#include <opaque_fragment>',
          )
      }
      const mesh = new T.Mesh(geometry, mat)
      mesh.position.set(east, libraryBase, south)
      mesh.rotation.y = libraryYaw
      batch.attach(mesh)
    }
    return { panel, tri, quad, lid, build }
  }
  const stone = surface(false),
    glass = surface(true),
    paving = surface(false, true)
  const height = (x: number, z: number) => map.height(...libraryXZ(x, z)) - libraryBase
  function stop(x: number, z: number, w: number, d: number, yaw = 0) {
    const [u, v] = libraryXZ(x, z)
    block(u, v, w, d, libraryYaw + yaw)
  }
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: string,
    yaw = 0,
    lit = false,
  ) {
    add('box', x, y, z, w, h, d, c, yaw, lit)
  }
  function rod(a: V, b: V, r: number, c: string) {
    const point = ([x, y, z]: V) => {
      const [u, v] = libraryXZ(x, z)
      return [u, y + libraryBase, v]
    }
    batch.beam(point(a), point(b), r, c, 'box')
  }
  function edge(a: Point, b: Point) {
    const yaw = Math.atan2(a[1] - b[1], b[0] - a[0])
    const length = Math.hypot(b[0] - a[0], b[1] - a[1])
    const p = (t: number, d = 0): Point => [
      a[0] + (b[0] - a[0]) * t + d * Math.sin(yaw),
      a[1] + (b[1] - a[1]) * t + d * Math.cos(yaw),
    ]
    function bar(t: number, y: number, off: number, w: number, h: number, d: number, c: string, lit = false) {
      const [x, z] = p(t, off)
      box(x, y, z, w, h, d, c, yaw, lit)
    }
    return { p, bar, yaw, length }
  }
  function slab(ring: Point[], lo: number, hi: number, c: string, roof = c, blocking = false) {
    stone.lid(ring, hi, roof)
    if (lo > 0) stone.lid(ring, lo, c)
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length]
      stone.panel(a, b, lo, hi, c)
      if (blocking) {
        const e = edge(a, b)
        stop(...e.p(0.5), e.length, 0.14, e.yaw)
      }
    })
  }
  // A single antialiased texture per inscription, rasterized locally.
  function text(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    lines: string[],
    yaw = 0,
    light = false,
    serif = false,
  ) {
    const canvas = document.createElement('canvas')
    canvas.width = lines.length > 3 ? 96 : lines.length > 1 ? 512 : 1024
    canvas.height = Math.round((canvas.width * h) / w)
    const ctx = canvas.getContext('2d')!
    const line = canvas.height / lines.length
    ctx.textBaseline = 'middle'
    ctx.shadowBlur = line * 0.053
    ctx.shadowOffsetX = line * 0.046
    ctx.shadowOffsetY = line * 0.074
    ctx.shadowColor = light ? '#302337ed' : '#fee7b9ae'
    ctx.fillStyle = light ? '#fff1d1' : '#362d37'
    ctx.font =
      (serif ? '600 ' : 'bold ') +
      line * 0.81 +
      'px ' +
      (serif ? 'Georgia, serif' : 'Barlow, Arial, sans-serif')
    lines.forEach((label, j) => {
      const width = ctx.measureText(label).width
      const single = label.length === 1
      const step = single ? 0 : Math.max(0, (canvas.width * 0.97 - width) / (label.length - 1))
      ctx.save()
      ctx.translate(single ? (canvas.width - width) / 2 : canvas.width * 0.01, line * (j + 0.53))
      ctx.scale(Math.min(1, (canvas.width * 0.97) / width), 1)
      for (const ch of label) {
        ctx.fillText(ch, 0, 0)
        ctx.translate(ctx.measureText(ch).width + step, 0)
      }
      ctx.restore()
    })
    const tex = new T.CanvasTexture(canvas)
    tex.colorSpace = T.SRGBColorSpace
    tex.anisotropy = 4
    const mesh = new T.Mesh(
      new T.PlaneGeometry(w, h),
      new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }),
    )
    const [u, v] = libraryXZ(x, z)
    mesh.position.set(u, y + libraryBase, v)
    mesh.rotation.y = libraryYaw + yaw
    batch.attach(mesh)
  }
  return { stone, glass, paving, day, add, box, stop, height, rod, edge, slab, text, batch }
}
export type LibraryModel = ReturnType<typeof libraryModel>
