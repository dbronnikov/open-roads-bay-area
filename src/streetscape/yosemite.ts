import * as T from 'three'
import { STRIDE, bucket } from '../map'
import type { Props } from './props'
import { palmPart } from './ashlandPalm'
import { treePart } from './crowns'
import { axis, duplicates, north, south, trees } from './yosemitePlan'

// Retire matched v18 stems only, including procedural trees in the walk.
// The original block still participates in placement until the last lamp.
export function yosemiteDuplicate(x: number, z: number) {
  return x > 729 && x < 1775 && Math.abs(z + x * .28 - 939) < 24 &&
    duplicates.some(([a, b]) => Math.abs(a - x) < .012 && Math.abs(b - z) < .012)
}

// Two shared open, tapered crowns for the sweetgum rows. Model a single
// leader with high pruned forks, ascending sprays and late-season copper tips.
function sweetgum({ batch }: Props, copper: boolean) {
  const name = copper ? 'yosemite-copper' : 'yosemite-gum'
  if (batch.parts.has(name)) return name
  const V = T.Vector3, points: number[] = [], rgb: number[] = []
  const radial = (a: number, r: number, y: number) => new V(Math.cos(a) * r, y, Math.sin(a) * r)
  const vertex = (p: T.Vector3, c: T.Color, gain: number) => {
    points.push(p.x, p.y, p.z)
    rgb.push(c.r * gain, c.g * gain, c.b * gain)
  }
  const bark = new T.Color(0x846b5d)
  function branch(a: T.Vector3, b: T.Vector3, r: number, s: number, sides = 4) {
    const axis = b.clone().sub(a).normalize()
    const u = new V(0, 0, 1).cross(axis).normalize(), v = axis.clone().cross(u)
    const ring = (i: number) => {
      const angle = i * Math.PI * 2 / sides
      const d = u.clone().multiplyScalar(Math.cos(angle)).addScaledVector(v, Math.sin(angle))
      return [a.clone().addScaledVector(d,r), b.clone().addScaledVector(d,s)]
    }
    for (let i = 0; i < sides; i++) {
      const [p,q] = ring(i), [t,w] = ring(i+1), gain = .72 + .19*Math.sin(i*11)
      vertex(p,bark,gain*.57); vertex(t,bark,gain*.57); vertex(w,bark,gain)
      vertex(w,bark,gain); vertex(q,bark,gain); vertex(p,bark,gain*.57)
    }
  }
  const ico = new T.IcosahedronGeometry(1, 0)
  const low = new T.Color(0x303854), mid = new T.Color(copper ? 0xb95037 : 0x396e4b)
  const sun = new T.Color(copper ? 0xf7b047 : 0xb6b85f)
  function spray(center: T.Vector3, size: number, a: number) {
    const spin = new T.Euler(.3*Math.sin(a),a,.36*Math.cos(a))
    const tint = mid.clone().lerp(sun,.46 + .36*Math.cos(a*4))
    for (let i = 0; i < ico.attributes.position.count; i++) {
      const p = new V().fromBufferAttribute(ico.attributes.position, i).applyEuler(spin)
      const c = low.clone().lerp(tint, .55 + p.y*.44)
      p.multiplyScalar(size*(1 + .13*Math.sin(13*p.z + a)))
      p.y *= .79
      vertex(p.add(center), c, .45 + .62*center.y)
    }
  }
  const foot = new V(0,.054,0), fork = new V(.015,.255,-.01), top = new V(-.015,.8,.016)
  branch(new V(),foot,.043,.024,8)
  branch(foot,fork,.024,.019,8)
  branch(fork,top,.019,.006,6)
  for (let i = 0; i < 10; i++) {
    const a = i*(copper ? 2.4 : 2.19), t = i/10, r = .306 - (copper ? .14 : .215)*t*t, y = .477 + .36*t + .04*Math.cos(9*a)
    const elbow = radial(a+.31,r*.54,y*.75), end = radial(a,r,y)
    branch(fork.clone().lerp(top,t*.87),elbow,.013,.008)
    branch(elbow,end,.008,.003)
    spray(end,.201-.047*t,a)
    const leaf = mid.clone().lerp(sun,t)
    for (let j=0; j<6; ++j) {
      const d = a + j*2.4, tip = end.clone().add(radial(d,.16,.053*Math.sin(d*5)))
      vertex(tip.clone().add(radial(d-1.5,.034,-.034)),mid,.7)
      vertex(tip.clone().add(radial(d+1.7,.02,-.017)),leaf,1)
      vertex(tip.add(radial(d+.33,.058,.029)),leaf,.96)
    }
    spray(end.clone().add(radial(a+1.7,.137,.051*Math.sin(i*8))),.12,a+2)
  }
  spray(new V(0,.855,0),.196,1.4)
  spray(new V(0,.62,0),.248,2.9)
  ico.dispose()
  const g = new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(points,3))
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  g.computeVertexNormals()
  batch.parts.set(name, {geo:g, mat:batch.parts.get('oak0')!.mat})
  return name
}

