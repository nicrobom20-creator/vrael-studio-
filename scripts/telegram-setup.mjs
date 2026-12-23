// Runs only on the trusted main branch. Never output Telegram responses, IDs or request URLs.
import { appendFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { studio } from '../src/config.js'
import { booking, callTelegram } from '../worker/telegram.js'

export async function setup(env, notify, output) {
  const token = env.BOT_TOKEN?.trim()
  if (!token) return notify('Set VRAEL_BOT_TOKEN in Actions secrets. Direct booking is available.')
  if (!/^\d{5,16}:[A-Za-z0-9_-]{30,}$/.test(token))
    return notify('Expected a Telegram BotFather token in VRAEL_BOT_TOKEN.')
  const api = (method, body) => callTelegram(token, method, body)
  const bot = await api('getMe')
  if (bot.username?.toLowerCase() !== studio.bot)
    return notify('Token belongs to a different bot. No changes made.')
  const info = await api('getWebhookInfo')
  const cf = env.CLOUDFLARE_API_TOKEN && env.CLOUDFLARE_ACCOUNT_ID
  if (info.url && !cf)
    return notify('Existing Telegram webhook left in place. Check Worker configuration.')
  if (cf) {
    const { installWorker } = await import('./install-worker.mjs')
    const endpoint = await installWorker(env, info.url, api, notify)
    if (endpoint) output('endpoint', endpoint)
    else if (info.url) return
  } else {
    notify('Without Worker hosting, bookings use a Telegram draft. Chat forwarding is off.')
  }
  await api('setChatMenuButton', { menu_button: { type: 'web_app', ...booking } })
  const menu = await api('getChatMenuButton')
  if (menu.web_app?.url !== booking.web_app.url) throw new Error()
  output('menu', 'true')
  const description = await api('getMyDescription')
  if (!description.description) {
    await api('setMyDescription', {
      description:
        'VRAEL Studio • сайты, приложения и Telegram-боты. Нажмите «Старт», затем «Записаться» внизу чата. Выберите услугу, предложите время и отправьте заявку. Для связи напрямую — @vraelstudio.',
    })
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const warn = (msg) => console.log('::warning::' + msg)
  setup(process.env, warn, (key, value) => {
    appendFileSync(process.env.GITHUB_OUTPUT, key + '=' + value + '\n')
    console.log('::notice::Verified Telegram ' + key)
  }).catch(() =>
    warn(
      'Telegram setup incomplete. Verify credentials and service status. Direct chat remains available.',
    ),
  )
}
