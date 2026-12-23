import type { Batches } from './batch'
import type { Flat } from './ground'
import type { Terrain } from './map'
import type { Block } from './storefronts'

// Local metres on the Jacklin approach to the I-680 southbound ramps.
// Fit the survey to the game's divided road, including the start of the
// third lane. Each pair is an X,Z point on the inside edge of a curb.
type Point = [number, number]
const median: Point[] = [
  [-798,-1264],[-780,-1265.1],[-768,-1266.1],[-765.5,-1266.92],[-761,-1267.1],
  [-744,-1268],[-726,-1268.9],[-710,-1270],[-699,-1271.1]
]
const walk: Point[] = [
  [-840,-1251.35],[-812,-1253.22],[-781,-1255.24],[-769,-1255.62],
  [-767,-1255.37],[-764,-1254.15],[-761,-1254.27],[-744,-1255.47],
  [-733,-1256.15],[-722,-1256.25],[-717,-1256.12],[-714,-1255.8],
  [-709,-1253.9],[-702,-1250.4],[-697,-1247.6],[-692,-1244.5],[-688,-1241]
]
const frontage: Point[] = [[-840,-1249],[-835,-1243.9],[-825,-1244.65],[-788,-1246.9],[-782,-1252.65]]
const corner: Point[] = [
  [-738.8,-1254.35],[-719,-1255.02],[-714,-1254.37],[-706,-1251.1],[-700,-1247.86],
  [-694,-1244.1],[-689,-1240],[-691,-1234],[-700,-1239],[-707,-1244.7],[-716,-1247.8],
  [-721,-1248.3],[-735,-1248.6],[-738.2,-1249.75]
]
const west: Point[] = [[-773,-1253.6],[-769,-1248],[-751,-1249],[-749,-1250],[-750,-1254.7]]
const driveway = (x: number) => Math.abs(x + 779.1) < 5.05 || Math.abs(x + 743.8) < 4.94
function spans(line: Point[], step: number, visit: (x: number,z: number,dx: number,dz: number) => void) {
  for (let j=1;j<line.length;j++) {
    const [x,z]=line[j-1], [u,v]=line[j]
    const count=Math.ceil(Math.hypot(u-x,v-z)/step), dx=(u-x)/count, dz=(v-z)/count
    for (let i=0;i<count;i++) visit(x+dx*i,z+dz*i,dx,dz)
  }
}

const crowns = [
    [-780.6,-1265.4,7.65,5.2],[-762.9,-1266.6,9.26,5.2],[-752.8,-1267.6,10.85,6.1],
    [-743.7,-1268.0,10.73,6.5],[-734,-1268.6,11,6.6],[-724.2,-1269,12.75,7.3],[-714.4,-1269.7,13.47,8.4],
    [-827,-1248.4,5.98,6.1],[-815,-1248.1,5.56,4.2],[-805.8,-1249.1,7.15,8.3],
    [-763.6,-1251.9,4.86,3.9],[-751.8,-1252.75,6.1,4.28],[-729.3,-1253.55,5.02,3.74],
    [-746,-1285.2,9.72,6.55],[-804,-1282.7,6.45,6.56],[-793,-1283.5,5.8,4.9]
  ]

// Paint before final asphalt, ramp and stripe passes. Driveways
// stay level and continuous with both existing access ways.
export function paintJacklin(g: CanvasRenderingContext2D, x: number, z: number, size: number) {
  if (x > -684 || x+size < -843 || z > -1231 || z+size < -1276) return
  g.save()
  const draw = (p: Point[], color: string, w=0) => {
    g.beginPath()
    for (const q of p) g.lineTo(...q)
    if (w) {
      g.lineWidth=w
      g.strokeStyle=color
      g.stroke()
    } else {
      g.closePath()
      g.fillStyle=color
      g.fill()
    }
  }
  draw(frontage,'#676852')
  draw(corner,'#595745')
  draw(west,'#5a654a')
  const sidewalk = walk.map(([u,v],j): Point => [u-(j>12?.8:0),v+1.15])
  draw(sidewalk,'#676375',2.81)
  draw(sidewalk,'#aba299',2.57)
  spans(sidewalk,2.4,(u,v,dx,dz)=>{
    const k=1.29/Math.hypot(dx,dz)
    draw([[u+k*dz,v-k*dx],[u-k*dz,v+k*dx]],'#766e6b',.073)
  })
  for (const [a,b,shift] of [[-779.1,-1255,1.45],[-743.8,-1255.7,.55]]) {
    draw([[a-5.25,b-.8],[a-3.97,b+2.41],[a+shift-3.55,b+6.3],[a+shift+3.55,b+5.75],
      [a+4.21,b+1.95],[a+5.25,b-1.35]],'#928f90')
    draw([[a-3.94,b+2.41],[a+4.24,b+1.95]],'#666371',.12)
    draw([[a,b-1],[a+shift,b+6]],'#666371',.083)
  }
  g.lineJoin='round'
  draw(median,'#565945',5.24)
  draw(median,'#4e4850',3.68)
  draw(median,'#b6aaa0',3.38)
  draw(median,'#755f4e',2.88)
  draw(median,'#656640',2.38)
  // The generic pavement pass hides early tree shadows in the median.
  // Bake small contact patches here with a softened canopy penumbra.
  for (const [u,v,height,width] of crowns) {
    const r=width*.59
    const shade=g.createRadialGradient(u,v,0,u-.08*height,v+.1,r)
    shade.addColorStop(0,'rgba(26,18,31,.64)')
    shade.addColorStop(.28,'rgba(25,18,38,.32)')
    shade.addColorStop(.85,'rgba(35,21,37,.23)')
    shade.addColorStop(1,'rgba(35,21,37,0)')
    g.fillStyle=shade
    g.fillRect(u-r-2,v-r-1,r*2+4,r*2+2)
  }
  g.restore()
}

