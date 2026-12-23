// For manual QA against scripts/serve.mjs, port 4397.
import { chromium } from 'playwright'
const browser = await chromium.launch({channel:'chrome',headless:true})
try {
  const page = await browser.newPage({viewport:{width:1360,height:820},deviceScaleFactor:1})
  page.on('pageerror',console.error)
  page.on('console',m=>{ if(m.type()==='error') console.error(m.text()) })
  await page.goto('http://127.0.0.1:4397/?test&place=Sierra%20Road%20Summit')
  await page.waitForFunction(()=>window.gameTest)
  const snap=async n=>page.screenshot({path:'../verification/view-'+n+'.png'})
  console.log(await page.evaluate(()=>window.gameTest.report()))
  await snap('summit')
  await page.keyboard.press('m')
  await snap('atlas')
  for (const [i,name] of ['Sierra Vista Preserve','Sierra Vista Loop'].entries()) {
    await page.fill('#search',name)
    await page.locator('#matches').getByRole('button',{name,exact:true}).click()
    await snap('select'+i)
    await page.click('#travel')
    await snap('start'+i)
    if(i && process.argv.includes('--drive')) {
      await page.evaluate(()=>window.gameTest.followRoute())
      for(const d of [4100,6200,10300,13680,13860,14100,15300,16200,17540,18200,19730]) {
        console.log(await page.evaluate(target=>{
          const sim=window.gameTest
          let car=sim.report()
          while(car.meters<target&&!car.complete) car=sim.replay(24,false)
          sim.draw()
          return [car.street, car.meters, car.y, car.resets]
        },d))
        await snap(d)
      }
    }
    await page.keyboard.press('m')
  }
} finally { await browser.close() }
