import { build } from 'esbuild'
import { cp, mkdir, writeFile, rm } from 'node:fs/promises'
import sharp from 'sharp'
import { studio, projects, services } from './src/config.js'
import { render } from './src/pages.js'

// The public build accepts only the verified menu flag and the Worker origin.
studio.botReady = process.env.VRAEL_BOT_READY === 'true'
if (process.env.VRAEL_ENDPOINT) {
  if (!/^https:\/\/vrael-contact\.[a-z0-9-]+\.workers\.dev$/.test(process.env.VRAEL_ENDPOINT))
    throw Error('Invalid Worker URL')
  studio.endpoint = process.env.VRAEL_ENDPOINT
}
const dir = 'dist/assets/'
await rm('dist', { recursive: true, force: true })
await cp('assets', dir, { recursive: true })
await cp('wishes', 'dist/wishes', { recursive: true })
// Keep the existing public quiz, without exposing application source files.
for (const file of [
  'index.html',
  'cafe',
  'cover.jpg',
  'yappo.webp',
  'OFL.txt',
  'onest-cyrillic-wght-normal.woff2',
  'onest-latin-wght-normal.woff2',
]) {
  await cp('yappo/' + file, 'dist/yappo/' + file, { recursive: true })
}
await writeFile('dist/.nojekyll', '')
await build({
  entryPoints: ['src/main.js'],
  outdir: dir,
  bundle: true,
  splitting: true,
  format: 'esm',
  target: 'es2022',
  minify: true,
})
await build({
  entryPoints: ['src/site.css'],
  outfile: dir + 'site.css',
  external: ['*.woff2', '*.webp'],
  bundle: true,
  minify: true,
})
for (const font of ['inter-tight', 'onest']) {
  const folder = 'node_modules/@fontsource-variable/' + font + '/'
  await cp(folder + 'LICENSE', dir + font + '-LICENSE.txt')
  for (const subset of ['latin', 'cyrillic'])
    await cp(
      folder + 'files/' + font + '-' + subset + '-wght-normal.woff2',
      dir + font + '-' + subset + '.woff2',
    )
}
await sharp('assets/titan.webp')
  .resize(800)
  .webp({ quality: 90 })
  .toFile(dir + 'titan-small.webp')
for (const [id, title, img] of [
  ['studio', 'VRAEL', 'titan.webp'],
  ['yappo', 'YAPPO', 'gamesy.webp'],
]) {
  const pic = await sharp('assets/' + img)
    .resize(620, 590, { fit: 'contain', background: '#00000000' })
    .png()
    .toBuffer()
  const bg = Buffer.from(
    `<svg width="1200" height="630" xmlns="http://www.w3.org/2000/svg"><defs><radialGradient id="a" cx="70%" r="65%"><stop stop-color="#153482"/><stop offset="1" stop-color="#07080a"/></radialGradient></defs><rect width="100%" height="100%" fill="#000"/><g fill="white" font-family="sans-serif" font-weight="bold"><text x="60" y="338" font-size="134" letter-spacing="-8">${title}</text><text x="70" y="410" font-size="35" letter-spacing="9">${id === 'studio' ? 'STUDIO' : 'VRAEL STUDIO'}</text></g></svg>`,
  )
  await sharp(bg)
    .composite([{ input: pic, left: 552, top: 20 }])
    .jpeg({ quality: 91 })
    .toFile(dir + id + '.jpg')
}
const urls = []
for (const l of [0, 1]) {
  for (const [path, item] of [
    [''],
    ['privacy/'],
    ['book/'],
    ...projects.map((p) => ['projects/' + p.id + '/', p]),
    ...services.map((s) => ['services/' + s.id + '/', s]),
  ]) {
    const part = (l ? 'en/' : '') + path
    await mkdir('dist/' + part, { recursive: true })
    await writeFile('dist/' + part + 'index.html', render(l, path, item))
    urls.push(studio.url + part)
  }
  await writeFile(l ? 'dist/en/404.html' : 'dist/404.html', render(l, '404.html'))
}
await writeFile('dist/robots.txt', 'User-agent: *\nAllow: /\nSitemap: ' + studio.url + 'sitemap.xml\n')
await writeFile(
  'dist/sitemap.xml',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    urls.map((u) => '<url><loc>' + u + '</loc></url>').join('') +
    '</urlset>',
)
