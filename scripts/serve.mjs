// Built-in Node modules only. Bind exclusively to IPv4 loopback.
import { createServer } from 'node:http'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('../dist/', import.meta.url))
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
}
const server = createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
    const file = resolve(root, path === '/' ? 'index.html' : '.' + path)
    if (!file.startsWith(resolve(root) + sep)) throw Error()
    const body = await readFile(file)
    res.writeHead(200, {
      'Content-Type': types[extname(file)] ?? 'application/octet-stream',
      'Cache-Control': 'no-store',
    })
    res.end(body)
  } catch {
    res.writeHead(404).end('File not found')
  }
})
let port = Number(process.env.PORT || 4173)
const start = () => server.listen(port, '127.0.0.1')
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE' && port < 65535) {
    port++
    start()
  } else throw err
})
server.on('listening', () =>
  console.log('Open Roads: Bay Area  •  http://127.0.0.1:' + server.address().port + '/'),
)
if (!existsSync(resolve(root, 'index.html'))) {
  console.error('Missing dist/index.html. Run "npm ci && npm run build" first.')
  process.exit(1)
}
start()
