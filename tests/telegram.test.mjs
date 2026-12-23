import assert from 'node:assert/strict'
import test from 'node:test'
import worker from '../worker/worker.js'
import { validAppointment } from '../src/brief.js'
import { render } from '../src/pages.js'
import { studio } from '../src/config.js'

const env = {
  BOT_TOKEN: 'test',
  CHAT_ID: '90',
  WEBHOOK_SECRET: 'webhook-test',
  RATE: { limit: () => ({ success: true }) },
}
const from = { id: 12345, username: 'tester' }
const request = (text, patch = {}, secret = env.WEBHOOK_SECRET) =>
  new Request('https://example.test/telegram', {
    method: 'POST',
    headers: { 'X-Telegram-Bot-Api-Secret-Token': secret },
    body: JSON.stringify({
      message: { message_id: 5, from, chat: { type: 'private', id: from.id }, text, ...patch },
    }),
  })
const telegram = (ctx) =>
  ctx.mock.method(globalThis, 'fetch', async () => Response.json({ ok: true, result: true }))
const body = (call) => JSON.parse(call.arguments[1].body)
test('Consultation requests use Moscow time and reject past slots', () => {
  const now = Date.parse('2026-03-01T10:00:00Z')
  assert.equal(validAppointment('2026-03-01', '13:00', now), false)
  assert.equal(validAppointment('2026-03-01', '13:01', now), true)
  assert.equal(validAppointment('', '', now), false)
  for (const lang of [0, 1]) {
    const html = render(lang, 'book/')
    assert(html.includes('name="day" type="date" required'))
    assert(html.includes('name="time" type="time" required'))
    assert(html.includes('https://t.me/' + studio.telegram))
  }
})
test('Telegram rejects forged requests and ignores groups and other bots', async (ctx) => {
  const stub = telegram(ctx)
  assert.equal((await worker.fetch(request('spam', {}, 'wrong'), env)).status, 403)
  await worker.fetch(request('spam', { chat: { type: 'group', id: 12345 } }), env)
  await worker.fetch(request('spam', { from: { ...from, is_bot: true } }), env)
  assert.equal(stub.mock.callCount(), 0)
})
test('Start and prices return the booking URL and negotiated terms', async (ctx) => {
  const stub = telegram(ctx)
  for (const command of ['/start book', '/book', '/prices']) {
    assert.equal((await worker.fetch(request(command), env)).status, 200)
    const sent = body(stub.mock.calls.at(-1))
    assert.equal(sent.reply_markup.inline_keyboard[0][0].web_app.url, studio.url + 'book/')
    assert.equal(sent.chat_id, from.id)
    if (command === '/prices') {
      assert.match(sent.text, /Цена договорная/)
      assert.doesNotMatch(sent.text, /₽|скидк|%/i)
    }
  }
})
test('Bot routes a private document to the pinned owner before confirming', async (ctx) => {
  const stub = telegram(ctx)
  await worker.fetch(request(undefined, { document: { file_id: 'file' } }), env)
  const [delivery, receipt] = stub.mock.calls
  assert(delivery.arguments[0].endsWith('/copyMessage'))
  assert.equal(body(delivery).chat_id, env.CHAT_ID)
  assert.equal(body(delivery).reply_markup.inline_keyboard[0][0].url, 'https://t.me/tester')
  assert.equal(body(receipt).chat_id, from.id)
  assert.match(body(receipt).text, /доставлено/)
})
test('Failed transfer does not tell the customer it succeeded', async (ctx) => {
  const stub = telegram(ctx)
  stub.mock.mockImplementationOnce(async () => Response.json({ ok: false }))
  await worker.fetch(request('Мой проект'), env)
  assert.match(body(stub.mock.calls.at(-1)).text, /не подтверждена/)
})

import { setup } from '../scripts/telegram-setup.mjs'
const token = '100000:' + 't'.repeat(35)
test('Configuration only updates the verified studio bot and never prints credentials', async (ctx) => {
  let output = {}
  const warn = (msg) => assert(!msg.includes(token))
  const save = (k, v) => (output[k] = v)
  const mock = ctx.mock.method(globalThis, 'fetch', async () =>
    Response.json({ ok: true, result: { username: 'another_bot' } }),
  )
  await setup({}, warn, save)
  assert.equal(mock.mock.callCount(), 0)
  await setup({ BOT_TOKEN: token }, warn, save)
  assert.equal(mock.mock.callCount(), 1)
  assert.deepEqual(output, {})
  mock.mock.mockImplementation(async (url) =>
    Response.json({
      ok: true,
      result:
        {
          getMe: { username: studio.bot },
          getWebhookInfo: { url: '' },
          getChatMenuButton: { web_app: { url: studio.url + 'book/' } },
          getMyDescription: { description: 'Existing' },
        }[url.split('/').pop()] || true,
    }),
  )
  await setup({ BOT_TOKEN: token }, warn, save)
  assert.deepEqual(output, { menu: 'true' })
  assert(mock.mock.calls.some((c) => c.arguments[0].endsWith('/setChatMenuButton')))
})
test('Worker deployment binds the verified account and registers a secret webhook without dropping pending leads', async (ctx) => {
  let output = {},
    webhookURL = '',
    secret,
    upload
  const mock = ctx.mock.method(globalThis, 'fetch', async (url, opts) => {
    const method = url.split('/').pop()
    if (url.startsWith('https://api.cloudflare.com/')) {
      if (opts.method === 'PUT') upload = JSON.parse(opts.body.get('metadata'))
      return Response.json({ success: true, result: { subdomain: 'test' } })
    }
    if (method === 'setWebhook') {
      const payload = JSON.parse(opts.body)
      assert.equal(payload.drop_pending_updates, false)
      webhookURL = payload.url
      secret = payload.secret_token
    }
    return Response.json({
      ok: true,
      result:
        {
          getMe: { username: studio.bot },
          getWebhookInfo: { url: webhookURL },
          getUpdates: [
            {
              message: {
                text: '/start',
                chat: { id: 99, type: 'private' },
                from: { id: 99, username: studio.telegram },
              },
            },
          ],
          getChat: { type: 'private', id: 99, username: studio.telegram },
          getChatMenuButton: { web_app: { url: studio.url + 'book/' } },
          getMyDescription: { description: 'Existing' },
        }[method] || true,
    })
  })
  const conf = { BOT_TOKEN: token, CLOUDFLARE_API_TOKEN: 'test', CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32) }
  await setup(conf, assert.fail, (k, v) => (output[k] = v))
  assert.equal(output.endpoint, 'https://vrael-contact.test.workers.dev')
  assert.equal(webhookURL, output.endpoint + '/telegram')
  assert.equal(upload.bindings.find((b) => b.name === 'WEBHOOK_SECRET').text, secret)
  assert.equal(upload.bindings.find((b) => b.name === 'CHAT_ID').text, '99')
  assert.equal(upload.bindings.find((b) => b.name === 'BOT_TOKEN').text, token)
  assert(!JSON.stringify(output).includes(token))
  assert(!mock.mock.calls.some((c) => c.arguments[0].endsWith('/sendMessage')))
})
