import { webhook } from './telegram.js'
// Deploy separately. Only the public endpoint URL belongs in src/config.js.
const limit = 5 * 1024 * 1024
export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname === '/telegram') return webhook(request, env)
    const origin = request.headers.get('Origin')
    if (!env.ORIGIN || origin !== env.ORIGIN) return new Response(null, { status: 403 })
    const headers = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Cache-Control': 'no-store',
      Vary: 'Origin',
    }
    const reply = (status) => Response.json({ ok: status === 200 }, { status, headers })
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
    if (request.method !== 'POST') return reply(405)
    if (!env.CHAT_ID || !env.BOT_TOKEN || !env.RATE) return reply(503)
    const length = Number(request.headers.get('Content-Length'))
    if (!length || length > limit + 32768) return reply(413)
    if (!request.headers.get('content-type')?.startsWith('multipart/form-data;')) return reply(415)
    try {
      const { success } = await env.RATE.limit({
        key: request.headers.get('CF-Connecting-IP') || 'unknown',
      })
      if (!success) return reply(429)
      const form = await request.formData().catch(() => null)
      const message = form?.get('message'),
        file = form?.get('file')
      if (typeof message !== 'string' || !message.trim() || message.length > 3900) return reply(400)
      const body = new FormData()
      body.set('chat_id', env.CHAT_ID)
      let action = 'sendMessage'
      if (file != null) {
        if (!(file instanceof File) || !file.size || file.size > limit) return reply(400)
        const ext = file.name.toLowerCase().split('.').pop()
        const signature = new TextDecoder().decode(await file.slice(0, 5).arrayBuffer())
        if (
          !['pdf', 'docx', 'txt'].includes(ext) ||
          (ext === 'pdf' && !signature.startsWith('%PDF-')) ||
          (ext === 'docx' && !signature.startsWith('PK'))
        )
          return reply(415)
        if (ext === 'txt') {
          try {
            new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
          } catch {
            return reply(415)
          }
        }
        body.set('document', file, 'attachment.' + ext)
        if (message.length <= 1024) {
          action = 'sendDocument'
          body.set('caption', message)
        } else {
          action = 'sendMediaGroup'
          body.set('brief', new Blob([message], { type: 'text/plain' }), 'vrael.txt')
          body.set(
            'media',
            JSON.stringify([
              { type: 'document', media: 'attach://brief', caption: 'VRAEL Studio' },
              { type: 'document', media: 'attach://document' },
            ]),
          )
        }
      } else {
        body.set('text', message)
        body.set('link_preview_options', '{"is_disabled":true}')
      }
      const r = await fetch('https://api.telegram.org/bot' + env.BOT_TOKEN + '/' + action, {
        method: 'POST',
        body,
        redirect: 'error',
        signal: AbortSignal.timeout(20000),
      })
      return reply(r.ok && (await r.json()).ok === true ? 200 : 502)
    } catch {
      return reply(502)
    }
  },
}
