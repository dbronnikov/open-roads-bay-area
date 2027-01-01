#!/usr/bin/env node
// Bake crisp transparent studio WebP/PNG thumbnails for every registered car
// into public/data/car-thumbs/<id>.webp + public/data/car-thumbs/manifest.json.
//
// Usage:
//   npm run build && node scripts/bake-car-thumbs.mjs
// Options:
//   --only=s2000,gt310   Re-bake only specified vehicle IDs (merges into manifest.json)
//   --missing            Bake only cars missing from manifest.json / disk
//   --width=360          Output width in px (default 360)
//   --height=152         Output height in px (default 152)
//   --quality=0.9        WebP quality 0..1 (default 0.9)
//   --format=webp        webp (default) or png
//   --yaw=2.08           Camera yaw angle in radians (default 2.08, 3/4 side-front)

import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, unlink, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const rootDir = fileURLToPath(new URL('..', import.meta.url))
const distIndex = resolve(rootDir, 'dist/index.html')
const outDir = resolve(rootDir, 'public/data/car-thumbs')
const manifestPath = resolve(outDir, 'manifest.json')

function parseArgs(argv) {
  const opts = {
    only: null,
    missing: false,
    width: 360,
    height: 152,
    quality: 0.9,
    format: 'webp',
    yaw: 2.08,
  }
  for (const arg of argv) {
    if (arg === '--missing') {
      opts.missing = true
    } else if (arg.startsWith('--only=')) {
      opts.only = new Set(
        arg
          .slice('--only='.length)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      )
    } else if (arg.startsWith('--width=')) {
      opts.width = Math.max(80, Math.min(1024, Number(arg.slice('--width='.length)) || 360))
    } else if (arg.startsWith('--height=')) {
      opts.height = Math.max(40, Math.min(512, Number(arg.slice('--height='.length)) || 152))
    } else if (arg.startsWith('--quality=')) {
      opts.quality = Math.max(0.1, Math.min(1, Number(arg.slice('--quality='.length)) || 0.9))
    } else if (arg.startsWith('--format=')) {
      const fmt = arg.slice('--format='.length).toLowerCase()
      opts.format = fmt === 'png' ? 'png' : 'webp'
    } else if (arg.startsWith('--yaw=')) {
      const y = Number(arg.slice('--yaw='.length))
      if (Number.isFinite(y)) opts.yaw = y
    }
  }
  return opts
}

if (!existsSync(distIndex)) {
  console.error('Missing dist/index.html. Run "npm run build" before baking car thumbnails.')
  process.exit(1)
}

const opts = parseArgs(process.argv.slice(2))
const mime = opts.format === 'png' ? 'image/png' : 'image/webp'
const ext = opts.format === 'png' ? 'png' : 'webp'

const channel =
  process.env.CHANNEL ||
  (existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome') ? 'chrome' : 'chromium')

const server = spawn(process.execPath, [resolve(rootDir, 'scripts/serve.mjs')], {
  cwd: rootDir,
  env: { ...process.env, PORT: '0' },
})

let browser
const errors = []
try {
  const [banner] = await once(server.stdout, 'data')
  const url = banner.toString().trim().split(' ').pop() + '?test&bakeThumbs'
  browser = await chromium.launch({ channel, headless: true })
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 2,
  })
  page.on('pageerror', (err) => errors.push(String(err)))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })

  await page.goto(url, { waitUntil: 'load', timeout: 60000 })
  await page.waitForFunction(() => Boolean(window.__garageThumbBaker), null, { timeout: 60000 })

  const list = await page.evaluate(() => window.__garageThumbBaker.list())
  const registeredIds = new Set(list.map((item) => item.id))

  await mkdir(outDir, { recursive: true })

  let existingThumbs = {}
  if ((opts.only || opts.missing) && existsSync(manifestPath)) {
    try {
      const prev = JSON.parse(await readFile(manifestPath, 'utf8'))
      if (prev && typeof prev.thumbs === 'object') {
        // Keep only entries still registered in the live fleet.
        for (const [id, file] of Object.entries(prev.thumbs)) {
          if (registeredIds.has(id) && typeof file === 'string' && existsSync(resolve(outDir, file))) {
            existingThumbs[id] = file
          }
        }
      }
    } catch {
      existingThumbs = {}
    }
  }

  let targets = list
  if (opts.only) {
    targets = list.filter((item) => opts.only.has(item.id))
  } else if (opts.missing) {
    targets = list.filter((item) => !existingThumbs[item.id])
  }

  const thumbs = { ...existingThumbs }
  let totalBytes = 0
  let actualExt = ext

  if (targets.length === 0 && opts.missing) {
    console.log(`All ${list.length} registered car thumbnails are already up to date.`)
  } else {
    if (targets.length === 0) {
      console.error('No matching registered cars found to bake.')
      process.exit(1)
    }
    console.log(
      `Baking ${targets.length} car thumbnails (${opts.width}x${opts.height} ${opts.format.toUpperCase()}, yaw=${opts.yaw})...`,
    )

    for (let i = 0; i < targets.length; i++) {
      const car = targets[i]
      const dataUrl = await page.evaluate(
        ({ id, width, height, quality, mime, yaw }) =>
          window.__garageThumbBaker.bake(id, { width, height, quality, mime, yaw }),
        {
          id: car.id,
          width: opts.width,
          height: opts.height,
          quality: opts.quality,
          mime,
          yaw: opts.yaw,
        },
      )
      assert(dataUrl && dataUrl.startsWith('data:image/'), `Failed to bake thumbnail for ${car.id}`)
      const actualMime = dataUrl.slice('data:'.length, dataUrl.indexOf(';'))
      actualExt = actualMime === 'image/webp' ? 'webp' : 'png'
      const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1)
      const buf = Buffer.from(base64, 'base64')
      const filename = `${car.id}.${actualExt}`
      await writeFile(resolve(outDir, filename), buf)
      thumbs[car.id] = filename
      totalBytes += buf.length
      const idx = String(i + 1).padStart(String(targets.length).length, '0')
      console.log(
        `  [${idx}/${targets.length}] ${car.id.padEnd(20)} (${car.source.padEnd(10)}) -> ${filename} (${(buf.length / 1024).toFixed(1)} KB)`,
      )
    }
  }

  // Prune stale image files for removed/renamed cars so public/data/car-thumbs stays clean.
  const keepFiles = new Set(['manifest.json', ...Object.values(thumbs)])
  const entries = await readdir(outDir)
  let pruned = 0
  for (const name of entries) {
    if (!keepFiles.has(name) && /\.(webp|png)$/i.test(name)) {
      await unlink(resolve(outDir, name))
      pruned++
    }
  }

  // Sort manifest keys deterministically for clean diffs.
  const sortedThumbs = Object.fromEntries(Object.entries(thumbs).sort(([a], [b]) => a.localeCompare(b)))
  const manifest = {
    version: 1,
    width: opts.width,
    height: opts.height,
    format: actualExt,
    yaw: opts.yaw,
    count: Object.keys(sortedThumbs).length,
    thumbs: sortedThumbs,
  }
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n')

  assert.deepEqual(errors, [], `Console/page errors during thumbnail baking: ${errors.join('; ')}`)
  console.log(
    `Baked ${targets.length} thumbnails (${(totalBytes / 1024).toFixed(1)} KB written${pruned ? `, pruned ${pruned} stale` : ''}) -> public/data/car-thumbs/manifest.json (${manifest.count} total)`,
  )
} finally {
  if (errors.length) console.error('Errors:', errors)
  await browser?.close()
  server.kill()
}