// Metre-scale scoring on the walk and the gutter, fading at a grazing angle.
// City drawings 410 & 427. No light uniforms, separate textures or depth pass.
const slab = new T.MeshLambertMaterial({vertexColors:true, side:T.DoubleSide})
slab.onBeforeCompile = shader => {
  shader.vertexShader = 'varying vec2 ys;\n' + shader.vertexShader.replace(
    '#include <begin_vertex>', '#include <begin_vertex>\nys=uv;')
  shader.fragmentShader = 'varying vec2 ys;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
    #include <color_fragment>
    float scale = max(.001,fwidth(ys.x));
    float joint = ys.y>2.09 ? 1.2192 : 3.6576;
    float gap = abs(fract(ys.x/joint+.5)-.5)*joint;
    float grain = fract(52.982*fract(dot(floor(ys*vec2(68.,83.)),vec2(.06711,.00584))))-.5;
    float pan = step(.63,ys.y)*(1.-step(2.07,ys.y));
    float seam = (1.-smoothstep(.003,.016+scale*.42,gap))/(1.+scale*6.);
    diffuseColor.rgb *= 1. - .53*seam*(1.-pan) + grain*(.17+.41*pan)*(1.-smoothstep(.01,.12,scale));
  `)
}

// Miter the offset strips through the change of grade and alignment at Sequoia.
const knots = axis.map(([s,x,z], i) => {
  function normal(j: number) {
    const [,u,v] = axis[j], [,a,b] = axis[j+1], l = Math.hypot(a-u,b-v)
    return [(v-b)/l,(a-u)/l]
  }
  const [a,b] = normal(Math.max(0,i-1)), [c,d] = normal(Math.min(i,axis.length-2))
  const k = 1/(1+a*c+b*d)
  return {s,x,z,nx:(a+c)*k,nz:(b+d)*k}
})
function station(s: number) {
  const i = knots.findIndex(p => p.s >= s), a = knots[i-1], b = knots[i]
  const t = (s-a.s)/(b.s-a.s)
  return (d: number) => [
    a.x + t*(b.x-a.x) + d*(a.nx+t*(b.nx-a.nx)),
    a.z + t*(b.z-a.z) + d*(a.nz+t*(b.nz-a.nz)),
  ]
}
const section = [
  [0,-.045,0x504953],[.03,.042,0xa39b90],[.406,.026,0x766b63],
  [.46,.159,0xa19a8f],[.49,.176,0xd8cabd],[.61,.175,0xb7b1a7],
  [.63,.149,0x424a2d],[2.06,.148,0x6a703d],[2.1,.176,0x9d968e],
  [3.32,.195,0x948e8c],[3.38,-.032,0x565147],
].map(([offset,rise,c]) => ({offset,rise,tint:new T.Color(c)}))

function walks(key: number, {batch,map}: Props) {
  const xyz: number[] = [], rgb: number[] = [], uv: number[] = [], indices: number[] = []
  for (const side of [-1,1]) {
    for (const [start,end] of side<0 ? north : south) {
      const [x,z] = station((start+end)/2)(side*7.93)
      if (bucket(x,z)!==key) continue
      const stops = [start,end]
      for (const {s} of knots) if (s>start && s<end) stops.push(s)
      for (const d of [.53,1.23]) if (2*d<end-start) stops.push(start+d,end-d)
      for (let s=start+2.88; s<end-1.72; s+=1.85) stops.push(s)
      for (const s of stops.sort((a,b)=>a-b)) {
        const at=station(s), [cx,cz]=at(side*7.93)
        let shade=1
        for (const [tx,tz,h,w] of trees) {
          if (Math.abs(cx-tx)>11) continue
          const d = Math.hypot(cx-tx+h*.12,cz-tz)/w
          shade *= .52 + .48*T.MathUtils.smoothstep(d,.15,.55)
        }
        for (const [j,{offset,rise,tint}] of section.entries()) {
          const [a,b] = at(side*(6.39+offset)), k=xyz.length/3, n=section.length
          const ramp = T.MathUtils.smoothstep(Math.min(s-start,end-s),0,1.25)
          const y = map.height(a,b)+Math.min(-.02,rise)*(1-ramp)+rise*ramp
          xyz.push(a,y,b)
          rgb.push(tint.r*shade,tint.g*shade,tint.b*shade)
          uv.push(s,offset)
          if (j && s>start) indices.push(k-n-1,k-n,k,k,k-1,k-n-1)
        }
      }
    }
  }
  if (!indices.length) return
  const geo=new T.BufferGeometry()
  geo.setIndex(indices)
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.computeVertexNormals()
  const mesh=new T.Mesh(geo,slab)
  mesh.name='Yosemite walks '+key
  geo.computeBoundingBox()
  geo.boundingBox!.getCenter(mesh.position)
  geo.translate(-mesh.position.x,-mesh.position.y,-mesh.position.z)
  batch.attach(mesh)
}

export function yosemite(key: number, props: Props) {
  const half = STRIDE / 2
  const i = ((((key + half) % STRIDE) + STRIDE) % STRIDE) - half
  const j = (key - i) / STRIDE
  if (j < 2 || j > 4 || i < 3 || i > 9) return
  const {batch, map, block, decor}=props
  walks(key,props)
  for (const [x,z,h,w,kind] of trees) {
    if (bucket(x,z)!==key) continue
    const gum = kind==='gum', fan = kind==='palm'
    const part = gum ? sweetgum(props, Math.floor(x*7)%5<2) : fan ? palmPart(batch) : treePart(batch,kind,0,kind==='round')
    const tint = gum ? ['#ffefa2','#ffdab4','#d5e9b1','#ffce97','#efc6b0','#fffee9'][Math.floor(x*11)%6] : '#fcf0de'
    batch.shape(part,x,map.height(x,z)+.07,z,w,h,w,tint,x)
    const trunk=Math.min(.63,Math.max(.24,w*.045))
    block(x,z,trunk,trunk)
    decor.shadows.push([x,z,.8],[x-h*.12,z+.14,w*.41])
  }
}
