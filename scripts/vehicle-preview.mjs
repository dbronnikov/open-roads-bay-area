// Run after npm run build. Render the actual garage preview from two angles
// for side-by-side checks of silhouettes, glass, wheel fit and body seams.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'
const channel =
  process.env.CHANNEL ||
  (existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome') ? 'chrome' : 'chromium')
const server = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT: '0' } })
let browser
try {
  const [banner] = await once(server.stdout, 'data')
  const url = banner.toString().trim().split(' ').pop()
  const errors = []
  browser = await chromium.launch({ channel, headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 })
  page.on('pageerror', (err) => errors.push(String(err)))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto(url + '?test')
  await page.waitForFunction(() => window.gameTest)
  await page.keyboard.press('g')
  const preview = page.locator('#turntable')
  await preview.waitFor()
  const lineup = await page.evaluateHandle(async () => {
    await document.fonts.ready
    const w = 1580,
      row = 302,
      title = 108
    const sheet = document.createElement('canvas')
    const choices = Array.from(document.querySelectorAll('[data-vehicle]'))
    sheet.width = w
    sheet.height = title + row * choices.length
    const ctx = sheet.getContext('2d')
    ctx.imageSmoothingQuality = 'high'
    ctx.fillStyle = '#15142b'
    ctx.fillRect(0, 0, w, title)
    ctx.fillStyle = '#fff'
    ctx.font = 'italic 800 51px "Barlow Condensed"'
    ctx.fillText('OPEN ROADS', 45, 72)
    const offset = ctx.measureText('OPEN ROADS ').width
    ctx.fillStyle = '#ff997e'
    ctx.fillText('BAY AREA', 45 + offset, 72)
    ctx.fillStyle = '#76f6d9'
    ctx.font = '600 23px "IBM Plex Mono"'
    ctx.textAlign = 'right'
    ctx.fillText('GARAGE   /   ' + choices.length + ' CARS', w - 50, 66)
    ctx.textAlign = 'center'
    return {
      choices,
      sheet,
      capture(index, front) {
        const y = title + row * index
        const canvas = document.querySelector('#turntable')
        if (!front) {
          const gradient = ctx.createLinearGradient(0, y, 0, y + row)
          gradient.addColorStop(0, '#25223e')
          gradient.addColorStop(0.57, '#60445f')
          gradient.addColorStop(0.575, '#453952')
          gradient.addColorStop(1, '#191731')
          ctx.fillStyle = gradient
          ctx.fillRect(0, y, w, row)
          ctx.fillStyle = '#f7b59e'
          ctx.font = '600 18px "IBM Plex Mono"'
          ctx.fillText(document.querySelector('#vehicleMake').textContent.toUpperCase(), w / 2, y + 109)
          ctx.font = 'italic 800 41px "Barlow Condensed"'
          ctx.fillStyle = '#fff'
          ctx.fillText(
            document.querySelector('#vehicleName').textContent.toUpperCase().replace('135I', '135i'),
            w / 2,
            y + 158,
            365,
          )
          ctx.font = '600 19px Barlow'
          ctx.fillStyle = '#f3d7eb'
          ctx.fillText(document.querySelector('#vehicleEngine').textContent, w / 2, y + 207)
        }
        const height = row * 1.025,
          width = (height * canvas.width) / canvas.height
        const center = front ? w - 336 : 336
        ctx.save()
        ctx.beginPath()
        ctx.rect(center - 312, y, 624, row)
        ctx.clip()
        ctx.drawImage(canvas, center - width / 2, y + (row - height) / 2 - 13, width, height)
        ctx.restore()
      },
    }
  })
  const count = await lineup.evaluate((l) => l.choices.length)
  const rect = await preview.boundingBox()
  for (const front of [false, true]) {
    if (front) {
      const x = rect.x + rect.width * 0.34,
        y = rect.y + rect.height * 0.45
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + rect.width * 0.234, y, { steps: 3 })
      await page.mouse.up()
    }
    for (let i = 0; i < count; i++) {
      await lineup.evaluate((l, index) => l.choices[index].click(), i)
      await lineup.evaluate((l, [index, front]) => l.capture(index, front), [i, front])
    }
  }
  const png = await lineup.evaluate((l) => l.sheet.toDataURL().split(',')[1])
  assert.deepEqual(errors, [])
  await writeFile('lineup.png', Buffer.from(png, 'base64'))
  console.log('Rendered both angles for ' + count + ' cars in lineup.png')
} finally {
  await browser?.close()
  server.kill()
}
