// Check settings during driving, when a second finger opens the picker.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { chromium } from 'playwright'
const server=spawn(process.execPath,['scripts/serve.mjs'],{env:{...process.env,PORT:'0'}})
let browser
try {
  const url=(await once(server.stdout,'data'))[0].toString().trim().split(' ').pop()
  browser=await chromium.launch({channel:'chrome'})
  const page=await browser.newPage({hasTouch:true,isMobile:true,viewport:{width:640,height:360}})
  const cdp=await page.context().newCDPSession(page)
  const step=n=>page.evaluate(n=>window.gameTest.advance(n),n)
  const point=async(id,i)=>{
    const r=await page.locator('#'+id).boundingBox()
    return {x:r.x+r.width/2,y:r.y+r.height/2,id:i}
  }
  const touch=(type,...points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points})
  await page.goto(url+'?test')
  await page.waitForSelector('#loading',{state:'detached',timeout:60000})
  const gas=await point('goPad',1), size=await point('sizePad',2)
  await touch('touchStart',gas)
  const moving=await step(100)
  assert(moving.speed>1 && moving.controls.gas)
  await page.keyboard.down('ArrowLeft')
  await touch('touchStart',gas,size)
  await touch('touchEnd',size)
  await page.waitForSelector('#touchSize[open]',{timeout:5000})
  await touch('touchEnd')
  const paused=await step(80)
  assert(paused.paused && paused.seconds===moving.seconds)
  assert.deepEqual(paused.controls,{steer:0,gas:false,brake:false,hand:false})
  await page.keyboard.up('ArrowLeft')
  await page.tap('#sizeLarge')
  await page.setViewportSize({width:360,height:640})
  assert(await page.isVisible('#sizeDone'))
  await page.keyboard.press('Escape')
  await page.waitForFunction(()=>!window.gameTest.report().paused)
  const again=await step(40)
  assert.deepEqual(again.controls,paused.controls)
  assert(again.seconds>paused.seconds && !(await page.isVisible('#pause')))
  await page.setViewportSize({width:640,height:360})
  await page.tap('#nav')
  await page.fill('#search','The Home Depot')
  await page.locator('#matches').getByRole('button',{name:'The Home Depot',exact:true}).first().tap()
  await page.tap('#route')
  for(const [width,height,insets] of [[640,360,{}],[844,390,{left:47,right:47,bottom:21}],[844,270,{left:47,right:47,bottom:21}]]) {
    await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets})
    await page.setViewportSize({width,height})
    await step(2)
    await page.waitForSelector('#cue:not([hidden])')
    const cue=await page.locator('#cue').boundingBox()
    const b=await page.locator('#driftPad').boundingBox()
    assert(cue.x+cue.width<b.x || cue.y+cue.height<b.y)
    await page.screenshot({path:'../verification/layout/route-'+width+'x'+height+'.png',scale:'css'})
  }
  console.log('Cleared held inputs, paused while sizing, retained size on rotate, resumed and displayed route clear of Handbrake')
}finally{ await browser?.close();server.kill() }
