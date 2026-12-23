import { webkit } from 'playwright'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const out='../verification/webkit'
mkdirSync(out,{recursive:true})
const server = spawn(process.execPath,['scripts/serve.mjs'],{env:{...process.env,PORT:'0'}})
const url = (await once(server.stdout,'data'))[0].toString().trim().split(' ').pop()
let browser
try{
  browser=await webkit.launch({headless:true,executablePath:process.env.PLAYWRIGHT_WEBKIT_PATH||undefined})
  console.log('WebKit version',browser.version())
  const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true,deviceScaleFactor:2})
  const errors=[]
  page.on('pageerror',e=>{console.log(e.message);errors.push(e.message)})
  const load=async size=>{
    await page.goto(url,{waitUntil:'domcontentloaded'})
    await page.waitForFunction(()=>!document.querySelector('#loading')||document.querySelector('#loading button'),null,{timeout:45000})
    assert(await page.locator('#loading').count()===0)
    await page.evaluate(()=>document.fonts.ready)
    assert.equal(await page.getAttribute('html','data-touch-size'),size)
  }
  const check=async tag=>{
    const box=await page.locator('#driftPad').boundingBox()
    assert(box && box.height>=44)
    await page.screenshot({path:out+'/'+tag+'.png',scale:'css'})
    console.log(tag,box)
    return box
  }
  await load('default')
  const a=await check('landscape')
  assert(a.height>=65)
  await page.tap('#sizePad')
  await page.tap('#sizeLarge')
  await page.tap('#sizeDone')
  const b=await check('landscape-large')
  assert(b.height>a.height+12)
  await page.setViewportSize({width:390,height:844})
  await load('large')
  const c=await check('portrait-large')
  await page.tap('#sizePad')
  await page.tap('#sizeDefault')
  await page.tap('#sizeDone')
  const d=await check('portrait')
  assert(c.height>d.height)
  await page.tap('#cameraPad')
  assert.equal(await page.getAttribute('#hud','data-camera'),'wide')
  await page.tap('#driftPad')
  assert.equal(await page.locator('#driftPad.down').count(),0)
  assert.deepEqual(errors,[])
  console.log('WebKit touch preset and rotation checks passed')
} finally {
  await browser?.close()
  server.kill()
}
