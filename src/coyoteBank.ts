// East Tasman at the Milpitas boundary. Local metres, +z south. The two
// exposed reaches end outside the raised, non-deck road and median rail.
// USGS Santa Clara 2020 3DEP 14759750 / 14759725 via NOAA Digital Coast.
import * as T from 'three'
import type { Batches } from './batch'
import type { Terrain } from './map'

// x at 5 m intervals along z. Smoothed minima of the baked DEM near
// Coyote Creek. Only the visible channel is traced, never the bridge fill.
const reaches = [
  { z: 2580, bed: [-3518,-3516,-3513,-3509,-3506,-3502,-3499,-3496,-3496,-3494,-3492,-3490,
    -3488,-3485,-3482,-3478,-3476,-3474,-3471,-3468,-3466,-3464,-3460,-3458] },
  { z: 2745, bed: [-3420,-3420,-3420,-3420,-3420,-3420,-3420,-3420,-3420,-3420,-3420,-3421,
    -3424,-3426,-3426,-3429,-3432,-3434,-3434,-3436,-3439,-3443,-3446] },
]

// Separated class 5 maxima (x, z, crown elevation NAVD88), skipping the
// building-adjacent peaks already drawn by the standard canopy layer.
const crowns = [
  [-3507,2585,21],[-3491,2588,27],[-3532,2589,32],[-3543,2590,29],[-3500,2595,32],
  [-3518,2600,32],[-3536,2601,28],[-3483,2602,35],[-3530,2611,21],[-3482,2613,34],
  [-3511,2615,31],[-3527,2622,24],[-3512,2626,36],[-3469,2629,28],[-3480,2630,35],
  [-3522,2634,21],[-3510,2637,26],[-3496,2642,28],[-3477,2643,25],[-3490,2652,37],
  [-3509,2652,18],[-3454,2661,19],[-3465,2664,30],[-3480,2670,25],[-3451,2678,28],
  [-3493,2678,20],[-3492,2689,24],[-3476,2690,26],[-3442,2691,29],
  [-3430,2749,27],[-3450,2749,23],[-3410,2753,28],[-3438,2757,20],[-3400,2763,20],
  [-3411,2764,27],[-3430,2770,28],[-3451,2777,22],[-3408,2778,36],[-3429,2782,37],
  [-3440,2785,22],[-3404,2789,26],[-3434,2800,26],[-3445,2801,20],[-3407,2802,24],
  [-3456,2806,26],[-3438,2812,29],[-3407,2814,35],[-3460,2820,27],[-3440,2823,35],
  [-3415,2824,35],[-3425,2831,32],[-3407,2832,26],[-3465,2835,28],[-3445,2838,29],
  [-3418,2840,33],[-3474,2848,26],[-3411,2849,27],[-3423,2850,38],[-3458,2850,25],
]

const land = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide, flatShading: true })
const water = new T.MeshLambertMaterial({ vertexColors: true })
const { smoothstep, lerp } = T.MathUtils
const ox = -3452, oz = 2708

