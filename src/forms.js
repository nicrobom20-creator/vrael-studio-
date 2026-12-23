import { rates, starting, deal, money } from './pricing.js'
import { wizard } from './text.js'
export function forms(l, arrow, privacy, studio, booking = false) {
  const t = (r, e) => (l ? e : r)
  const options = (i) => wizard[i][l + 2].split('|')
  const inputs = (brief) => `
 <label>${t('Имя', 'Name')} *<input autocomplete="name" name="name" required pattern=".*\\S.*" maxlength="70"></label>
 ${brief ? '' : `<label>${t('Компания (необязательно)', 'Company (optional)')}<input name="company" autocomplete="organization" maxlength="85"></label>`}
 <label>Telegram<input name="telegram" placeholder="@username" pattern="@?[a-zA-Z0-9_]{5,32}" title="${t('От 5 до 32 латинских букв, цифр или знаков _', '5–32 letters, digits or underscores')}" maxlength="33"></label>
 <label>${t('Электронная почта', 'Email')}<input type="email" name="email" autocomplete="email" maxlength="125"></label>
 <small class="wide">${t('Укажите Telegram или электронную почту для ответа.', 'Please enter your Telegram or email so we can reply.')}</small>`
  const budget = `<label>${t('Бюджет', 'Budget')}<input name="budget" maxlength="60" placeholder="${t('Сумма и валюта или «Обсудим»', 'Amount and currency or “Flexible”')}"></label>`
  const consent = `<label class="wide consent"><input type="checkbox" required name="consent"><span>${t('Соглашаюсь на обработку данных согласно', 'I agree to data processing under the')} <a href="${privacy}" target="_blank">${t('политике конфиденциальности', 'privacy policy')}</a>.</span></label>`
  const result = `<div class="result wide" hidden tabindex="-1">
    <h3>${t('Заявка подготовлена', 'Your brief is ready')}</h3>
    <textarea readonly aria-label="${t('Текст заявки', 'Brief')}" rows="6"></textarea>
    <p>${t('Откройте чат с @' + studio.telegram + ' и нажмите «Отправить». Если текст не появился, скопируйте его. Файл приложите в чате.', 'Open the chat with @' + studio.telegram + ' and press Send. If the draft is missing, copy it here. Attach any files in the chat.')}</p>
    <div class="actions">
      <a class="btn send-tg" href="https://t.me/${studio.telegram}" target="_blank" rel="noreferrer">${t('Открыть Telegram', 'Open Telegram')} ${arrow()}</a>
      <button type="button" class="btn line" data-copy="">${t('Копировать', 'Copy')}</button>
      <a class="mail" href="mailto:${studio.email}">Email ${arrow()}</a>
    </div></div><output class="wide" aria-live="polite"></output>`
  const submit = t(
    studio.endpoint ? 'Отправить заявку' : 'Подготовить заявку',
    studio.endpoint ? 'Send request' : 'Prepare request',
  )
  const product = `<label class="${booking ? 'wide' : ''}">${t('Тип проекта', 'Project type')} *
    <select name="product" required><option value="">${t('Выберите', 'Choose')}</option>${options(0)
      .map((v, i) => `<option value="${i}">${v}${booking ? ' · ' + starting(i, l) : ''}</option>`)
      .join('')}</select></label>`
  if (booking)
    return `<section class="wrap booking">
    <div class="booking-copy">
      <div class="label">VRAEL / STUDIO</div>
      <h1>${t('Запись на консультацию', 'Book a consultation')}</h1>
      <p>${t('Предложите удобное время по Москве. Мы свяжемся с вами и подтвердим встречу.', 'Suggest a time in Moscow time. We’ll contact you to confirm the appointment.')}</p>
      <a class="rate" href="https://t.me/${studio.telegram}" target="_blank" rel="noreferrer">@${studio.telegram} ${arrow()}</a>
    </div>
    <form data-endpoint="${studio.endpoint}" method="post" class="fields" id="booking">
      ${product}
      <label>${t('Дата', 'Date')} *<input name="day" type="date" required></label>
      <label>${t('Время, МСК', 'Time, UTC+3')} *<input name="time" type="time" required></label>
      ${inputs(true)}
      <label class="wide">${t('Что хотите обсудить?', 'What would you like to discuss?')}<textarea name="note" rows="2" maxlength="700"></textarea></label>
      ${consent}
      <button type="submit" class="btn wide">${submit} ${arrow()}</button>
      ${!studio.endpoint ? `<small class="wide">${t('Следующий шаг — отправить заявку в Telegram или по почте.', 'Next, send your request via Telegram or email.')}</small>` : ''}
      ${result}
    </form>
  </section>`
  return `<section class="wrap block" id="brief"><div class="label">06 / PROJECT BUILDER</div><div class="panel">
 <div class="between"><span>${t('Конфигуратор проекта', 'Project planner')}</span><span id="counter"></span></div><progress max="6" value="1"></progress>
 <form data-endpoint="${studio.endpoint}" method="post" id="planner">${wizard
   .map(
     (step, i) =>
       `<fieldset ${i ? 'disabled hidden' : ''}><legend>${step[l]}</legend><div class="${i === 5 ? 'fields' : 'choices'}">${
         i < 4
           ? options(i)
               .map(
                 (v, n) =>
                   `<label><input type="${i === 1 ? 'checkbox' : 'radio'}" name="q${i}" value="${n}" ${i === 1 ? '' : 'required'}><span>${v}${i === 0 ? `<b>${starting(n, l)}</b>` : i === 1 ? `<b>+${money(rates.features[n], l)}</b>` : i === 2 ? `<b>×${rates.designFactors[n]}</b>` : ''}</span></label>`,
               )
               .join('')
           : i === 4
             ? budget
             : inputs(true) + consent
       }</div></fieldset>`,
   )
   .join('')}
 <div class="pricebox"><div><strong>${deal(l)}</strong><p>${t('Стартовые цены указаны со скидкой. Дополнения показаны до скидки. Срок согласуем после брифа. Расходы на домен, хостинг и платные API считаются отдельно.', 'Starting prices include the discount. Add-ons are listed before discount. We agree the schedule after reviewing your brief. Domain, hosting and paid APIs are separate.')}</p></div><div id="estimate" aria-live="polite"></div></div>
 <div class="actions"><button type="button" class="btn line" id="back" >${t('Назад', 'Back')}</button><button class="btn" id="next" data-submit="${submit}"></button></div>${result}</form></div></section>
 <section class="wrap block split" id="contact"><div><div class="label">07 / CONTACT</div><h2>${t('Что у вас за проект?', 'What are you building?')}</h2><p>${t('Расскажите, для кого он и что уже готово. Можно прислать пару строк, макет или подробное ТЗ.', 'Tell us who it’s for and what you have so far. A few lines, a mockup or a full brief all work.')}</p><a class="btn direct" href="book/">${t('Записаться на консультацию', 'Book a consultation')} ${arrow()}</a>
 <div class="contact-links">${studio.botReady ? `<a class="rate" target="_blank" rel="noreferrer" href="https://t.me/${studio.bot}?start=book">${t('Запись через бота', 'Telegram booking')} ${arrow()}</a>` : ''}<a class="rate" href="https://t.me/${studio.telegram}" target="_blank" rel="noreferrer">${t('Написать в Telegram', 'Chat on Telegram')} ${arrow()}</a><a href="#brief" class="rate">${t('Рассчитать стоимость', 'Get an estimate')} ${arrow('up')}</a></div></div>
 <form data-endpoint="${studio.endpoint}" method="post" class="fields" id="request">${inputs(false)}${product}${budget}
 <label class="wide">${t('Описание задачи', 'Project details')} *<textarea rows="3" required maxlength="1700" name="task"></textarea></label>
 <label class="wide file">${t('Прикрепить ТЗ', 'Attach brief')} · PDF / DOCX / TXT · 5 MB${studio.endpoint ? '' : `<small>${t('Файл нужно будет приложить к сообщению вручную.', 'Attach the file manually when sending the message.')}</small>`}<input type="file" name="file" accept=".pdf,.docx,.txt"></label>${consent}
 <button class="btn wide">${submit} ${arrow()}</button>${result}</form></section>`
}
