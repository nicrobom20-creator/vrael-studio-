import { wizard } from './text.js'
import { rates, estimate, money } from './pricing.js'
import { studio } from './config.js'

// A consultation is a request. Slots are confirmed by the studio, not by the browser.
export function validAppointment(day, time, now = Date.now()) {
  const stamp = Date.parse(day + 'T' + time + ':00+03:00')
  return Number.isFinite(stamp) && stamp > now
}

export function setupForms(l, track, reduce) {
  const t = (ru, en) => (l ? en : ru)
  const options = (i) => wizard[i][l + 2].split('|')
  const labels = {
    name: t('Имя', 'Name'),
    company: t('Компания', 'Company'),
    telegram: 'Telegram',
    email: 'Email',
    budget: t('Бюджет', 'Budget'),
    task: t('Задача', 'Details'),
    note: t('Тема консультации', 'Topic'),
  }
  for (const form of document.forms) {
    const one = (s) => form.querySelector(s)
    const endpoint = form.dataset.endpoint
    const booking = form.id === 'booking'
    const planner = form.id === 'planner',
      steps = [...form.querySelectorAll('fieldset')]
    const next = one('#next'),
      back = one('#back'),
      result = one('.result'),
      status = one('output')
    const key = 'vrael:v1:' + form.id
    let step = 0,
      started = false
    const fields = [...form.querySelectorAll('input,textarea,select')].filter(
      (e) => e.name && !['file', 'consent'].includes(e.name),
    )
    const choice = (e) => ['radio', 'checkbox'].includes(e.type)
    function save() {
      const data = fields.filter((e) => !choice(e) || e.checked).map((e) => [e.name, e.value])
      try {
        sessionStorage.setItem(key, JSON.stringify({ data, step }))
      } catch {}
    }
    try {
      const draft = JSON.parse(sessionStorage.getItem(key))
      if (draft) {
        step =
          Number.isInteger(draft.step) && draft.step >= 0 && draft.step < steps.length ? draft.step : 0
        fields.forEach((e) => {
          if (choice(e)) e.checked = draft.data.some(([n, v]) => n === e.name && v === e.value)
          else e.value = draft.data.find(([n]) => n === e.name)?.[1] || ''
        })
      }
    } catch {}
    const get = (k) =>
      fields.filter((e) => e.name === k && (!choice(e) || e.checked)).map((e) => e.value.trim())
    const picks = () => [0, 1, 2, 3].map((i) => get('q' + i))
    function updateQuote() {
      if (!planner) return
      const [q0, q1, q2, q3] = picks(),
        box = one('#estimate')
      if (!q0.length) {
        box.textContent = ''
        return
      }
      const cost = estimate([q0[0], q1, q2[0] ?? 0, q3[0] ?? 4])
      box.replaceChildren()
      if (!cost) {
        box.textContent = t('Индивидуальная оценка', 'Custom quote')
        return
      }
      const info = document.createElement('small')
      info.textContent = money(cost.subtotal, l) + ' − ' + money(cost.savings, l)
      const sum = document.createElement('strong')
      sum.textContent = t('от ', 'from ') + money(cost.total, l)
      box.append(info, sum)
    }
    function transition(focus = true) {
      updateQuote()
      steps.forEach((s, i) => (s.disabled = s.hidden = i !== step))
      document.querySelector('#counter').textContent = '0' + (step + 1) + ' / 06'
      document.querySelector('#brief progress').value = step + 1
      back.hidden = !step
      next.textContent = step === 5 ? next.dataset.submit : t('Далее', 'Next') + ' →'
      result.hidden = true
      status.textContent = ''
      if (focus) {
        if (!reduce)
          steps[step].animate(
            [
              { opacity: 0, translate: '12px 0' },
              { opacity: 1, translate: '0 0' },
            ],
            { duration: 320 },
          )
        const legend = steps[step].querySelector('legend')
        legend.tabIndex = -1
        legend.focus({ preventScroll: true })
        if (form.getBoundingClientRect().top < 40) legend.scrollIntoView({ block: 'center' })
        save()
      }
    }
    if (planner) {
      transition(false)
      document.querySelectorAll('[data-product]').forEach((a) =>
        a.addEventListener('click', () => {
          step = 0
          transition(false)
          steps[0].querySelector('input[value="' + a.dataset.product + '"]').click()
        }),
      )
      back.onclick = () => {
        if (step) {
          step--
          transition()
        }
      }
    }
    const telegram = one('[name=telegram]'),
      email = one('[name=email]'),
      task = one('[name=task]'),
      file = one('[name=file]'),
      day = one('[name=day]'),
      time = one('[name=time]')
    if (booking) day.min = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10)
    form.addEventListener('input', (e) => {
      updateQuote()
      if (booking) time.setCustomValidity('')
      if (!started) {
        started = true
        track('form_start')
      }
      if (e.target === file) {
        const f = file.files[0]
        file.setCustomValidity(
          f && (f.size > 5242880 || !f.size || !/[.](pdf|docx|txt)$/i.test(f.name))
            ? t('Выберите PDF, DOCX или TXT до 5 МБ.', 'Choose a PDF, DOCX or TXT up to 5 MB.')
            : '',
        )
        file.reportValidity()
      }
      if (e.target === task)
        task.setCustomValidity(task.value.trim() ? '' : t('Опишите задачу', 'Describe your project'))
      telegram.setCustomValidity('')
      result.hidden = true
      status.textContent = ''
      save()
    })
    function format() {
      const lines = [
        booking
          ? t('Запись на консультацию VRAEL Studio', 'VRAEL Studio consultation')
          : t('Заявка VRAEL Studio', 'VRAEL Studio brief'),
      ]
      if (booking)
        lines.push(
          t('Удобное время', 'Preferred time') +
            ' — ' +
            day.value +
            ' ' +
            time.value +
            t(' МСК', ' UTC+3'),
        )
      if (planner) {
        const selected = picks()
        const names = t(
          ['Продукт', 'Функции', 'Дизайн', 'Сроки'],
          ['Product', 'Features', 'Design', 'Timing'],
        )
        selected.forEach((list, i) =>
          lines.push(
            names[i] + ' — ' + (list.map((n) => options(i)[n]).join(', ') || t('Обсудим', 'Flexible')),
          ),
        )
        const quote = estimate([selected[0][0], selected[1], selected[2][0], selected[3][0]])
        if (quote)
          lines.push(
            t('Ориентировочная стоимость', 'Estimate') +
              ' — ' +
              money(quote.total, l) +
              t(' (скидка ', ' (discount ') +
              rates.discount +
              '%)',
          )
        const days = rates.days[selected[0][0]]
        if (Number.isFinite(days)) lines.push(t('Срок в днях', 'Days') + ' — ' + days)
      } else lines.push(t('Продукт', 'Product') + ' — ' + options(0)[get('product')[0]])
      for (const [k, name] of Object.entries(labels)) {
        const value = get(k)[0]
        if (value) lines.push(name + ' — ' + value)
      }
      return lines.join('\n')
    }
    form.onsubmit = async (e) => {
      e.preventDefault()
      if (planner && step < 5) {
        step++
        transition()
        return
      }
      if (booking && !validAppointment(day.value, time.value)) {
        time.setCustomValidity(t('Выберите будущее время по Москве.', 'Choose a future time in UTC+3.'))
        time.reportValidity()
        return
      }
      if (!telegram.value && !email.value) {
        telegram.setCustomValidity(
          t('Укажите Telegram или электронную почту.', 'Enter Telegram or email.'),
        )
        telegram.reportValidity()
        return
      }
      if (form.getAttribute('aria-busy') === 'true') return
      const message = format()
      if (planner) track('planner_complete')
      function fallback() {
        result.hidden = false
        one('.result textarea').value = message
        one('.send-tg').href = 'https://t.me/' + studio.telegram + '?text=' + encodeURIComponent(message)
        one('.result .mail').href =
          'mailto:' + studio.email + '?subject=VRAEL%20Studio&body=' + encodeURIComponent(message)
        result.focus({ preventScroll: true })
        result.scrollIntoView({ block: 'nearest', behavior: reduce ? 'instant' : 'smooth' })
      }
      if (!endpoint) {
        fallback()
        return
      }
      result.hidden = true
      form.setAttribute('aria-busy', 'true')
      const body = new FormData()
      body.set('message', message)
      if (file?.files.length) body.set('file', file.files[0])
      const controls = [...form.elements].filter((el) => !el.disabled)
      controls.forEach((el) => (el.disabled = true))
      status.textContent = t('Отправка…', 'Sending…')
      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          body,
          signal: AbortSignal.timeout(25000),
        })
        if (!response.ok || (await response.json()).ok !== true) throw Error()
        track('form_sent')
        form.reset()
        result.hidden = true
        if (planner) {
          step = 0
          transition(false)
        }
        status.textContent = booking
          ? t(
              'Заявка доставлена. Дождитесь подтверждения времени от студии.',
              'Request delivered. The studio will confirm the time.',
            )
          : t('Заявка отправлена в Telegram студии.', 'Delivered to the studio Telegram chat.')
        try {
          sessionStorage.removeItem(key)
        } catch {}
      } catch {
        status.textContent = t(
          'Нет подтверждения доставки. Можно связаться напрямую.',
          'No delivery confirmation. Contact us directly.',
        )
        fallback()
      } finally {
        form.removeAttribute('aria-busy')
        controls.forEach((el) => (el.disabled = false))
        if (planner) steps.forEach((s, i) => (s.disabled = i !== step))
      }
    }
  }
}
