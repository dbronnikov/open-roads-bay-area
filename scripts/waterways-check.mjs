import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Terrain } from '../src/map.ts'
import { RailPlan } from '../src/railPlan.ts'
import { RoadIndex } from '../src/navigation.ts'
import { places } from '../src/places.ts'
import { bridges, axis, clearance, course, creekOpening, section, north, south } from '../src/berryessaPlan.ts'

const read = file => readFileSync('public/data/' + file)
const load = file => JSON.parse(read(file + '.json'))
const meta = load('berryessa.manifest')
const bin = gunzipSync(read('surface.bin'))
const grid = new Uint16Array(bin.buffer, bin.byteOffset, bin.byteLength / 2)
for (let i = 1; i < grid.length; i++) grid[i] += grid[i - 1]
const map = new Terrain(load('streets'),grid,load('parking'))
const rail = new RailPlan(load('rail'), map)
const index = new RoadIndex(map)
assert.deepEqual(course, meta.geometry.points)
for (const [file,sha] of Object.entries(meta.unchangedInputsSHA256)) {
  assert.equal(createHash('sha256').update(read(file)).digest('hex'),sha,file)
}
let closestTrackM = Infinity
for(let z=north;z<=south;z+=.5) {
  const x = axis(z)
  assert(section(z).bed >= section(z-.5).bed)
  assert(!rail.occupied(x,z,section(z).lip + 6.4))
  for (const row of rail.rows) for (const p of row) {
    if(Math.abs(p.z-z)<40) closestTrackM=Math.min(closestTrackM,Math.hypot(p.x-x,p.z-z))
  }
}
assert.equal(section(1520).depth,2.896)
assert.equal(section(1520).half,1.829)
const results=[]
const routes=[]
for(const [k,b] of bridges.entries()){
  const plan = meta.geometry.bridges[k]
  const road = map.closest(b.x,b.z,0).seg.road
  assert(road.bridge==='yes' && !road.freeway && !road.deck)
  assert.equal(road.way,b.way)
  assert.equal(road.name,b.name)
  assert(plan.publicStreet && plan.offsetToCityRoadM<1.2)
  assert(Math.abs(b.x-axis(b.z))<.01)
  const height = map.roadHeight(b.x,b.z,road)
  const depth = height-section(b.z).bed
  assert(depth>3.5 && depth<3.8)
  assert(Math.abs(section(b.z).half*2 - (k?6.096:3.658))<.002)
  const pin = places.find(p=>p.name==='Berryessa Creek at '+b.name.split(' ')[0])
  assert(pin && !pin.yaw)
  const dest = index.pick(pin.x,pin.z,index.streets.filter(r=>r.way===pin.way))
  assert.equal(dest.road.name,b.name)
  const pose = index.pose(dest)
  assert((b.x-pose.x)*Math.sin(pose.yaw)-(b.z-pose.z)*Math.cos(pose.yaw)>25)
  routes.push(dest)
  let streetSamples=0, openingSamples=0
  // Repeat the ground fragment test after linear interpolation across
  // 2 m terrain triangles and the coarser 4 m mobile interior grid.
  for(const step of [2,4]){
    const cache = new Map()
    function corner(x,z) {
      const key = x+z*10000
      if(cache.has(key))return cache.get(key)
      const field=new Float32Array(3)
      const y=rail.terrain(x,z,map.height(x,z),field,0)
      creekOpening(x,z,y,field,0)
      const value=[field[0],field[1]-y]
      cache.set(key,value)
      return value
    }
    function cut(x,z) {
      const a=Math.floor(x/step)*step, d=Math.floor(z/step)*step
      const i=(x-a)/step, j=(z-d)/step
      const low=i+j<=1
      const weights=low?[1-i-j,i,j]:[i+j-1,1-j,1-i]
      const v=[low?corner(a,d):corner(a+step,d+step),corner(a+step,d),corner(a,d+step)]
      const val=k=>v.reduce((sum,p,l)=>sum+weights[l]*p[k],0)
      return val(0)<0&&val(1)>0
    }
    for(let n=-120;n<=120;n++)for(let m=-88;m<=88;m++){
      const u=n/8,v=m/8,x=b.x+u*b.c+v*b.s,z=b.z-u*b.s+v*b.c
      const open=cut(x,z)
      if(map.closest(x,z,0).margin<=0) {
        assert(!open,JSON.stringify({x,z,u,v,step,road:b.name}))
        streetSamples++
      }
      if(clearance(x,z)>.55 && Math.abs(x-axis(z))<7.5){
        assert(open,JSON.stringify({x,z,u,v,step,road:b.name}))
        openingSamples++
      }
    }
  }
  results.push({road:b.name,way:road.way,height,depth,streetSamples,openingSamples})
}
const distances = routes.map((r,i)=>index.route(r,routes[1-i]).length)
assert(distances.every(d=>d>400&&d<1800))
console.log(JSON.stringify({results,closestTrackSampleM:closestTrackM,distances,inputs:'unchanged'},null,2))
