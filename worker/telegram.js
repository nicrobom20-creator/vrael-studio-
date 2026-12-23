import { studio } from '../src/config.js'
import { starting } from '../src/pricing.js'
import { wizard } from '../src/text.js'

export const booking = { text: 'Записаться', web_app: { url: studio.url + 'book/' } }

export async function callTelegram(token, method, body = {}) {
  const response = await fetch('https://api.telegram.org/bot' + token + '/' + method, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
    redirect: 'error',
  })
  const data = await response.json()
  if (!response.ok || !data.ok) throw new Error('Telegram request failed')
  return data.result
}

function priceList() {
  const products = wizard[0][2].split('|')
  return products.map((name, i) => name + ' — ' + starting(i, 0)).join('\n')
}

const menu = {
  inline_keyboard: [
    [booking],
    [{ text: 'Рассчитать стоимость', url: studio.url + '#brief' }],
    [{ text: 'Написать студии', url: 'https://t.me/' + studio.telegram }],
  ],
}

export async function webhook(request, env) {
  if (request.method !== 'POST') return new Response(null, { status: 405 })
  if (
    !env.WEBHOOK_SECRET ||
    request.headers.get('X-Telegram-Bot-Api-Secret-Token') !== env.WEBHOOK_SECRET
  )
    return new Response(null, { status: 403 })
  if (!env.BOT_TOKEN || !env.CHAT_ID || !env.RATE) return new Response(null, { status: 503 })
  const update = await request.json().catch(() => null)
  const m = update?.message
  // Only process private messages signed by Telegram's webhook secret.
  if (
    !m ||
    m.chat?.type !== 'private' ||
    !Number.isSafeInteger(m.chat.id) ||
    m.from?.id !== m.chat.id ||
    m.from?.is_bot
  )
    return new Response()
  const chat = m.chat.id
  const send = (text, reply_markup) =>
    callTelegram(env.BOT_TOKEN, 'sendMessage', {
      chat_id: chat,
      text,
      reply_markup,
      link_preview_options: { is_disabled: true },
    })
  try {
    const { success } = await env.RATE.limit({ key: 'bot:' + chat })
    if (!success) return new Response()
    const command = m.text?.split(/[@\s]/)[0]
    if (['/start', '/help', '/book', '/prices'].includes(command)) {
      const intro =
        command === '/prices'
          ? priceList() + '\n\nДополнительные функции рассчитываем отдельно.'
          : 'VRAEL Studio\n\nВыберите услугу, дату и время по Москве через «Записаться». Мы подтвердим встречу в переписке.\n\nМожно отправить сюда описание проекта или файл. Бот передаст сообщение и ссылку для ответа студии.\n' +
            studio.url +
            'privacy/'
      await send(intro, menu)
    } else if (String(chat) === String(env.CHAT_ID)) {
      await send(
        'Это чат для заявок VRAEL Studio. Для ответа клиенту используйте контакт в заявке.',
        menu,
      )
    } else if (m.text || m.document || m.photo || m.voice || m.video || m.audio) {
      // copyMessage also works when Telegram hides the sender in forwarded messages.
      const user = m.from.username
      const contact = user ? 'https://t.me/' + user : 'tg://user?id=' + chat
      await callTelegram(env.BOT_TOKEN, 'copyMessage', {
        chat_id: env.CHAT_ID,
        from_chat_id: chat,
        message_id: m.message_id,
        reply_markup: {
          inline_keyboard: [[{ text: user ? 'Ответить @' + user : 'Ответить клиенту', url: contact }]],
        },
      })
      // A confirmation failure must not cause another copy of a delivered lead.
      await send(
        'Сообщение доставлено в VRAEL Studio. Если вы предложили время встречи, дождитесь подтверждения.',
        menu,
      ).catch(() => {})
    } else {
      await send('Отправьте описание проекта или воспользуйтесь формой записи.', menu)
    }
    return new Response()
  } catch {
    // Offer a direct route if the message can't be copied. Let Telegram retry on outages.
    try {
      await send('Доставка не подтверждена. Напишите напрямую @' + studio.telegram + '.', menu)
      return new Response()
    } catch {
      return new Response(null, { status: 503 })
    }
  }
}
