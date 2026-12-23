import { randomBytes } from 'node:crypto'
import { build } from 'esbuild'
import { studio } from '../src/config.js'

async function verifyOwner(api, supplied) {
  let id = supplied?.trim()
  if (!id) {
    // No offset: leave pending requests for Telegram to deliver when the webhook starts.
    const updates = await api('getUpdates', { timeout: 0 })
    const start = updates.find(
      ({ message: m }) =>
        m?.chat?.type === 'private' &&
        m.chat.id === m.from?.id &&
        m.from.username?.toLowerCase() === studio.telegram &&
        /^\/start( |$)/.test(m.text),
    )
    if (start) id = String(start.message.chat.id)
  }
  if (!id || !/^[1-9]\d{0,15}$/.test(id)) return
  const chat = await api('getChat', { chat_id: id })
  if (
    chat.type === 'private' &&
    String(chat.id) === id &&
    chat.username?.toLowerCase() === studio.telegram
  )
    return id
}

export async function installWorker(env, currentURL, api, notify) {
  const account = env.CLOUDFLARE_ACCOUNT_ID.trim()
  if (!/^[a-f0-9]{32}$/i.test(account)) throw new Error()
  const cf = async (path, method = 'GET', body) => {
    const res = await fetch(
      'https://api.cloudflare.com/client/v4/accounts/' + account + '/workers/' + path,
      {
        method,
        redirect: 'error',
        signal: AbortSignal.timeout(30000),
        headers: {
          Authorization: 'Bearer ' + env.CLOUDFLARE_API_TOKEN.trim(),
          ...(typeof body === 'string' ? { 'Content-Type': 'application/json' } : {}),
        },
        body,
      },
    )
    const json = await res.json()
    if (!res.ok || !json.success) throw new Error()
    return json.result
  }
  const { subdomain } = await cf('subdomain')
  if (!/^[a-z0-9-]+$/.test(subdomain || '')) throw new Error()
  const name = 'vrael-contact'
  const endpoint = 'https://' + name + '.' + subdomain + '.workers.dev'
  const url = endpoint + '/telegram'
  if (currentURL && currentURL !== url)
    return notify('Different Telegram webhook found. No changes made.')
  const owner = !currentURL || env.CHAT_ID ? await verifyOwner(api, env.CHAT_ID) : undefined
  if (!owner && (!currentURL || env.CHAT_ID)) {
    return notify(
      'Start the bot from the studio account and rerun the deployment. Check VRAEL_CHAT_ID if configured.',
    )
  }
  const key = randomBytes(32).toString('hex')
  const secret = (name, text) => ({ type: 'secret_text', name, text })
  const metadata = {
    main_module: 'worker.js',
    compatibility_date: '2025-08-01',
    bindings: [
      { type: 'plain_text', name: 'ORIGIN', text: new URL(studio.url).origin },
      { type: 'ratelimit', name: 'RATE', namespace_id: '32104', simple: { limit: 5, period: 60 } },
      secret('BOT_TOKEN', env.BOT_TOKEN.trim()),
      ...(owner ? [secret('CHAT_ID', owner)] : []),
      ...(!currentURL ? [secret('WEBHOOK_SECRET', key)] : []),
    ],
    keep_bindings: ['secret_text'],
  }
  const { outputFiles } = await build({
    entryPoints: ['worker/worker.js'],
    bundle: true,
    format: 'esm',
    write: false,
  })
  const data = new FormData()
  data.set('metadata', JSON.stringify(metadata))
  data.set(
    'worker.js',
    new Blob([outputFiles[0].contents], { type: 'application/javascript+module' }),
    'worker.js',
  )
  const script = 'scripts/' + name
  await cf(script, 'PUT', data)
  await cf(script + '/subdomain', 'POST', JSON.stringify({ enabled: true, previews_enabled: false }))
  if (!currentURL) {
    await api('setWebhook', {
      url,
      secret_token: key,
      allowed_updates: ['message'],
      drop_pending_updates: false,
    })
  }
  if ((await api('getWebhookInfo')).url !== url) throw new Error()
  await api('setMyCommands', {
    commands: [
      { command: 'start', description: 'Меню VRAEL Studio' },
      { command: 'book', description: 'Запись на консультацию' },
      { command: 'prices', description: 'Как согласовать стоимость' },
    ],
  })
  return endpoint
}
