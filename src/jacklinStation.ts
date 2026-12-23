import type { Batches } from './batch'
import { footprint } from './businessEvidence'
import type { Flat } from './ground'
import type { Terrain, Lot } from './map'
import type { Station, Canopy } from './stations'
import type { Block } from './storefronts'
import { jacklinStreet } from './jacklinStreet'

export function atJacklin(s: Station, shops: Map<number,Lot>) {
  const b=s.shop && shops.get(s.shop.id), c=s.canopies[0]
  return b?.osmId===1137108827 && footprint(b.ring)===1557651224 &&
    s.address==='990 Jacklin Rd' && s.brand==='Shell' && s.canopies.length===1 &&
    c.x===-733.4 && c.z===-1226.4 && c.angle===1.08 && c.width===22
}

// Separate those exterior treatments from station data. All fuel starts,
// access ways, dispenser axes and protective barriers stay on the v17 plan.
export function jacklinStation(batch:Batches, map:Terrain, decor:Flat, block:Block, c:Canopy, level:number) {
  jacklinStreet(batch,map,decor,block)

  // A pitched skirt around a recessed deck. Fit the 255.5 m² permit
  // estimate about the existing 22 m island row. The raised cross ridge
  // faces the shop. Eave and ridge heights use the 2020 survey profile.
  const roof=batch.frame(c.x,level,c.z,c.angle)
  const metal='#777d87', edge='#ece0c5', tile='#937769'
  roof('box',0,.15,0,22,.3,11.6,'#eee9dc')
  roof('box',0,.38,0,22.04,.43,11.64,'#fff0d3')
  roof('box',0,.34,0,22.12,.23,11.72,'#ffbf21',0,true)
  roof('box',0,.19,0,22.14,.081,11.74,'#c83627',0,true)
  roof('box',0,.102,0,22.15,.084,11.76,'#ffeaab',0,true)
  roof('hip',0,.56,0,22.36,1.62,11.92,metal)
  roof('box',0,2.16,0,12.11,.12,.18,'#ded2be')
  roof('gable',3.22,.58,-1.29,9.18,2.23,5.86,metal,Math.PI/2)
  roof('box',3.22,2.79,-1.29,.15,.12,9.19,edge)
  for(let j=-4;j<=4;j++) {
    roof('box',j*2.3,-.013,0,.056,.042,11.4,'#aaa79e')
  }
  for(const side of [-1,1]){
    const x=c.x+side*Math.sin(c.angle)*4.66,z=c.z+side*Math.cos(c.angle)*4.66
    decor.lights.push([x,z,8.55])
  }
  // The street side of the shop and wash presents a stepped L-shaped
  // roof, a narrow service bay and a broad blank wall toward Jacklin.
  // The pre-existing glazed shop entry remains on the opposite side.
  const base=map.height(-749.98,-1224.53)
  const store=batch.frame(-754.965,base,-1239.425,Math.PI+.0462)
  store('box',0,4.96,-3.15,20.75,.56,6.69,'#e5d6ba')
  store('hip',0,5.21,-3.15,21.17,1.42,7.31,tile)
  store('box',0,6.61,-3.15,11.65,.14,.21,'#795848')
  store('box',2.46,4.97,-9.46,14.9,.58,11.62,'#eadfc9')
  store('hip',2.46,5.23,-9.46,15.36,1.36,12.08,tile)
  for(const i of [-9.76,-4.46,.88,5.52,9.77]) {
    store('box',i,2.18,.16,.48,4.97,.4,'#d7ba97')
    store('box',i,.42,.18,.56,1.15,.46,'#906b57')
    store('box',i,4.45,.2,.69,.35,.5,edge)
  }
  for(const i of [-2.93,3.08,7.82]) {
    store('box',i,3.38,.135,2.12,.74,.14,'#845c4b')
    for(let j=-1;j<=1;j++)store('box',i+j*.66,3.38,.22,.57,.58,.055,'#5c636b')
    store('box',i,2.91,.18,2.39,.11,.41,edge)
  }
  const wash=batch.frame(-744.755,base,-1236.77,Math.PI/2+.0462)
  wash('box',0,1.72,.13,4.37,3.69,.19,'#413842')
  wash('box',0,1.8,.24,3.91,3.52,.065,'#232436')
  for(const s of [-1,1]) {
    wash('box',s*2.2,1.89,.25,.39,4.66,.36,edge)
    wash('box',s*1.95,1.79,.29,.076,3.59,.083,'#ab9c8b')
  }
  wash('box',0,3.68,.31,4.79,.17,.37,edge)
  wash('box',0,3.51,.34,3.87,.06,.09,'#ffe6b2',0,true)
  decor.lights.push([-743.68,-1236.77,4.3])
}