// One batch for both banks and one for the broken reflection. Shared
// materials survive streaming, while Batches.destroy releases both meshes.
export function coyoteBank(batch: Batches, map: Terrain) {
  let seed = 14759750
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const mobile = document.documentElement.classList.contains('touch-ui')
  const V = T.Vector3
  const tint = new T.Color()
  const pos: number[] = [], rgb: number[] = [], ix: number[] = []
  function vertex(x: number, y: number, z: number, col: number, light: number) {
    pos.push(x - ox, y, z - oz)
    tint.setHex(col)
    rgb.push(tint.r * light, tint.g * light, tint.b * light)
    return pos.length / 3 - 1
  }
  function finish(material: T.Material) {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
    geo.setIndex(ix)
    geo.computeVertexNormals()
    const mesh = new T.Mesh(geo,material)
    mesh.position.set(ox,0,oz)
    batch.attach(mesh)
    pos.length = rgb.length = ix.length = 0
  }
  function strip(k: number, stride: number) {
    const a = k - stride - 1
    ix.push(a,k-1,a+1, a+1,k-1,k)
  }
  function center({z,bed}: typeof reaches[number], p: number) {
    const u = (p-z)/5, j = Math.min(bed.length-2,Math.floor(u))
    return lerp(bed[j],bed[j+1],u-j)
  }
  // Illustrative higher stage over the existing triangulated bed. The
  // terrain masks the edges, and the remote ends submerge behind the bend.
  const level = (z: number) => 6.43 + (z-2720)*.00065
    - 1.5*(1-smoothstep(z,2580,2593)+smoothstep(z,2840,2855))
  for (const reach of reaches) {
    const end = reach.z + 5*(reach.bed.length-1)
    for (let z=reach.z; z<=end; z+=.5) {
      const mid = center(reach,z)
      for (let d=-9; d<=9; d+=1.5) {
        const x = mid+d, wave = Math.sin(z*3.41+x*.71)+Math.sin(z*5.13-x*.33)
        const gleam = smoothstep(.6*wave+rand()*1.6,1.2,2.7)
        const sky = .4+.6*smoothstep(Math.sin(x*.86+z*.28+wave*.45),-.9,.91)
        const k = vertex(x,level(z)+wave*.023,z,0x6197a8,
          (.24 + 1.17*gleam + .38*sky) * (1-.81*smoothstep(Math.abs(d),1,6)))
        if (d>-9 && z>reach.z) strip(k,13)
      }
    }
  }
  finish(water)

  // Match the two-metre triangles exactly. Sink all outer vertices so the
  // natural ground shows through between the last clumps of grass.
  for (const reach of reaches) {
    const end = reach.z + 5*(reach.bed.length-1)
    // Shift the row with the bed, keeping the grid and diagonal aligned.
    let previous = 0
    const z0 = reach.z + reach.z%2
    for (let z=z0; z<=end; z+=2) {
      const mid = center(reach,z)
      const x0 = Math.round(mid/2)*2-30
      for (let x=x0; x<=x0+60; x+=2) {
        const h = map.height(x,z)
        const edge = Math.min(z-z0,end-z-1,26+rand()*2-Math.abs(x-mid))
        const rise = .042-.16*(1-smoothstep(edge,0,3))
        const damp = h-level(z)
        const color = damp<.48 ? 0x574638 : damp<1.2 ? 0x93805e : 0x758453
        let shade = .42+.21*rand()+.075*Math.cos(x*.32+z*.18)
        for (const [u,v] of crowns) {
          const r2 = (x-u+1)**2+.76*(z-v)**2
          if (r2<42) shade *= .32+.68*smoothstep(r2,0,42)
        }
        const k = vertex(x,h+rise,z,color,shade)
        const mix=smoothstep(edge,1,10)
        tint.setHex(0x45595a)
        rgb[3*k]=lerp(tint.r,rgb[3*k],mix)
        rgb[3*k+1]=lerp(tint.g,rgb[3*k+1],mix)
        rgb[3*k+2]=lerp(tint.b,rgb[3*k+2],mix)
        if (z>z0 && x>Math.max(x0,previous) && x<=previous+60) strip(k,31+(previous-x0)/2)
      }
      previous = x0
    }
  }

  const leaf = [0x557547,0x879151,0x54775b,0x96a15d,0x738143,0x608572]
  // Reuse twelve vertices for each leaf cluster, with a hard lit silhouette.
  const unit = new T.IcosahedronGeometry(1,0)
  const hull: T.Vector3[] = [], faces: number[] = []
  const attr = unit.attributes.position
  for (let i=0; i<attr.count; i++) {
    const v = new V().fromBufferAttribute(attr,i)
    const idx = hull.findIndex(p=>p.equals(v))
    faces.push(idx<0 ? hull.push(v)-1 : idx)
  }
  unit.dispose()
  // Wind-bent foliage. Each whorl has a shaded core and pendant sprays.
  function tuft(o: T.Vector3, r: number, h: number, color: number, gain: number) {
    const phase = rand()*6.28
    const first=pos.length/3
    for (const {x,y,z} of hull) {
      const s = r*(1+.21*Math.sin(phase+x*6+z*8-y*3))
      vertex(o.x+x*s+.17*r*y,o.y+y*h,o.z+z*s,color,gain*(.79+.53*y+.17*rand()))
    }
    for (const i of faces) ix.push(first+i)
    for (let j=0; j<9; ++j) {
      const a = phase+j*2.4, c=Math.cos(a), s=Math.sin(a)
      const x=o.x+r*c*.74, z=o.z+r*s*.74, y=o.y+h*(rand()-.48)
      const drop=h*(.5+rand()*.47)
      if (mobile && j>=4) continue
      const k=vertex(x-r*s*.4,y+.32*h,z+r*c*.4,color,gain*1.31)
      vertex(x+r*s*.39,y+.11*h,z-r*c*.39,color,gain*.82)
      vertex(x+r*c*.47,y-drop,z+r*s*.47,color,gain*.55)
      ix.push(k,k+1,k+2)
    }
  }
  function stem(a: T.Vector3, b: T.Vector3, width: number) {
    for (let j=0; j<6; ++j) {
      const u = Math.cos(j*1.257)*width, v = Math.sin(j*1.257)*width
      const k=vertex(a.x+u,a.y,a.z+v,0x53463f,.5)
      vertex(b.x+u*.56,b.y,b.z+v*.56,0x98785a,.82)
      if (j) ix.push(k-2,k-1,k,k,k-1,k+1)
    }
  }
  for (const [x,z,top] of crowns) {
    seed = x*4096+z
    const y=map.height(x,z), h=top-y, radius=Math.min(6.3,h*.36)
    const root=new V(x,y-.61,z)
    const fork=new V(x+rand()*1.6-.8,y+(.12+rand()*.14)*h,z+rand()*1.6-.8)
    const angle=rand()*6.28, base=Math.floor(rand()*leaf.length)
    stem(root,fork,h*.023)
    for (let j=0; j<8; ++j) {
      const a=angle+2.4*j+rand()*.72, u=Math.cos(a)*radius, v=Math.sin(a)*radius
      const knee=new V(fork.x+(.15+.4*rand())*u,y+h*(.31+j*.032),fork.z+(.15+.4*rand())*v)
      const spread=(7-j)*(.09+.045*rand())
      const head=new V(x+u*spread,y+h*(.44+.054*j+rand()*.06),z+v*spread)
      stem(fork,knee,.013*h)
      stem(knee,head,.009*h)
      tuft(head,radius*(.5+rand()*.22),h*(.16+rand()*.05),leaf[base],.65+.063*j)
      if (!mobile || j%2===0) {
        const tip=new V(head.x+.32*v,head.y-.085*h,head.z-.32*u)
        tuft(tip,radius*.36,h*.136,leaf[(base+2)%leaf.length],.67+.029*j)
      }
    }
  }
  seed = 14759725
  for (const reach of reaches) {
    const end = reach.z + 5*(reach.bed.length-1)
    for (let z=reach.z+2; z<end-2; z+=.6+rand()) {
      for (const sign of [-1,1]) {
        const mid=center(reach,z)
        let x=mid
        while (Math.abs(x-mid)<11 && map.height(x,z)<level(z)+.16) x+=sign*.5
        if (rand()>.26) {
          const color=rand()>.56?0xbfa059:0x93934a
          for (let i=0;i<(mobile?4:8);++i) {
            const a=x+rand()-.5, b=z+rand()-.5, y=map.height(a,b)
            const k=vertex(a-.11,y-.25,b,color,.23)
            vertex(a+.11,y-.25,b+.1,color,.49)
            vertex(a+rand()-.5,y+.28+rand()*.86,b+rand()-.5,color,1.21)
            ix.push(k,k+1,k+2)
          }
        }
        if (rand()<.44) {
          x=mid+sign*(10+rand()*11)
          const w=.75+rand()*1.92
          tuft(new V(x,map.height(x,z)+.46*w,z),w,w*.68,leaf[Math.floor(rand()*leaf.length)],.73)
        }
      }
    }
  }
  finish(land)
}
