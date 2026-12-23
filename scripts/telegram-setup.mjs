// Do not log request URLs, Bot API errors, chat contents, IDs or secret values.
const token = process.env.BOT_TOKEN?.trim()
async function telegram(method, body = {}) {
  const response = await fetch('https://api.telegram.org/bot' + token + '/' + method, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12000),
    redirect: 'error',
  })
  const data = await response.json()
  if (!response.ok || !data.ok) throw new Error()
  return data.result
}
async function check() {
  console.log('Worker credentials configured:', process.env.HAS_WORKER_CREDENTIALS === 'true')
  if (!token) return console.log('::warning::Set VRAEL_BOT_TOKEN in Actions secrets.')
  const bot = await telegram('getMe')
  if (bot.username?.toLowerCase() !== 'vraelstudio_bot') {
    return console.log('::warning::The configured token does not match @vraelstudio_bot.')
  }
  console.log('Verified @vraelstudio_bot')
  const info = await telegram('getWebhookInfo')
  if (info.url) return console.log('Webhook already registered. No changes made.')
  // Read only. No offset means that no updates are acknowledged.
  const updates = await telegram('getUpdates', { timeout: 0 })
  const owner = updates.some(({message: m}) =>
    m?.chat?.type === 'private' && m.chat.id === m.from?.id &&
    m.from.username?.toLowerCase() === 'vraelstudio' && /^\/start( |$)/.test(m.text))
  console.log('Owner started the bot in pending updates:', owner)
}
check().catch(() => {
  console.log('::error::Bot API verification failed. Check token and bot configuration.')
  process.exitCode = 1
})
