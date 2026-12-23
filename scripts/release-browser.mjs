// Verify the ordinary player entry with no debug flags or test-only methods.
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync, readdirSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const live = process.argv[2]
const out = '../verification/' + (live ? 'public' : 'local')
mkdirSync(out, { recursive: true })
const server = live ? undefined : spawn(process.execPath, ['scripts/serve.mjs'], {env:{...process.env,PORT:'0'}})
const url = live || (await once(server.stdout, 'data'))[0].toString().trim().split(' ').pop()
const origin = new URL(url).origin
const sha = buffer => createHash('sha256').update(buffer).digest('hex')
const entry = readdirSync('dist/assets').find(p=>/^index-.*\.js$/.test(p))
const css = readdirSync('dist/assets').find(p=>/^index-.*\.css$/.test(p))
const errors = [], files = new Set()
let browser
try {
  browser = await chromium.launch({channel:'chrome', headless:true})
  for (const phone of [false,true]) {
    const viewport = phone ? {width:390,height:844} : {width:1440,height:900}
    const page = await browser.newPage({viewport,hasTouch:phone,isMobile:phone,deviceScaleFactor:phone?2:1,serviceWorkers:'block'})
    page.on('pageerror',e=>errors.push(e.message))
    page.on('requestfailed',r=>errors.push([r.url(),r.failure()?.errorText]))
    page.on('response',r=>{
      if (r.status()>=400) errors.push([r.status(),r.url()])
      const u=new URL(r.url())
      if (u.protocol==='https:' || u.protocol==='http:') {
        if (u.origin!==origin) errors.push(['outside',u.origin])
        files.add(u.pathname)
      }
    })
    const response=await page.goto(origin+'/',{timeout:60000,waitUntil:'domcontentloaded'})
    assert.equal(response.status(),200)
    const asset = await page.locator('script[type=module][src]').getAttribute('src')
    console.log(origin,viewport,asset)
    assert.equal(new URL(asset,page.url()).pathname, '/assets/'+entry)
    await page.locator('#loading').waitFor({state:'detached', timeout:90000})
    await page.evaluate(()=>document.fonts.ready)
    assert.equal(await page.evaluate(()=>typeof window.gameTest),'undefined')
    assert.match(await page.innerText('#street'),/Ayer/)
    assert.doesNotMatch(await page.locator('body').textContent(), /\bDrift\b/i)
    assert.equal(await page.locator('#sizePad').isVisible(),phone)
    assert.equal(await page.locator('#touchSize').isVisible(),false)
    const pad=page.locator('#driftPad')
    assert.equal(await pad.getAttribute('aria-label'),'Handbrake')
    assert.equal(await pad.getAttribute('aria-keyshortcuts'),'Space')
    const shot = name => page.screenshot({path:out+'/'+name+'.jpg',quality:91,scale:'css'})
    await shot(phone?'phone':'desktop')
    const view = () => page.getAttribute('#hud','data-camera')
    const choose = selector => phone ? page.tap(selector) : page.click(selector)
    const driver = phone ? 'r1s' : 'z3m99'
    assert.equal(await view(), 'chase')
    if (phone) await choose('#openGarage')
    else await page.keyboard.press('g')
    await page.waitForSelector('#garage[open]')
    const ids = await page.locator('[data-vehicle]').evaluateAll(buttons=>buttons.map(b=>b.dataset.vehicle))
    assert.equal(new Set(ids).size,18)
    for (const id of ['z3m','e90','r1s','z06','evo9','crown','z3m99','sti04','gt310','nsx91']) assert(ids.includes(id))
    assert.equal(await page.textContent('#garageCount'),'18 cars')
    await choose('[data-vehicle="'+driver+'"]')
    await shot(driver+'-garage')
    await choose('#garageDrive')
    await page.waitForSelector('#garage',{state:'hidden'})
    const cycle = async name => {
      if (phone) await choose('#cameraPad')
      else await page.keyboard.press('c')
      assert.equal(await view(),name)
    }
    for (const name of ['wide','hood','cockpit']) await cycle(name)
    await page.waitForTimeout(300)
    await shot(driver+'-cockpit')
    await cycle('chase')
    console.log('Garage and all cameras passed', driver, ids)
    if (phone) {
      const cdp=await page.context().newCDPSession(page)
      const r = await pad.boundingBox()
      assert(r && r.width>=44 && r.height>=44 && r.x+r.width<=viewport.width && r.y+r.height<=viewport.height)
      const point = {x:r.x+r.width/2,y:r.y+r.height/2,id:1}
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]})
      await page.waitForSelector('#driftPad.down')
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
      await page.waitForSelector('#driftPad.down',{state:'detached'})
      await page.tap('#nav')
      await page.fill('#search','Home Depot')
      await page.locator('#matches').getByRole('button',{name:'The Home Depot',exact:true}).first().tap()
      await page.tap('#travel')
      await page.waitForFunction(()=>/Home Depot/i.test(document.querySelector('#street').textContent))
      await shot('phone-depot')
      console.log('Touch press, release and Home Depot passed')
    } else {
      assert.match(await page.innerText('#guide'),/Space\s+Handbrake/i)
      for (const file of ['assets/'+entry,'assets/'+css,'data/sign-survey.json','data/ramp-survey.json','data/physical-stops.manifest.json','data/regions/sierra-loop.json','data/foothills.bin']) {
        const res = await page.request.get(origin+'/'+file)
        assert(res.ok(),file)
        const digest = sha(await res.body())
        assert.equal(digest,sha(readFileSync('dist/'+file)),file)
        console.log('Matched SHA-256',file,digest)
      }
      if (!live) await page.context().setOffline(true)
      await page.keyboard.down('w')
      const waitMph = async minimum => page.waitForFunction(n=>+document.querySelector('#speed').textContent>=n,minimum)
      await waitMph(11)
      await page.keyboard.down('Space')
      await page.waitForFunction(()=>+document.querySelector('#speed').textContent<5)
      await page.keyboard.up('Space')
      await waitMph(11)
      await page.keyboard.up('w')
      await page.keyboard.press('m')
      await page.fill('#search','Sierra Road Summit')
      await page.locator('#matches').getByRole('button',{name:'Sierra Road Summit',exact:true}).click()
      await page.click('#travel')
      await page.waitForFunction(()=>/Sierra/.test(document.querySelector('#street').textContent))
      await shot('summit')
      console.log('Drive, Space press, release and summit passed')
    }
    await page.close()
  }
  for(const path of ['/assets/'+css,'/data/regions/sierra-loop.bin','/data/foothills.bin','/data/directory.json','/data/parking.json','/data/rail.json']) assert(files.has(path),path)
  assert.deepEqual(errors,[])
  console.log('Normal player entry passed at both sizes',files.size,'first-party files')
} finally {
  if (errors.length) console.log(errors)
  server?.kill()
  await browser?.close()
}
