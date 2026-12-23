// Upper Berryessa Creek, south face of E Calaveras Blvd. USACE sheets C-303
// and C-307 A, fitted to Santa Clara 2020 3DEP tile 15509825. Local u follows
// the eastbound lanes, v runs upstream. Heights follow the game's graded road.
import * as T from 'three'
import { plant, type Props } from './streetscape/props'

const yaw = .288, c = Math.cos(yaw), s = Math.sin(yaw)
const x0 = -745.16, z0 = 209.72
const at = (u: number, v: number): [number, number] => [x0 + c*u + s*v, z0 - s*u + c*v]
const mix = T.MathUtils.lerp, ramp = T.MathUtils.smoothstep

// The stock cypress grows out of the inlet. Retire it after the existing
// district random draws, so no other verge planting moves.
export function inletTree(x: number, z: number) {
  const u = (x-x0)*c - (z-z0)*s, v = (z-z0)*c + (x-x0)*s
  return u > -2 && u < 14 && v > 8 && v < 12
}

type Vertex = [u: number, y: number, v: number, tint: number, gain?: number]

// Two indexed meshes. Fine wire integrates to a light screen at speed.
// Both materials take the ordinary daylight, night lighting and fog.
function finish(wire: boolean) {
  const mat = new T.MeshLambertMaterial({
    side: T.DoubleSide, vertexColors: true, transparent: wire, depthWrite: !wire,
  })
  mat.forceSinglePass = true
  mat.customProgramCacheKey = () => 'berryessa-inlet-' + wire
  mat.onBeforeCompile = shader => {
    const local = 'varying vec3 inlet;\n'
    shader.vertexShader = local + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n inlet = position;')
    shader.fragmentShader = local + shader.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\n' + (wire ? /* glsl */ `
        vec2 phase = (inlet.x + inlet.z + vec2(inlet.y,-inlet.y)) * 10.8;
        vec2 width = fwidth(phase);
        vec2 edge = abs(fract(phase) - .5);
        vec2 strand = 1. - smoothstep(vec2(.011), vec2(.043) + .48 * width, edge);
        vec2 coverage = mix(strand, vec2(.092), smoothstep(.12,.78,width));
        diffuseColor.a = min(.94, max(coverage.x,coverage.y) + .055);
      ` : /* glsl */ `
        vec2 p = inlet.xz + inlet.y * vec2(.47,.83);
        vec2 cell = floor(p * 44.);
        float dust = fract(52.982 * fract(dot(cell,vec2(.06711,.005837))));
        float fade = 1. - smoothstep(.012,.05,length(fwidth(p)));
        diffuseColor.rgb *= 1. + .53 * (dust-.5) * fade;
        float v = inlet.z;
        if (inlet.y < 6.75 && v > 12.4) {
          float x = inlet.x - 5.93 - .43*sin(v*.52) - .49*sin(v*.24);
          float ripple = sin(35.*v + sin(9.*x))*sin(18.*v-7.*x);
          float edge = abs(x) - .84 - .16*sin(v*.8) - .05*ripple;
          vec3 low = mix(vec3(.046,.083,.09),vec3(.216,.29,.39),.5+.28*ripple+.17*sin(14.*v));
          low *= .36+.64*smoothstep(12.6,17.,v);
          diffuseColor.rgb = mix(diffuseColor.rgb, low, 1.-smoothstep(-.072,.06,edge));
        }
        if (inlet.y > 7.1 && v < 11.54) {
          float gap = abs(fract((inlet.x+1.3)/2.92+.5)-.5);
          float aa = fwidth(inlet.x)/2.92;
          diffuseColor.rgb *= 1.-.43*(1.-smoothstep(.001,.005+.48*aa,gap))*.016/(aa+.016);
          diffuseColor.rgb *= 1.-.34*smoothstep(10.85,11.54,v)*(1.-smoothstep(7.3,7.9,abs(inlet.x-6.)));
        }
      `))
  }
  return mat
}
const aggregate = finish(false), mesh = finish(true)
function strips() {
  const positions: number[] = [], colors: number[] = [], index: number[] = []
  const color = new T.Color()
  function row(vertices: Vertex[], previous?: number) {
    const first = positions.length / 3
    for (const [u,y,v,tint,gain=1] of vertices) {
      positions.push(u,y,v)
      color.setHex(tint).multiplyScalar(gain)
      colors.push(color.r,color.g,color.b)
    }
    if (previous !== undefined) for (let i=1; i<vertices.length; ++i) {
      const a = previous+i, b = first+i
      index.push(a-1,b-1,a, a,b-1,b)
    }
    return first
  }
  function attach({batch}: Props, material: T.Material) {
    const g = new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    g.setIndex(index)
    g.computeVertexNormals()
    const shell = new T.Mesh(g, material)
    shell.position.set(x0,0,z0)
    shell.rotation.y = yaw
    shell.name = material === mesh ? 'Berryessa • chain link' : 'Berryessa • upstream transition'
    batch.attach(shell)
  }
  return {row,attach}
}

export function berryessaInlet(props: Props) {
  const {batch,map,block} = props
  const ground = (u: number,v: number) => map.height(...at(u,v))
  const add = batch.frame(x0,0,z0,yaw)
  const bed = strips(), fence = strips()
  let seed = 872143
  const rand = () => (seed = Math.imul(seed,1664525)+1013904223 >>> 0) / 4294967296

  // Only the two measured verge crowns and a small specimen behind the
  // western entry. Width, height and position are independent of species.
  plant(props,[...at(-16.45,9.62),5.93,3.72,'round'])
  plant(props,[...at(26.16,10.09),6.69,4.48,'round'])
  plant(props,[...at(-16.83,18.41),3.84,2.86,'round'])
  for (let j=0; j<6; j++) {
    const u = -10.1 + rand()*.54, v = 14.5 + j*1.08
    const [x,z] = at(u,v)
    batch.shape('shrub0',x,map.height(x,z)-.13,z,1.32,1.3+rand()*.74,1.47,'#b9c589',j)
  }

  // Retain the sloping native terrain inside the mouth. The two outer
  // barrels are partly buried by the rounded banks of the 2 m game grid.
  const face = 13.16, crown = 8.82
  add('box',6,7.01,face-.58,14.3,2.61,.12,'#232330')
  add('box',6,8.16,face-.38,14.3,.13,.75,'#625963')
  for (let j=0; j<=4; j++) {
    const u = -1.04 + j*3.52
    add('box',u,7,face-.37,j===0 || j===4 ? .35 : .19,2.65,.82,'#948982')
    add('box',u,8.18,face-.34,.42,.2,.77,'#706a69')
  }
  add('box',6,8.46,12.43,14.58,.5,1.56,'#b4aca3')
  add('box',6,8.76,12.41,14.78,.12,1.67,'#d6cbba')
  // Approach rises from the sidewalk to a cast sill, with a recessed
  // shadow line and expansion joints across the segmented coping.
  const sill = (u: number) => 8.12 + .0064*(u-6)**2
  let last: number | undefined
  for (let i=0; i<=40; ++i) {
    const u = -1.3 + i*.365
    last = bed.row([[u,sill(u)-.09,11.56,0x615964],[u,8.64,11.56,0xb9aea6],
      [u,8.67,11.56,0x73696a],[u,8.68,11.55,0xbcb3aa]],last)
    if (i%8===0 && i>0 && i<40) add('box',u,8.41,11.55,.019,.52,.03,'#786e70')
  }
  // Continuous concrete over the irregular game grade. Both entry aprons
  // share the exact shoulder and rear edge of the walk.
  const rear = (u: number) => {
    const side = Math.sign(u-6), gap = Math.abs(u-6)-7.3
    if (gap <= 0) return sill(u)
    return mix(sill(6+side*7.3),Math.max(sill(13.3),ground(u,11.56)+.1),ramp(gap,0,2.2))
  }
  let walk: number | undefined
  for (let i=-14; i<=54; ++i) {
    const u = i<0 ? -1.3+i*7.2/14 : i>40 ? 13.3+(i-40)*11/14 : -1.3+i*.365
    const sink = i===-14 || i===54 ? .21 : 0
    const sidewalk: Vertex[] = [[u,ground(u,7.02)-.084,7.02,0x6d696c],
      [u,ground(u,7.42)+.08-sink,7.42,0xb6b0af],
      [u,mix(ground(u,7.42)+.08,rear(u),.46)-sink,9.31,0xaba6a6],
      [u,rear(u)-sink,11.56,0x918b88]]
    walk = bed.row(sidewalk,walk)
  }

  // Two gravel access strips, a broad equipment pad on the east, and
  // flared wingwalls. Match the concrete to the curved game banks.
  for (const side of [-1,1]) {
    let road: number | undefined, wall: number | undefined
    for (let j=0; j<=50; j++) {
      const v = 11.56+j*.8
      const bank = side<0 ? -1.3-5.58*ramp(v,13,29) : 13.3+6.86*ramp(v,13,28)
      const outer = side<0 ? -8.5-3.12*ramp(v,17,29) : 24.3+1.4*ramp(v,22,31)
      const grade = (u: number) => {
        if (!j) return rear(u)
        const rim = mix(sill(13.3),9.19,ramp(v,11,18))
        const h = Math.max(ground(u,v)+.067,rim-.033*Math.abs(u-bank))
        return mix(h,ground(u,v)-.22,ramp(v,44,51))
      }
      const draw: Vertex[] = []
      for(let i=0; i<=14; i++) {
        const u = mix(bank,outer,i/14)
        const tint = i===0 || i===14 ? 0x756a59 : 0x9e9185
        const contact = v>17 && v<18 ? .7 : 1
        draw.push([u,grade(u)-(i===14 ? .21 : 0),v,tint,contact*(.81+rand()*.25)])
      }
      road = bed.row(draw,road)
      if (v>28.8) continue
      const top = mix(crown,9.3,ramp(v,12,18)), inner = bank-.28*side
      const low = mix(top,7.32,ramp(v,17,28))
      wall = bed.row([[inner,ground(inner,v)-.74,v,0x635952],
        [inner,low,v,0xaca6a1],[bank,low+.02,v,0xddd4c5],
        [bank+.1*side,grade(bank)-.24,v,0x83766e]],wall)
    }
  }
  // The terrain already carries the surveyed depression. Drape the bed
  // over it, preserving the existing rise upstream. The narrow wet thread
  // and scattered clumps are illustrative, not a flow measurement.
  let reach: number | undefined
  for(let j=0; j<=63; j++) {
    const v = face - .67 + j*.62, end = ramp(v,46,51)
    const mid = 5.93+.43*Math.sin(v*.52)+.49*Math.sin(v*.24)
    const west = -1.34-5.89*ramp(v,13,29), east = 13.34+7.2*ramp(v,13,28)
    const row: Vertex[] = []
    for(let i=-18; i<=18; i++) {
      const u = mix(west,east,(i+18)/36)
      const d = Math.abs(u-mid)
      const wet = d < 1.07
      const shade = mix(.34,1,ramp(v,13,17))
      const tone = d<1.42 ? 0x514c43 : Math.abs(i)>10 ?
        (v<24+rand()*2 ? 0x9d9388 : 0x98845b) : 0x807849
      const h = ground(u,v) + (wet ? .103 : .072+rand()*.068) - end*.31
      row.push([u,h,v,tone,shade*(.7+rand()*.57)])
      if(!wet && d>1.45 && v>18 && v<45 && Math.abs(i)<15 && rand()<.071) {
        // Small, irregular tufts along the lower slopes.
        for (let k=0;k<4;k++) {
          const x = u+rand()*.44, z = v+rand()*.27, y = ground(x,z)
          const tip = y+.31+rand()*.46, lean = rand()*.38-.19
          bed.row([[x+lean,tip,z,0xb6a959],[x+lean+.01,tip,z,0xa49657]],
            bed.row([[x-.09,y,z-.04,0x525636],[x+.12,y,z+.08,0x60623b]]))
        }
      }
    }
    reach = bed.row(row,reach)
  }

  // C-303 black vinyl double leaves with X braces and separate hinge
  // posts. The pedestrian gap is on the west, too narrow for a car.
  const black = '#34343c', edge = '#555563'
  const point = (u: number,v: number,y: number) => {
    const [x,z] = at(u,v)
    return [x,y,z]
  }
  const post = (u: number,v: number,y: number,d: number) => {
    add('cylinder',u,y+.72,v,d,2.19,d,black)
    add('cylinder',u,y+1.83,v,d*1.26,.052,d*1.26,edge)
  }
  const panel = (u: number,v: number,y: number,b: number,d: number,h: number,gate=false) => {
    const n = gate ? 2 : Math.ceil(Math.hypot(b-u,d-v)/3.04)
    const uv = (i: number) => [mix(u,b,i/n),mix(v,d,i/n),mix(y,h,i/n)] as const
    for(let i=0;i<=n;i++) {
      const [x,z,a] = uv(i)
      if(!gate || i!==1) post(x,z,a,gate ? .142 : .07)
      if(i===n) break
      const [X,Z,A] = uv(i+1)
      for(const lift of [.12,1.78]) batch.beam(point(x,z,a+lift),point(X,Z,A+lift),lift>1 ? .065 : .04,black)
      fence.row([[X,A+.12,Z,0x272934],[X,A+1.78,Z,0x353947]],
        fence.row([[x,a+.12,z,0x272934],[x,a+1.78,z,0x353947]]))
      if(gate) {
        for(const lift of [.14,1.76]) batch.beam(point(x,z,a+lift),point(X,Z,A+1.9-lift),.039,edge)
        for(const e of [x+.068,X-.068]) add('cylinder',e,a+.95,z,.058,1.7,.058,black)
        for(const lift of [.32,1.58]) add('cylinder',i===0?u:b,y+lift,z,.18,.089,.18,'#807976')
      }
    }
    const [mx,mz] = at((u+b)/2,(v+d)/2)
    block(mx,mz,Math.hypot(b-u,d-v)+.08,gate ? .17 : .12,yaw-Math.atan2(d-v,b-u))
    if(gate) add('box',(u+b)/2,y+.94,v,.32,.18,.1,'#655f5b')
  }
  panel(-1.23,12.04,crown,13.23,12.04,crown)
  for(const side of [-1,1]) {
    const west = side<0, inner = west?-2.88:17.56
    const outer = inner+side*(west?4.27:5.49)
    const v = 17.62, y = 9.34
    panel(6+side*7.23,12.04,crown,inner,v,y)
    panel(Math.min(inner,outer),v,y,Math.max(inner,outer),v,y,true)
    const end = west?outer-1.08:outer
    panel(end,v,y,west?-8.62:24.61,21.25,y)
  }
  // Keep the maintenance access outside the playable street even if a
  // vehicle approaches from the far side of the roadside planting.
  block(...at(6.3,27),30.4,11,yaw)
  bed.attach(props,aggregate)
  fence.attach(props,mesh)
}
