// Production entry. Exercise each preset through an actual settings change
// and test the buttons with independent fingers during the timed trial.
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync,writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const out='../verification/race-size'
mkdirSync(out,{recursive:true})
const server=spawn(process.execPath,['scripts/serve.mjs'],{env:{...process.env,PORT:'0'}})
const checks=[],issues=[]
let browser,page
try{
  const url=(await once(server.stdout,'data'))[0].toString().trim().split(' ').pop()
  browser=await chromium.launch({channel:'chrome',headless:true})
  page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true,isMobile:true})
  page.setDefaultTimeout(6500)
  page.on('pageerror',e=>issues.push(e.message))
  page.on('console',m=>{if(m.type()==='error')issues.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url())&&(r.method()!=='GET'||new URL(r.url()).origin!==new URL(url).origin)) issues.push(r.url())})
  const cdp=await page.context().newCDPSession(page)
  const tap=id=>page.tap('#'+id)
  const menu=()=>page.waitForSelector('#racePanel[open] #raceStart:enabled')
  const shot=name=>page.screenshot({path:out+'/'+name+'.jpg',quality:91,scale:'css'})
  const box=id=>page.locator('#'+id).boundingBox()
  const finger=async(id,n)=>{
    const r=await box(id)
    return {id:n,x:r.x+r.width/2,y:r.y+r.height/2}
  }
  const dispatch=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
  const held=async(...ids)=>{
    await page.waitForFunction(ids=>[...document.querySelectorAll('#hud .down')].map(b=>b.id).sort().join()===ids.sort().join(),ids,{timeout:1700})
  }
  async function size(width,height,insets={}) {
    await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets})
    await page.setViewportSize({width,height})
    await page.waitForFunction(([x,y])=>innerWidth===x&&innerHeight===y,[width,height])
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)))))
  }
  const load=async()=>{
    await page.goto(url,{timeout:45000})
    await page.waitForSelector('#loading',{state:'detached',timeout:65000})
    await page.evaluate(()=>document.fonts.ready)
    assert.equal(await page.evaluate(()=>typeof window.gameTest),'undefined')
  }
  await load()
  for(const preset of ['default','large']){
    await tap('sizePad')
    await page.keyboard.press('b')
    assert(await page.isHidden('#racePanel'))
    await tap(preset==='default'?'sizeDefault':'sizeLarge')
    await tap('sizeDone')
    if(preset==='large')await load()
    for(const [w,h,insets={}] of [
      [844,390,{left:47,right:47,bottom:21}],[640,360],[390,844,{top:47,bottom:34}],[360,640],
      [568,320,{left:47,right:47,bottom:21}],[320,568],[844,270,{left:47,right:47,bottom:21}]
    ]){
      const tag=preset+'-'+w+'x'+h
      await size(w,h,insets)
      const hand=await box('driftPad')
      assert.equal(await page.getAttribute('html','data-touch-size'),preset)
      await tap('nav')
      await tap('mapRace')
      await menu()
      assert.equal(await page.textContent('#raceTitle'),'Calaveras Climb')
      if(preset==='large')await shot('menu-'+tag)
      if(!await page.locator('#racePanel').evaluate(el=>el.scrollWidth<=el.clientWidth+1)) issues.push([tag,'panel overwide'])
      await tap('raceStart')
      await page.waitForSelector('#raceHud:visible')
      assert(await page.isHidden('#sizePad')&&await page.isHidden('#resetPad'))
      const data=await page.evaluate(insets=>{
        const ids=['nav','soundPad','cameraPad','steerLeft','steerRight','goPad','brakePad','driftPad','raceRestart','raceQuit','raceClock','dash','raceSignal']
        const rects={},problems=[]
        for(const id of ids){
          const el=document.getElementById(id), r=el.getBoundingClientRect()
          if(el.tagName==='BUTTON'){
            if(!el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))problems.push(id+' covered')
            if(r.width<44||r.height<44)problems.push(id+' small')
          }
          if(r.left<(insets.left||0)-.1||r.top<(insets.top||0)-.1||r.right>innerWidth-(insets.right||0)+.1||r.bottom>innerHeight-(insets.bottom||0)+.1)problems.push(id+' inset')
          for(const [other,b] of Object.entries(rects)){
            const gap=Math.max(b.left-r.right,r.left-b.right,b.top-r.bottom,r.top-b.bottom)
            if(gap<0)problems.push([other,id,gap])
          }
          rects[id]=r.toJSON()
        }
        return {rects,problems}
      },insets)
      if(data.problems.length)issues.push([tag,data.problems])
      assert.equal(data.rects.driftPad.height,hand.height)
      assert.equal(data.rects.driftPad.width,hand.width)
      checks.push({tag,...data})
      console.log(tag,Math.round(hand.width),Math.round(hand.height),JSON.stringify(data.problems))
      await shot(tag)
      const gas=await finger('goPad',1),left=await finger('steerLeft',2),brake=await finger('driftPad',3)
      await dispatch('touchStart',gas,left,brake)
      await held('steerLeft','goPad','driftPad')
      await dispatch('touchEnd',brake)
      await held('steerLeft','goPad')
      await dispatch('touchCancel')
      await held()
      if(w===640&&preset==='large'){
        await tap('raceRestart')
        await dispatch('touchStart',gas)
        await page.waitForFunction(()=>+document.querySelector('#speed').textContent>=5,null,{timeout:8500})
        const restart=await finger('raceRestart',2)
        await dispatch('touchStart',gas,restart)
        await dispatch('touchEnd',restart)
        await page.waitForTimeout(100)
        if(await page.textContent('#raceSignal')!=='3'||await page.isVisible('#goPad.down')) issues.push([tag,'restart with gas'])
        await dispatch('touchEnd')
        await tap('raceRestart')
        await dispatch('touchStart',gas,left)
        await held('goPad','steerLeft')
        await size(360,640)
        await held()
        assert(await page.isVisible('#raceHud'))
        await size(w,h,insets)
        await dispatch('touchEnd')
        await dispatch('touchStart',gas)
        const quit=await finger('raceQuit',2)
        await dispatch('touchStart',gas,quit)
        await dispatch('touchEnd',quit)
        await page.waitForTimeout(160)
        const ended=await page.isVisible('#racePanel')
        await dispatch('touchEnd')
        if(!ended){issues.push([tag,'exit with gas']);await tap('raceQuit')}
      } else await tap('raceQuit')
      await menu()
      assert.equal(await page.locator('.raceRow').count(),0)
      await tap('raceBack')
      await page.waitForSelector('#sizePad:visible')
      await held()
    }
  }
  console.log('Checked',checks.length,'layouts. Issues',issues)
  assert.deepEqual(issues,[])
} catch(error){
  if(page) await page.screenshot({path:out+'/failure.jpg',scale:'css'})
  throw error
} finally{
  writeFileSync(out+'/report.json',JSON.stringify({checks,issues},null,2))
  await browser?.close()
  server.kill()
}
