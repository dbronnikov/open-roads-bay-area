// Montague at Berryessa Creek, east of S Milpitas Blvd. s increases toward
// Pecten, t to the south. 2020 Santa Clara 3DEP 15759750, VTA C640 and
// © OpenStreetMap contributors (ODbL). Fit to the existing, lower game grade.
import * as T from 'three'
import { piedmontTree } from './piedmontTrees'
import type { Props } from './streetscape/props'

const yaw = .37, c = Math.cos(yaw), b = Math.sin(yaw)
const at = (s: number, t: number): [number, number] => [-190+s*c+t*b, 2555-s*b+t*c]
const smooth = T.MathUtils.smoothstep

// Preserve seeded draws and placement exclusions, including in adjacent cells.
export function montagueVerge(x: number, z: number) {
  if (x < -220 || x > 45 || z < 2436 || z > 2595) return false
  const s = (x+190)*c-(z-2555)*b, t = (x+190)*b+(z-2555)*c
  return s > -11 && s < 228 && (t > 15 && t < 27 || t < -16 && t > -32)
}

// Cover the duplicate inner sidewalks and carry the asphalt out to the new
// curb. Called before the stock lane paint, turn mouths and crossings.
export function montagueShoulders(ctx: CanvasRenderingContext2D, x: number, z: number, size: number) {
  if (x > 38 || x+size < -215 || z > 2590 || z+size < 2440) return
  ctx.save()
  ctx.translate(-190, 2555)
  ctx.rotate(-yaw)
  ctx.fillStyle = '#474961'
  ctx.fillRect(-10, -5, 239, 10.3)
  ctx.beginPath()
  ctx.moveTo(2.8,-16)
  ctx.lineTo(2.8,-22.9)
  ctx.lineTo(66,-22.9)
  ctx.lineTo(94,-20.75)
  ctx.lineTo(228,-20.75)
  ctx.lineTo(228,-16)
  ctx.fill()
  ctx.fillRect(-11, 14, 94, 6.1)
  ctx.fillRect(125, 16, 45, 3.9)
  ctx.fillRect(189, 16, 39, 3.9)
  ctx.restore()
}

type Point = [s: number, t: number, y: number]
type Edge = [t: number, y: number, color: number]

