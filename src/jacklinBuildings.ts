import { Color } from 'three'
import type { Vertex } from './roof'
import type { Batches } from './batch'
import type { Lot } from './map'
import { footprint } from './businessEvidence.ts'

// Preserve the measured roof planes and perimeter colliders in houses.ts.
// Only the street-facing facade on each building replaces generic windows.
type Wall = {
  quad(a:Vertex,b:Vertex,c:Vertex,d:Vertex,color:Color,top?:Color):void
  tri(a:Vertex,b:Vertex,c:Vertex,color:Color,top?:Color):void
}
export function jacklinFacade(batch:Batches, b:Lot, y:number, wall:Wall) {
  if (b.osmId===1137108828 && footprint(b.ring)===40235845) {
    // Jacklin Commons. The raised north gable is only 4.6 m wide.
    const teal='#38686a', trim='#e6d9c1', grey='#655858'
    for (const [x,z,w,n] of [
      [-828.88,-1241.74,5.42,2],[-824.06,-1243.88,4.38,1],[-818.1,-1243.49,7.41,3],
      [-811.14,-1243,6.35,2],[-804.19,-1245.42,7.67,3],[-794.36,-1245.47,11.93,4]
    ]) {
      const f=batch.frame(x,y,z,Math.PI+.053)
      f('box',0,1.09,.04,w,3.44,.19,trim)
      f('box',0,.2,.094,w,.94,.24,'#978675')
      f('box',0,2.7,.15,w,.19,.36,grey)
      f('box',0,2.89,.25,w+.18,.18,.72,teal)
      for(let i=0;i<n;i++) {
        const u=((i+.5)/n-.5)*w, span=Math.min(2.37,w/n-.49)
        f('box',u,1.6,.17,span,1.83,.16,teal)
        for(const k of [-1,1]) {
          f('box',u+k*span*.235,1.52,.256,span*.43,1.43,.04,i===2?'#876f59':'#3d5459',0,true)
          f('box',u+k*span*.235,2.3,.256,span*.43,.13,.04,'#889697')
        }
        f('box',u,.65,.27,span+.18,.115,.27,trim)
      }
    }
    const f=batch.frame(-796.53,y,-1245.35,Math.PI+.053)
    f('box',0,4.48,.075,4.57,3.22,.22,trim)
    for(let i=-6;i<=6;i++)f('box',i*.34,4.45,.2,.04,3.16,.085,'#b1ab9b')
    f('box',0,4.65,.28,2.95,1.67,.14,teal)
    for(let i=-3;i<=3;i++)f('box',0,4.65+i*.195,.38,2.73,.085,.08,'#263f41')
    for(const s of [-1,1]){
      f('box',s*2.22,3,.295,.19,6.32,.21,teal)
      batch.beam([-796.55,y+6.56,-1245.63],[-796.55+s*2.55,y+6.16,-1245.63-s*.135],.2,teal,'box')
    }
    return true
  }
  if (b.osmId!==1137108825 || footprint(b.ring)!==1880653861) return false
  const a=.223, x=-739.48,z=-1159.37
  const terra='#b77756', umber='#864c3d', stone='#e3b28c'
  const tower=batch.frame(x,y,z,a)
  // Return cluster above the southwest corner. Keep the bottom storeys
  // within the original building and start the tower inside its roof.
  tower('box',0,12.19,0,6.68,11.56,6.68,terra)
  tower('box',0,10.18,0,6.9,.24,6.9,umber)
  tower('box',0,12.0,0,6.83,.19,6.83,stone)
  tower('box',0,17.35,0,6.92,.28,6.92,umber)
  tower('box',0,17.61,0,7.54,.23,7.54,stone)
  tower('box',0,17.84,0,7.98,.25,7.98,'#723f37')
  tower('hip',0,17.96,0,8.04,1.58,8.04,'#914b36')
  for(const side of [-1,1]) for(const end of [-1,1])
    tower('box',side*3.24,12.56,end*3.24,.39,9.95,.39,stone)

  // Two clock faces toward the public approach. The hands indicate a
  // fixed evening time. Use the common box and cylinder instance sets.
  for (const yaw of [a+Math.PI,a-Math.PI/2]) {
    const f=batch.frame(x,y,z,yaw)
    const dial=(u:number,v:number,t:number,w:number,h:number,d:number,col:string,turn=0,round=false)=>{
      const obj=batch.obj
      obj.position.set(x+u*Math.cos(yaw)+t*Math.sin(yaw),y+14.76+v,z-u*Math.sin(yaw)+t*Math.cos(yaw))
      obj.rotation.set(round?Math.PI/2:0,yaw,turn,'YXZ')
      obj.scale.set(w,h,d)
      batch.put(round?'cylinder':'boxLit',col)
      obj.rotation.order='XYZ'
    }
    // A twelve-sided rim with an inset luminous face assembled from
    // repeated, overlapping bars of equal depth.
    dial(0,0,3.39,4.37,.18,4.37,umber,0,true)
    for(let i=0;i<6;i++) {
      dial(0,0,3.51+i*.002,1.06,3.93,.06,'#492f2a',i*Math.PI/6)
      dial(0,0,3.55+i*.002,.97,3.63,.05,'#ffdead',i*Math.PI/6)
    }
    for(let i=0;i<12;i++){
      const turn=i*Math.PI/6
      dial(-1.54*Math.sin(turn),1.54*Math.cos(turn),3.61,.112,i%3===0?.4:.22,.035,'#423334',turn)
    }
    for(const [turn,len] of [[2.23,1],[ -1.08,1.41]]) {
      dial(-len*.43*Math.sin(turn),len*.43*Math.cos(turn),3.66,.142,len*1.14,.06,'#423334',turn)
    }
    for(const side of [-1,1])f('box',side*2.89,14.81,3.42,.13,4.99,.13,umber)
  }
  // Shallow blind arches on the long side facing the forecourt. Add the
  // curved surfaces to the existing cell mesh with its own wall material.
  const hall=batch.frame(-713.345,y,-1188.81,Math.PI+a)
  hall('box',0,3.23,.025,60.93,7.44,.13,'#dfaa83')
  hall('box',0,.17,.11,60.97,.97,.22,umber)
  hall('box',0,6.87,.18,61.22,.28,.63,'#824332')
  const radius=1.84
  const foot=new Color('#935640'), recess=new Color('#ae7255'), border=new Color('#efbc92')
  const point=(u:number,h:number,v:number):Vertex=>[
    -713.345-u*Math.cos(a)-v*Math.sin(a),y+h,-1188.81+u*Math.sin(a)-v*Math.cos(a)
  ]
  for(let i=-5;i<=5;i++) {
    const u=i*5.41
    const arc=(j:number,r:number,t:number)=>point(u+r*Math.cos(j*Math.PI/14),4.53+r*Math.sin(j*Math.PI/14),t)
    wall.quad(point(u-radius,.5,.16),point(u+radius,.5,.16),arc(0,radius,.16),arc(14,radius,.16),foot,recess)
    for(let j=0;j<14;j++) {
      const a=arc(j,radius,.16), b=arc(j+1,radius,.16)
      wall.tri(point(u,4.53,.16),a,b,recess)
      wall.quad(a,arc(j,radius,.32),arc(j+1,radius,.32),b,foot)
      wall.quad(arc(j,radius,.32),arc(j,radius+.14,.32),arc(j+1,radius+.14,.32),arc(j+1,radius,.32),border)
    }
    for(const side of [-1,1])hall('box',u+side*(radius+.07),2.47,.19,.14,4.12,.26,stone)
  }
  return true
}
