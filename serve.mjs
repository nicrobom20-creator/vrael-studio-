import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { studio } from './src/config.js'
const base = new URL(studio.url).pathname
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml',
  '.glb': 'model/gltf-binary',
  '.mp4': 'video/mp4',
}
createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname
  if (path === '/' || path === base.slice(0, -1)) {
    res.writeHead(302, { Location: base }).end()
    return
  }
  try {
    if (!path.startsWith(base)) throw Error()
    const file = 'dist/' + path.slice(base.length) + (path.endsWith('/') ? 'index.html' : '')
    const body = await readFile(file)
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'text/plain' }).end(body)
  } catch (e) {
    if (e.code === 'EISDIR') res.writeHead(302, { Location: path + '/' }).end()
    else {
      const page = await readFile('dist/404.html').catch(() => null)
      if (!page) res.writeHead(503, { 'Retry-After': '2' }).end('Build in progress')
      else res.writeHead(404, { 'Content-Type': types['.html'] }).end(page)
    }
  }
}).listen(4173, '127.0.0.1', () => console.log('http://127.0.0.1:4173' + base))
