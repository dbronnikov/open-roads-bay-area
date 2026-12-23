// Check desktop parity with the exact v8 build in a separate, local checkout.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { chromium } from 'playwright'
import { writeFileSync } from 'node:fs'
const results = []
let browser
try {
  browser=await chromium.launch({channel:'chrome',headless:true})
  for(const cwd of ['../../public-signs/game','.']){
    const server=spawn(process.execPath,['scripts/serve.mjs'],{env:{...process.env,PORT:'0'},cwd})
    try {
      const url=(await once(server.stdout,'data'))[0].toString().trim().split(' ').pop()
      const page=await browser.newPage({viewport:{width:1440,height:900}})
      await page.goto(url+'?test')
      await page.waitForSelector('#loading',{state:'detached',timeout:60000})
      await page.evaluate(()=>document.fonts.ready)
      assert(await page.locator('#sizePad').isHidden())
      const views=[]
      for(const name of ['chase','wide','hood','cockpit']){
        if(name!=='chase') await page.keyboard.press('c')
        assert.equal(await page.getAttribute('#hud','data-camera'),name)
        const visible=await page.evaluate(()=>Array.from(document.querySelectorAll('#hud [id],#hud header,#hud aside,#credit')).map(el=>{
          const {x,y,width,height}=el.getBoundingClientRect()
          const css=getComputedStyle(el)
          return {id:el.id||el.tagName,x,y,width,height,color:css.color,font:css.font,display:css.display}
        }).filter(b=>b.width&&b.height))
        views.push({name,visible})
      }
      results.push(views)
      await page.close()
    } finally {server.kill()}
  }
  assert.deepEqual(results[0],results[1])
  writeFileSync('../verification/desktop-parity.json',JSON.stringify(results,null,2))
  console.log('All four desktop camera modes have identical visible HUD elements, bounds, typography and colors on v8 and the candidate.')
} finally {await browser?.close()}
