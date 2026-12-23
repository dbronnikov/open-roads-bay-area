// Run from the isolated preview. Only public game input and the existing ?test interface.
import {chromium} from 'playwright'
import {writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const [port,label,mode='arcade']=process.argv.slice(2)
const cases=[
['median','I-680 South',0,0,1250],
['steel','Calaveras Loop Ramp',0,0,400],
['bridge','I-880 Flyover',0,0,570],
['steep','I-880 North',300,100,540],
['head-on','I-880 North',210,155,450],
['end','Calaveras Loop Ramp',0,-60,380],
['gap','Calaveras Loop Ramp',0,-120,270],
['store','Target',0,0,470],
['unrailed',null,0,80,270],
]
const browser=await chromium.launch({channel:'chrome',headless:true})
const results=[],errors=[]
try {
const p=await browser.newPage({viewport:{width:1024,height:640}})
p.on('pageerror',e=>errors.push(String(e)))
p.on('response',r=>{if(r.status()>=400) errors.push(r.url())})
for(const [id,place,delay,turn,total] of cases){
 await p.goto('http://127.0.0.1:'+port+'/?test&handling='+mode+(place?'&place='+encodeURIComponent(place):''))
 await p.waitForSelector('#loading',{state:'detached'})
 await p.keyboard.down('w')
 const out=await p.evaluate(({delay,turn,total})=>{
 const {report,advance,draw}=gameTest
 function data(t){const {x,z,speed,yaw,course,way,margin,street,deck,bumps,resets,railHits,railSteps,impactNormal}=report()
 return {t,x,z,speed,yaw,course,way,margin,street,deck,bumps,resets,railHits,railSteps,impactNormal}}
 let last=data(0),first,plusHalf,maxMargin=-Infinity
 for(let i=1;i<=total;i++){
 if(turn&&(i===delay+1||i===delay+Math.abs(turn)+1)) window.dispatchEvent(new KeyboardEvent(i===delay+1?'keydown':'keyup',{code:turn>0?'KeyD':'KeyA'}))
 advance(1,i%120===0)
 const now=data(i)
 if(!first&&(now.bumps||now.railSteps||now.speed<last.speed-.25)){first={pre:last,post:now};draw()}
 if(first&&i===first.post.t+60) plusHalf=now
 maxMargin=Math.max(maxMargin,now.margin)
 last=now
 }
 draw()
 return {first,plusHalf,last,maxMargin}
 },{delay,turn,total})
 await p.keyboard.up('w')
 console.log(label,id,out.first?.post.t,out.first?.pre.speed,out.first?.post.speed,out.plusHalf?.speed,out.last.bumps,out.last.railSteps,out.last.resets,out.last.street)
 results.push({id,place,delay,turn,total,...out})
 if(id==='median'||id==='store'||id==='gap') await p.screenshot({path:'../verification/'+label+'-'+id+'.jpg',quality:89})
}
}finally{await browser.close()}
writeFileSync('../verification/'+label+'-drives.json',JSON.stringify({results,errors},null,2)+'\n')
assert.deepEqual(errors,[])