export function montagueCreek(props: Props) {
  const {batch, map, block} = props
  const height = (s: number, t: number) => map.height(...at(s,t))
  const positions: number[] = [], colors: number[] = [], indices: number[] = []
  // 3DEP vegetation clusters. The ten juveniles follow the island bend.
  const young = [[95.5,4.2],[103,4.45],[108,3.04],[112,3.6],[116.3,4.52],
    [125.7,4.36],[133.8,4.22],[145.3,2.92],[151.8,2.98],[159.2,3.03]]
  const crowns = [[101.8,-28.5,7.7,6.5],[127,-31.7,7.4,6.3],[139.1,-31.6,6.3,5.4],
    [159.2,-31,5.4,6.1],[173,-26.9,5.2,5.9],[179,-29,5.9,6.7],
    [188,-27,6,6.8],[195,-28,7.8,7.9],[204,-27.8,10.1,10.3],[213,-31.2,8.1,7.5],
    [222,-29.6,6.9,7],[170,24.4,11.9,7.9],[205,24.4,13,9.5],[216,23.65,14,8.9],[229.5,23.35,14.5,6.8]]
  const tint = new T.Color()
  const vertex = ([s,t,y]: Point, color: number, gain: number) => {
    positions.push(s-110, y, t)
    // Ground contact and broken shade are baked into this one local mesh.
    if (Math.abs(t)<6) {
      for (const [u] of young) {
        const r = (s-u+.34)**2*.68+(t-island(u).center)**2
        if (r<3) gain *= .46+.54*smooth(r,0,3)
      }
    } else {
      for (const [u,v,,w] of crowns) {
        const r = ((s-u+w*.1)**2+(t-v)**2)/(w*w)
        if (r<.34) gain *= .54+.46*smooth(r,0,.34)
      }
    }
    tint.setHex(color).multiplyScalar(gain)
    colors.push(tint.r,tint.g,tint.b)
  }
  function quad(a: Point, b: Point, c: Point, d: Point, color: number, low = 1, high = low) {
    const j = positions.length/3
    vertex(a,color,low)
    vertex(b,color,low)
    vertex(c,color,high)
    indices.push(j,j+1,j+2)
    vertex(d,color,high)
    if (c !== d && a !== d) indices.push(j,j+2,j+3)
  }
  // Extrude the section along the actual terrain. Paired edges permit
  // independent colours on the fascia, the chamfer and the top surface.
  function run(start: number, end: number, pitch: number, profile: (s: number) => Edge[], sealed = false) {
    const n = Math.ceil((end-start)/pitch)
    let u = start, prev = profile(u)
    for (let i = 0; i <= n; ++i) {
      const s = start + (end-start)*i/n, next = profile(s)
      if (sealed && (!i || i===n)) {
        for (let j=2; j<next.length; ++j) {
          const p = (k: number): Point => [s,next[k][0],next[k][1]]
          const corner = p(0)
          quad(corner,p(j-1),p(j),corner,0xa5988d)
        }
      }
      if (i) for (let j=1; j<next.length; ++j) {
        const [l,h,col] = prev[j-1], [r,k] = prev[j]
        const [m,p] = next[j-1], [q,v] = next[j]
        quad([u,l,h],[s,m,p],[s,q,v],[u,r,k],col)
      }
      prev = next
      u = s
    }
  }

  // The island shifts from the south side of the road crown through
  // Watson Court to the north side of the crown at the turn pocket.
  function island(s: number) {
    const shift = smooth(s,69,135)
    const center = 2.69 - 5.1*shift
    const planted = smooth(s,82,102)*(1-smooth(s,157,176))
    const half = .018 + (.88 + 1.03*planted)*Math.sqrt(1-Math.max(0,1-Math.min(s+9,229-s))**2)
    return {center, half, planted}
  }
  run(-9,229,.8,s => {
    const {center,half,planted} = island(s)
    const l = center-half, r = center+half
    const y = height(s,l)+.17, h = height(s,r)+.17, lip = Math.min(half*.4,.22)
    const bed = planted > .06 ? 0x745b49 : 0xa49988
    return [[l,y-.44,0x887b74],[l,y-.04,0xece1ca],[l+lip*.25,y,0xd4c4ad],
      [l+lip,y,bed],[center,(y+h)*.5+planted*.09,bed],[r-lip,h,0xdbc9ac],
      [r-lip*.25,h,0xe8d9c5],[r,h-.04,0x897a6c],[r,h-.44,0]]
  })
  // Small clumps at the tree wells break the flat outline of the mulch.
  for (const [u] of young) {
    for (let i=0; i<24; ++i) {
      const a = i*2.4+u, s = u+Math.sin(a)*.72, t = island(s).center+Math.cos(a)*.49
      const y = height(s,t)+.15
      const tip: Point = [s+.21*Math.sin(5*a),t+.19*Math.cos(3*a),y+.22+.17*Math.abs(Math.cos(a))]
      quad([s-.08,t,y],[s+.08,t+.085,y],tip,tip,i%2 ? 0x91854b : 0x819557,.32,1.2)
    }
  }

  // Exposed sidewalk joints, short slopes to grade before Watson and the
  // parking driveway. There is no curb across either opening.
  function walk(a: number, d: number, side: number) {
    const line = (s: number) => side < 0 ? -22.72 + 2.16*smooth(s,45,94) : 20.08-.34*smooth(s,25,70)
    const width = (s: number) => side < 0 ? 2.97+1.4*smooth(s,16,37) : 2.69
    // The smoothed surface slopes across the crests. Check the whole
    // slab, including its back edge at the ends of the two parapets.
    const level = (s: number) => {
      const t = line(s), w = side*width(s)
      let top = height(s,t)
      for (let i=1; i<=6; ++i) top = Math.max(top,height(s,t+w*i/6)-.04*i/6)
      return top+.06+.095*smooth(Math.min(s-a,d-s),0,2.5)
    }
    run(a,d,.65,s => {
      const t = line(s), y = level(s), r = t+side*width(s)
      return [[t,y-1.6,0x807778],[t,y-.044,0xf4e6cf],[t+side*.052,y,0xded1bb],
        [t+side*.26,y,0x887e78],[t+side*.29,y,0xaba29c],[r-side*.16,y+.04,0x978f88],[r,y+.042,0x857571],[r,y-3,0]]
    },true)
    for (let s=a+2; s<d-.1; s+=2.1) {
      const t = line(s), y = level(s)+.008, r = t+width(s)*side
      quad([s,t,y],[s+.033,t,y],[s+.033,r,y+.042],[s,r,y+.042],0x807770)
    }
  }
  walk(-11,83,1)
  walk(2.8,228,-1)
  walk(125,170,1)
  walk(189,228,1)

  // Surveyed outer parapet lines and the tapered north retaining run.
  // Hold the top to a smoothed roadside grade rather than the creek bed.
  function wall(a: number, d: number, side: number, line: (s: number)=>number, bridge: boolean) {
    const width = bridge ? .45 : .32
    const datum = (s: number) => {
      const t = bridge ? side*(side===1 ? 18.98 : 20.8) : line(s)+1.4
      return (height(s-2,t)+2*height(s,t)+height(s+2,t))*.25
    }
    const cap = (s: number) => {
      const deck = Math.max(datum(s),height(s,line(s)-side*.65),height(s,line(s)-side*2.5))
      return deck+(bridge ? 1.04 : .54)
    }
    run(a,d,.73,s => {
      const t = line(s), h = cap(s), l = t-side*width*.5, r = t+side*width*.5
      return [[l,h-4.2,0x786962],[l,h-.59,0xbaaa99],[l+side*.075,h-.21,0x786c69],
        [l+side*.075,h-.14,0xcfbaa2],[l-side*.035,h-.116,0xe2cab0],
        [l-side*.035,h-.036,0xffecd2],[l,h,0xe1ceb8],[r,h,0xa09387],[r,h-4.2,0]]
    },true)
    const n = Math.ceil((d-a)/2.34), step = (d-a)/n
    function pose(s: number): [number,number,number] {
      const [x,z] = at(s,line(s))
      return [x,cap(s),z]
    }
    for (let i=0; i<=n; ++i) {
      const s = a+step*i
      const post = batch.frame(...pose(s),yaw)
      const rise = bridge ? .34 : .8
      post('box',0,.035,0,.23,.067,.21,'#645e61')
      post('box',0,rise*.5,0,.091,rise,.094,'#79737a')
      if (i===0 || i===n) post('box',0,-.37,0,.37,.92,width+.1,'#cbb59a')
      if (i===n) break
      const t = (line(s)+line(s+step))*.5
      block(...at(s+step*.5,t),step+.14,width+.1,yaw+Math.atan((line(s)-line(s+step))/step))
      for (const lift of bridge ? [rise] : [.36,rise]) {
        const p = pose(s), q = pose(s+step)
        p[1] += lift
        q[1] += lift
        batch.beam(p,q,lift===rise ? .088 : .056,'#c2c2c7')
      }
    }
  }
  wall(-10.8,15,1,()=>22.94,true)
  wall(2.8,14.8,-1,()=>-25.94,true)
  wall(29,71,-1,s=>-30.35+1.56*smooth(s,29,42)+1.97*smooth(s,50,71),false)

  // Branching fork and pendant clusters from our Piedmont tree, scaled
  // independently in height and spread. Only one extra shared geometry.
  if (!batch.parts.has('montagueTree'))
    batch.parts.set('montagueTree',{geo:piedmontTree(true),mat:batch.parts.get('oak0')!.mat})
  for (const [i,[s,t,h,w]] of [...young.map(([s,h])=>[s,island(s).center,h,h*.47]),...crowns].entries()) {
    const [x,z] = at(s,t)
    const youngTree = i<young.length
    const palette = youngTree ? ['#e7ffdb','#ffd592','#cde9bb','#fff9ec'] : ['#f2e9bf','#cfe8f6','#e2fff6']
    const color = palette[i%palette.length]
    batch.shape('montagueTree',x,height(s,t)+(youngTree ? .22 : 0),z,w,h,w*.91,color,2.4*i)
    const trunk = Math.max(.18,.068*w)
    block(x,z,trunk,trunk)
    if (!youngTree) props.decor.shadows.push([x,z,trunk],[x-h*.11,z+.16,w*.43])
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const mesh = new T.Mesh(geo,batch.parts.get('oak0')!.mat)
  const [x,z] = at(110,0)
  mesh.position.set(x,0,z)
  mesh.rotation.y = yaw
  batch.attach(mesh)
}
