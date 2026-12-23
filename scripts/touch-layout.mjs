// Exercise the ordinary player entry with real browser touch events, without ?test.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
const live = process.argv[2]
const out = '../verification/' + (live ? 'live-layout' : 'layout')
mkdirSync(out,{recursive:true})
const server = live ? null : spawn(process.execPath,['scripts/serve.mjs'],{env:{...process.env,PORT:'0'}})
const origin = new URL(live || (await once(server.stdout,'data'))[0].toString().trim().split(' ').pop()).origin
const checks = [], errors = [], failures = []
let browser
try {
  browser=await chromium.launch({channel:'chrome',headless:true})
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,deviceScaleFactor:2})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('response',r=>{ if(r.status()>=400) errors.push([r.url(),r.status()]) })
  page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text())})
  const session=await page.context().newCDPSession(page)
  const shot=name=>page.screenshot({path:out+'/'+name+'.png',scale:'css'})
  const tap=id=>page.tap('#'+id,{timeout:5000})
  async function load(size) {
    await page.goto(origin+'/',{waitUntil:'load',timeout:65000})
    await page.waitForSelector('#loading',{state:'detached',timeout:75000})
    await page.evaluate(()=>document.fonts.ready)
    assert.equal(await page.getAttribute('html','data-touch-size'),size)
    assert.equal(await page.evaluate(()=>typeof window.gameTest),'undefined')
  }
  const resize=async (width,height,insets={})=>{
    await session.send('Emulation.setSafeAreaInsetsOverride',{insets})
    await page.setViewportSize({width,height})
    await page.waitForFunction(([w,h])=>innerWidth===w&&innerHeight===h,[width,height])
    await page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok(true)))))
  }
  async function inspect(w,h,size,insets={},screenshot=true){
    await resize(w,h,insets)
    const tag=w+'x'+h+'-'+size+(Object.keys(insets).length?'-safe':'')
    assert.equal(await page.getAttribute('html','data-touch-size'),size)
    const test=await page.evaluate(({tag,insets})=>{
      const issues=[]
      const rect=e=>{
        const r=e.getBoundingClientRect()
        return {l:r.left,t:r.top,w:r.width,h:r.height,r:r.right,b:r.bottom}
      }
      const targets=[...document.querySelectorAll('#hud button,#dash,#hud header,#credit')]
      const bounds=Object.fromEntries(targets.map(el=>[el.id||'logo',rect(el)]))
      const driving=['steerLeft','steerRight','goPad','brakePad','driftPad']
      for (const el of targets) {
        const id=el.id||'logo',box=bounds[id]
        if (el.tagName==='BUTTON') {
          if (box.h<43.95||box.w<43.95) issues.push(id+' too small')
          for(const [x,y] of [[.5,.5],[.5,.12],[.5,.88],[.12,.5],[.88,.5]]) {
            if (!el.contains(document.elementFromPoint(box.l+box.w*x,box.t+box.h*y))) issues.push(id+' covered')
          }
          for(const child of el.querySelectorAll('span,svg')){
            const r=rect(child)
            if(id!=='nav' && (r.l<box.l+1||r.r>box.r-1||r.t<box.t+1||r.b>box.b-1)) issues.push(id+' clipped contents')
          }
        }
        if(box.l<(insets.left||0)-0.1||box.r>innerWidth-(insets.right||0)+0.1||
           box.t<(insets.top||0)-0.1||box.b>innerHeight-(insets.bottom||0)+0.1) issues.push(id+' safe area')
        for(const other of Object.keys(bounds)) {
          if (other<=id) continue
          const b=bounds[other]
          const gap=Math.max(box.l-b.r,b.l-box.r,box.t-b.b,b.t-box.b)
          const minimum=driving.includes(id)&&driving.includes(other)?7.95:
            id==='credit'||other==='credit'?0:4
          if(gap<minimum) issues.push([id,other,gap.toFixed(2)])
        }
      }
      return {tag,bounds,issues}
    },{tag,insets})
    if(test.issues.length) failures.push([tag,test.issues])
    if(screenshot || h<=300 || test.issues.length) await shot(tag)
    checks.push(test)
    console.log(tag,'hand height',test.bounds.driftPad.h,JSON.stringify(test.issues))
    const hand=test.bounds.driftPad
    if(h===270) assert(hand.t-test.bounds.cameraPad.b>=7.95)
    assert(hand.h >= (w>h?56:44))
    const press=async(type,points=[])=>session.send('Input.dispatchTouchEvent',{type,touchPoints:points})
    await press('touchStart',[{x:(hand.l+hand.r)/2,y:hand.t+5,id:1}])
    await page.waitForSelector('#driftPad.down',{timeout:2000})
    const active=await page.locator('#driftPad').evaluate(el=>getComputedStyle(el).backgroundColor)
    await press('touchEnd')
    await page.waitForSelector('#driftPad.down',{state:'detached',timeout:2000})
    assert.notEqual(await page.locator('#driftPad').evaluate(el=>getComputedStyle(el).backgroundColor),active)
  }
  async function choose(size,tag){
    await tap('sizePad')
    await page.locator('#touchSize[open]').waitFor()
    await page.keyboard.press('g')
    assert.equal(await page.locator('#garage[open]').count(),0)
    const id=size==='default'?'sizeDefault':'sizeLarge'
    await tap(id)
    assert.equal(await page.getAttribute('#'+id,'aria-pressed'),'true')
    assert.equal(await page.getAttribute('#'+(size==='default'?'sizeLarge':'sizeDefault'),'aria-pressed'),'false')
    const bounds=await page.locator('#touchSize').boundingBox()
    const {width,height}=page.viewportSize()
    assert(bounds.x>0 && bounds.y>0 && bounds.x+bounds.width<width && bounds.y+bounds.height<height)
    if(tag) await shot(tag)
    await tap('sizeDone')
    await page.waitForSelector('#touchSize[open]',{state:'detached'})
    await page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok(true)))))
    assert.equal(await page.locator('#hud .down').count(),0)
  }
  await load('default')
  const cases=[
    [390,844],[844,390],[360,640],[640,360],[320,568],[568,320],
    [390,844,{top:47,bottom:34}],[844,390,{left:47,right:47,bottom:21}],
    [360,640,{top:24,bottom:24}],[640,360,{left:24,bottom:18}],
    [568,320,{left:32,right:32,bottom:21}],
    [667,375],[525,720],[768,1024],[1024,768],[812,300,{left:44,right:44,bottom:21}],
    [844,270,{left:47,right:47,bottom:21}],[480,360],[600,560],[390,390],[414,896],[896,414]
  ]
  for(const size of ['default','large']){
    for (const [w,h,insets] of cases) await inspect(w,h,size,insets,cases.findIndex(c=>c[0]===w && c[1]===h)<10)
    if(size==='default') {
      await resize(640,360)
      const gas=await page.locator('#goPad').boundingBox()
      await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:gas.x+20,y:gas.y+20,id:1}]})
      await page.waitForSelector('#goPad.down')
      await resize(360,640)
      assert.equal(await page.locator('#hud .down').count(),0)
      await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
      await choose('large','portrait-picker')
      await resize(844,390)
      await load('large')
      console.log('Rotation while pressed and Large reload passed')
    }
  }
  for(const entry of checks.filter(t=>t.tag.includes('-default'))){
    const other=checks.find(t=>t.tag===entry.tag.replace('-default','-large'))
    for(const id of ['steerLeft','steerRight','brakePad','goPad','driftPad']){
      const a=entry.bounds[id],b=other.bounds[id]
      if(b.w*b.h<=a.w*a.h || b.h<=a.h) failures.push([entry.tag,id,'did not grow'])
    }
  }
  await resize(640,360)
  await tap('sizePad')
  await page.keyboard.press('Escape')
  await page.waitForSelector('#touchSize[open]',{state:'detached'})
  assert(await page.locator('#pause').isHidden())
  await choose('default','landscape-picker')
  await resize(390,844)
  await load('default')
  assert.deepEqual(errors,[])
  assert.deepEqual(failures,[])
  console.log(checks.length,'complete player layout checks, rotation and both saved selections passed')
} finally {
  writeFileSync(out+'/report.json',JSON.stringify({origin,checks,failures,errors},null,2))
  await browser?.close()
  server?.kill()
}
