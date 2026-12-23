import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../worker/worker.js'
import { estimate } from '../src/pricing.js'
import { render } from '../src/pages.js'
import { projects, services, studio } from '../src/config.js'
const send = (text = 'Hello', file, ext = 'pdf', extra = {}, origin = 'https://test.invalid') => {
  const body = new FormData()
  body.set('message', text)
  if (file) body.set('file', new Blob([file]), 'file.' + ext)
  const request = new Request('https://local.invalid/', {
    method: 'POST',
    body,
    headers: { Origin: origin, 'Content-Length': '4096' },
  })
  return worker.fetch(request, {
    ORIGIN: 'https://test.invalid',
    RATE: { limit: async () => ({ success: true }) },
    BOT_TOKEN: 'test',
    CHAT_ID: 'test',
    ...extra,
  })
}
test('Both languages and all configured routes', () => {
  for (const l of [0, 1]) {
    for (const [path, item] of [
      [''],
      ['privacy/'],
      ['book/'],
      ['404.html'],
      ...projects.map((p) => ['projects/' + p.id + '/', p]),
      ...services.map((s) => ['services/' + s.id + '/', s]),
    ]) {
      const html = render(l, path, item)
      assert(!html.includes('undefined'))
      assert(html.includes('rel="canonical" href="' + studio.url + (l ? 'en/' : '') + path + '"'))
      assert.equal(html.match(/<h1[ >]/g).length, 1)
    }
  }
})
test('Launch pricing and no fabricated custom quotes', () => {
  assert.deepEqual(estimate([0, [], 0, 4]), { subtotal: 3000, savings: 900, total: 2100 })
  const startingPrices = [2100, 5880, 1050, 4410, 10290, 2940, null, 4200]
  startingPrices.forEach((price, product) => {
    assert.equal(estimate([product, [], 0, 4])?.total ?? null, price)
  })
  assert.equal(estimate([1, [1, 3], 1, 1]).total, 9275)
  assert.equal(estimate([6, [0], 0, 4]), null)
  assert.equal(estimate([0, [98], 0, 4]), null)
})
test('Worker rejects invalid submissions', async () => {
  assert.equal((await send('hi', null, 'txt', {}, 'https://unknown.invalid')).status, 403)
  assert.equal((await send('hi', null, 'txt', { BOT_TOKEN: '' })).status, 503)
  assert.equal(
    (await send('hi', null, 'txt', { RATE: { limit: () => ({ success: false }) } })).status,
    429,
  )
  assert.equal((await send('')).status, 400)
  assert.equal((await send('hello', 'invalid')).status, 415)
  assert.equal((await send('hello', 'invalid', 'exe')).status, 415)
})
test('Telegram replies, documents and long briefs', async (ctx) => {
  const stub = ctx.mock.method(globalThis, 'fetch', async () => Response.json({ ok: true }))
  for (const [message, file, action] of [
    ['Hi', null, 'sendMessage'],
    ['Hi', '%PDF-1', 'sendDocument'],
    ['a'.repeat(1500), '%PDF-1', 'sendMediaGroup'],
  ]) {
    assert.equal((await send(message, file)).status, 200)
    assert(stub.mock.calls.at(-1).arguments[0].endsWith('/' + action))
  }
  stub.mock.mockImplementation(async () => Response.json({ ok: false }))
  assert.equal((await send()).status, 502)
})