export function jacklinStreet(batch: Batches, map: Terrain, decor: Flat, block: Block) {
  const h=(x:number,z:number)=>map.height(x,z)
  // Short sloped pieces follow the terrain triangles. No curb or vertical
  // face crosses the flares of the two OSM driveways.
  function curb(line: Point[], offset: number, cuts=false) {
    spans(line,2.8,(x,z,dx,dz)=>{
      if (cuts && (driveway(x) || driveway(x+dx))) return
      const k=offset/Math.hypot(dx,dz)
      const u=x-k*dz,v=z+k*dx
      // Avoid rounding the ghost edge of a neighboring carriageway
      // into a lane, including at the sudden profile width change.
      if (cuts || offset) {
        for (const f of [0,.25,.5,.75,1])
          if (map.closest(u+dx*f,v+dz*f).margin < .125) return
      }
      batch.beam([u,h(u,v)+.005,v],[u+dx,h(u+dx,v+dz)+.005,v+dz],.143,'#b9aea2','box')
    })
  }
  curb(median,-1.52)
  curb(median,1.52)
  curb(walk,0,true)
  curb(corner.slice(7),0)
  curb(west.slice(1),0)

  // 2020 USGS vegetation peaks. Move trunks to the middle of the v17
  // refuge. The western crown at (-771.2,-1265.8) already exists.
  crowns.forEach(([x,z,height,width],i)=>{
    if (map.closest(x,z).margin < .55) return
    batch.shape('oak'+(i%2),x,h(x,z)-.11,z,width,height,width,i%3?'#f4dfad':'#c8d6b6',i*2.4)
    block(x,z,.35,.35)

  })

  // Existing vegetation along the outside of the slip lane is low
  // near the driveway and higher at the bend. Keep sightlines open.
  const shrubs: Point[] = [[-737,-1250.2],[-727,-1250.95],[-721,-1251.5],[-717,-1250.8],[-706,-1247],[-699,-1243],[-695,-1240.6]]
  let i=0
  function planting(row: Point[], tall: number, w: number) {
    spans(row,2.1,(x,z,dx,dz)=>{
      const v=tall*(.77+.23*Math.cos(i*1.55))
      batch.shape('shrub'+(i%2),x,h(x,z)-.07,z,1.57,v,w,i%3?'#d2c49a':'#ba997a',Math.atan2(-dz,dx))
      i++
    })
  }
  planting(shrubs,.99,1.25)
  planting([[-771,-1250.1],[-762,-1250.9],[-751,-1251.2]],.83,1.07)
  planting([[-833,-1245.5],[-823,-1246.45],[-809,-1246.65],[-799,-1247.7],[-788,-1248.2]],.81,1.14)
  for (const [x,z,height] of [[-718.5,-1249.6,3.37],[-712.3,-1248.6,3.23],[-710.7,-1246.95,3.13],[-703.9,-1245.7,2.38]]) {
    batch.shape('shrub1',x,h(x,z)-.09,z,2.48,height,1.76,'#c39a7a',-.44)
  }

  // B-SG13-0014 and the narrow return at the edge of the bed. No
  // unverified lettering, logos, fuel grades or numbers on either face.
  const x=-731.69,z=-1250.2,a=1.25, p=batch.frame(x,h(x,z),z,a)
  block(x,z,2.27,.61,a)
  p('box',0,.24,0,2.27,.72,.61,'#826052')
  p('box',0,2.56,0,2.04,4.11,.37,'#d5c9b4')
  p('box',0,4.62,0,2.26,.15,.56,'#efddc2')
  p('hip',0,4.68,0,2.39,.19,.69,'#98513c')
  for(const side of [-1,1]) {
    p('box',side*1.01,2.47,0,.19,4.12,.54,'#bb7b58')
    p('box',side*1.01,.67,0,.27,.65,.58,'#deae82')
    p('box',side*1.01,3.07,0,.24,.11,.61,'#eac39e')
  }
  p('box',0,4.49,0,2.11,.09,.46,'#f0b83e',0,true)
  for(const side of [-1,1]) {
    p('box',0,3.77,side*.195,1.82,1.18,.07,'#fff2d1',0,true)
    p('box',0,2,side*.195,1.82,2.09,.07,'#413b42')
    for(let j=0;j<3;j++) p('box',0,1.35+j*.64,side*.24,1.63,.51,.026,'#373945')
    p('box',0,3.12,side*.234,1.84,.1,.045,'#bb3121')
  }
  decor.lights.push([x,z,3.7])
}
