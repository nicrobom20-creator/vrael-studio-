import { rates, starting } from './pricing.js'
import { studio, services, projects } from './config.js'
import { lead, about, nav, processSteps, faq } from './text.js'
import { mark, arrow, letters, star } from './graphics.js'
import { forms } from './forms.js'
const num = (n) => String(n + 1).padStart(2, '0')
const root = new URL(studio.url).pathname
const asset = (f) => root + 'assets/' + f
const metal = (kind = '') =>
  `<div class="metal ${kind}" aria-hidden="true"><img src="${asset('titan.webp')}" srcset="${asset('titan-small.webp')} 800w, ${asset('titan.webp')} 1600w" sizes="(max-width: 700px) 96vw, 55vw" alt="" ${kind === 'heroArt' ? 'fetchpriority="high"' : 'loading="lazy"'}></div>`
export function render(l, path, data) {
  const t = (ru, en) => (l ? en : ru)
  const home = root + t('', 'en/')
  const alt = root + t('en/', '') + path
  const link = (section) => home + '#' + section
  const privacy = home + 'privacy/'
  const talk = t('Обсудить проект', 'Discuss a project')
  const work = t('Смотреть работы', 'View work')
  const open = t('Открыть', 'Open')
  const cta = (name = talk, to = link('contact'), cls = '', dir) =>
    `<a class="btn ${cls}" href="${to}">${name}${arrow(dir)}</a>`
  const brand = `<a class="brand" href="${home}">${mark}<span>VRAEL <em>Studio</em></span></a>`
  const lang = `<a class="lang" href="${alt}" hreflang="${t('en', 'ru')}" aria-label="RU / EN — ${t('English', 'Русский')}"><b>RU</b> / <b>EN</b></a>`
  const navlinks = nav.map(([id, ...n]) => `<a href="${link(id)}">${n[l]}</a>`).join('')
  const header = `<header class="wrap between">${brand}<nav>${navlinks}</nav><div class="right">${lang}${cta(t('Связаться', 'Contact'), link('contact'), 'line')}<button class="burger" aria-controls="menu" aria-expanded="false" aria-label="${t('Меню', 'Menu')}"><i></i><i></i></button></div></header>
 <nav id="menu" hidden>${navlinks}<a href="${link('brief')}">${t('Рассчитать стоимость', 'Get an estimate')}</a><a href="${link('lab')}">VRAEL LAB</a>${cta()}</nav>`
  const footer = `<footer><div class="wrap"><div class="between">${brand}${lang}<a class="top" href="#top">${t('Наверх', 'Back to top')} ${arrow('up')}</a></div>
 <div class="footgrid"><div>${navlinks}</div><div><a href="${link('lab')}">VRAEL LAB</a><a href="${link('brief')}">${t('Конфигуратор', 'Project planner')}</a><a href="${link('contact')}">${talk}</a><a href="${home}book/">${t('Консультация', 'Consultation')}</a></div>
 <div><a href="https://t.me/${studio.telegram}" target="_blank">Telegram ${arrow()}</a><a href="https://t.me/${studio.channel}" target="_blank">${t('Канал студии', 'Studio channel')} ${arrow()}</a>${studio.socials.map((s) => `<a href="${s.url}">${s.name}</a>`).join('')}<span><a href="mailto:${studio.email}">${studio.email}</a><button type="button" class="copy" aria-label="${t('Копировать почту', 'Copy email')}" data-copy="${studio.email}">⧉</button></span></div>${metal('endArt')}</div>
 <div class="massive" aria-hidden="true">${letters('VRAEL')}</div><div class="between"><span>© ${new Date().getFullYear()} VRAEL Studio</span><a href="${privacy}">${t('Политика конфиденциальности', 'Privacy policy')}</a></div></div></footer>
 <div id="toast" role="status"></div><div class="pointer" aria-hidden="true"></div>`
  const title = (label, h, text = '') =>
    `<div class="heading"><div><div class="label">${label}</div><h2>${h}</h2></div>${text ? `<p>${text}</p>` : ''}</div>`
  const hero = `<div id="intro" hidden><div>${mark.replace('<path', '<defs><linearGradient id="silver" x2="1" y2="1"><stop stop-color="#fff"/><stop offset=".5" stop-color="#7489a3"/><stop offset=".7" stop-color="white"/><stop offset="1" stop-color="#4169ff"/></linearGradient></defs><path')}<span>VRAEL STUDIO</span><progress max="2" value="0"></progress></div><button>${t('Пропустить', 'Skip')} ${arrow()}</button></div>
 <section class="hero">
  <div class="stage wrap">
   <div class="portal">
     <div class="vault">
      <picture><source media="(max-width:760px)" srcset="${asset('arc-s.webp')}"><img fetchpriority="high" src="${asset('arc.webp')}" width="1280" height="1280" alt="" class="arc"></picture>
      <div class="atmosphere"></div>
      <div class="reflection" aria-hidden="true"></div>
      <div class="emblem">${metal('heroArt')}</div>
     </div>
     <button class="rotate-logo" aria-label="${t('Повернуть объёмный знак V', 'Rotate 3D logo')}" type="button"></button>
   </div>
   <div class="mast">
     <h1 aria-label="VRAEL Studio"><span>VR<i>A</i>EL${star}</span> <span>STUDIO</span></h1>
     <p>${t('Создаём сайты, приложения и&nbsp;Telegram Mini&nbsp;Apps для бизнеса.', 'We design and build websites, mobile apps and Telegram Mini Apps.')}</p>
     <div class="actions">${cta()}${cta(work, link('projects'), 'line', 'down')}</div>
   </div>
   <div class="meta between"><button class="reel"><svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="23" fill="none" stroke="currentColor"/><path d="M20 17L31 24L20 31Z" fill="currentColor"/></svg><span>Showreel</span><small>00:16</small></button><a href="#projects" aria-label="${t('Листать к проектам', 'Scroll to work')}">${arrow('down')}</a><button class="sound" aria-pressed="false"><span class="wave">${[6, 14, 20, 9, 16, 22, 12, 6].map((n, i) => `<i style="height:${n}px;animation-delay:-${i * 0.23}s"></i>`).join('')}</span><span>${t('Звук выкл', 'Sound off')}</span></button></div>
  </div>
 </section>
 <dialog id="reel" aria-label="VRAEL Studio Showreel"><button aria-label="${t('Закрыть', 'Close')}">×</button><video controls playsinline preload="none" src="${asset('reel.mp4')}" aria-label="VRAEL Studio Showreel"></video></dialog>
 `
  function cover(p, large = false) {
    return `<div class="cover" style="view-transition-name:cover-${p.id}"><div class="orbit"></div><div class="covertext"><div class="label">${p.category}</div><${large ? 'h1' : 'h3'}>${p.name}</${large ? 'h1' : 'h3'}><p>${p.title[l]}</p>${large ? '' : `<span class="btn line">${t('Смотреть кейс', 'View case')} ${arrow()}</span>`}</div>
  <div class="showcase">${p.screens[1] ? `<div class="device far"><img src="${asset(p.screens[1][0])}" loading="lazy" alt=""></div>` : ''}<div class="device near"><img src="${asset(p.screens[0][0])}" alt="${p.screens[0][1 + l]}" ${large ? '' : 'loading="lazy"'}></div>
  ${p.mascot ? `<img class="mascot" loading="lazy" src="${asset(p.mascot)}" alt="">` : ''}
  <div class="soundcard"><span class="mic">●</span>${Array.from({ length: 29 }, (_, i) => `<i style="height:${4 + Math.sin(i * i) ** 2 * 25}px"></i>`).join('')}</div></div></div>`
  }
  const demo = (p) =>
    p.id === 'yappo'
      ? `<button class="try" aria-haspopup="dialog"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5 3V21L21 12Z"/></svg>${t('Пройти мини-урок', 'Try a lesson')}</button>`
      : ''
  const trial = `<dialog id="lesson" aria-label="${t('Мини-урок Yappo', 'Yappo mini lesson')}" data-lenis-prevent>
    <div><div class="between"><div class="lessonCount"></div><button class="dismiss" aria-label="${t('Закрыть', 'Close')}">×</button></div>
    <img alt="" width="90" height="90" loading="lazy" src="${asset('yappo.svg')}">
    <h3 lang="en" tabindex="-1" class="phrase"></h3><p class="task"></p>
    <div class="answers"></div>
    <div role="status" class="feedback"></div><button hidden class="continue"></button></div>
  </dialog>`
  function portfolio() {
    return `<section class="wrap block" id="projects"><div class="workhead"><h2>${t('Избранные проекты', 'Selected work')}</h2><span aria-hidden="true">01</span></div>
    ${projects
      .map(
        (p) => `<article><a class="project" href="${home}projects/${p.id}/">${cover(p)}</a>
      <div class="projectbody"><p>${p.description[l]}</p><div class="actions">${demo(p)}${cta(open + ' ' + p.name, p.link, 'line')}</div></div></article>`,
      )
      .join('')}</section>`
  }
  const sculpture = (id) =>
    id !== 'process'
      ? `<div class="sculpt object" aria-hidden="true" data-mode="${id}"><img width="960" height="960" loading="lazy" src="${asset(id + '-obj.webp')}" alt=""></div>`
      : `<div class="sculpt" data-mode="${id}" aria-hidden="true">${Array.from({ length: 8 }, (_, i) => `<i style="--i:${i}"></i>`).join('')}</div>`
  const rate = (s) =>
    s.id in rates.serviceProduct
      ? `<a href="${link('brief')}" class="rate" data-product="${rates.serviceProduct[s.id]}">${starting(rates.serviceProduct[s.id], l)} ${arrow('down')}</a>`
      : ''
  function offerings() {
    return `<section class="wrap block" id="services">${title('02 / EXPERTISE', t('Что мы создаём', 'What we build'))}<a href="#brief" class="fees">${t('Рассчитать стоимость', 'Get an estimate')} ${rates.discount ? `<span>−${rates.discount}%</span>` : ''} ${arrow('down')}</a><div class="split"><div class="display">${sculpture(services[0].id)}</div><div>${services.map((s, i) => `<div class="service" data-id="${s.id}"><button aria-expanded="${!i}"><small>${num(i)}</small>${s.title[l]}<span>+</span></button><div class="expand"><div><p>${s.summary[l]}</p>${rate(s)}<a class="more" href="${home}services/${s.id}/">${t('Подробнее', 'Explore')} ${arrow()}</a></div></div></div>`).join('')}</div></div></section>`
  }
  const lab = `<section id="lab" class="wrap block">${title('03 / INTERACTIVE', 'VRAEL LAB')}<div class="labstage"><div class="readout" aria-hidden="true">V—02 / <span>TITANIUM</span></div>
 <div class="experiment" data-lenis-prevent-touch tabindex="0" role="group" aria-label="${t('Вращение стрелками клавиатуры или перетаскиванием', 'Rotate with arrow keys or drag')}">${metal('labArt')}<div class="dust"></div></div>
 <div class="controls"><div class="label">${t('Материал', 'Material')}</div><div class="buttons">${['Титан', 'Стекло', 'Хром'].map((m, i) => `<button data-material="${i}" aria-pressed="${!i}">${t(m, ['Titanium', 'Glass', 'Chrome'][i])}</button>`).join('')}</div>
 <div class="label">${t('Подсветка', 'Light')}</div><div class="buttons colors">${['#4169ff', '#37efde', '#ff783e', '#ffffff'].map((c, i) => `<button aria-label="${t(['Синий', 'Бирюзовый', 'Оранжевый', 'Белый'][i], ['Blue', 'Turquoise', 'Orange', 'White'][i])}" style="--swatch:${c}" data-color="${c}" aria-pressed="${!i}"></button>`).join('')}</div>
 <label>${t('Отражения', 'Reflections')}<input type="range" id="exposure" min="35" max="190" value="100"></label>
 <div class="buttons"><button id="particles" aria-pressed="false">${t('Частицы', 'Particles')}</button><button id="typefx" aria-pressed="false">Aa</button><button id="reset">${t('Сброс', 'Reset')}</button></div>
 </div><span class="hint">${t('Вращайте объект мышью, касанием или стрелками', 'Drag or use arrow keys to rotate')}</span></div></section>`
  const story = `<section class="wrap block" id="studio"><div class="detailPlate" aria-hidden="true"></div>${title('04 / STUDIO', t('О студии', 'The studio'))}<p>${about[l]}</p><div class="skills">${['Strategy', 'Design', 'Development', 'Artificial Intelligence', 'Motion', 'Engineering'].map((x, i) => `<span style="--i:${i}">${x}</span>`).join('')}${metal('studioArt')}</div></section>
 <section class="wrap block" id="process">${title('05 / WORKFLOW', t('Процесс работы', 'Our process'))}<div class="split"><div class="display build-stage"><div class="phase" aria-hidden="true">01 / 08</div>${sculpture('process')}</div><div>${processSteps.map((step, i) => `<div class="step"><h3><small>${num(i)}</small>${step[l]}</h3><p>${step[l + 2]}</p></div>`).join('')}</div></div></section>`
  const questions = `<section id="faq" class="wrap block split"><h2>FAQ</h2><div>${faq.map((q) => `<details><summary>${q[l]}</summary><p>${q[2 + l]}</p></details>`).join('')}</div></section>`
  const back = cta(t('На главную', 'Home'), home, 'line', 'up')
  function casePage(p) {
    const next = projects[(projects.indexOf(p) + 1) % projects.length]
    return `<article class="case">${cover(p, true)}<div class="wrap block"><div class="projectbody"><p>${p.description[l]}</p><div class="actions">${demo(p)}${cta(open + ' ' + p.name, p.link)}</div></div><div class="tags">${p.tags.map((x) => `<span>${x}</span>`).join('')}</div>
 ${p.sections.map(([ru, en, a, b], i) => `${i === 5 ? `<section class="gallery"><h2>${t('Интерфейсы', 'Interfaces')}</h2><div>${p.screens.map((s) => `<button><img loading="lazy" src="${asset(s[0])}" alt="" data-label="${s[l + 1]}"><span>${s[l + 1]} ${arrow()}</span></button>`).join('')}</div></section>` : ''}${i === 5 && p.video ? `<section class="film"><div><div class="label">IN MOTION</div><h2>${t('От текста к голосу', 'From text to voice')}</h2><p>${t('Ученик переключается между кафе и аэропортом, а затем открывает голосовой режим. Запись экрана без звука.', 'A learner switches between a café and an airport, then opens voice mode. Silent screen recording.')}</p></div><video controls playsinline preload="none" muted poster="${asset(p.screens[2][0])}" src="${asset(p.video)}" aria-label="${t('Демонстрация диалогов', 'Conversation demo')}"></video></section>` : ''}<section class="chapter"><h2><small>${num(i)} / </small>${t(ru, en)}</h2><p>${t(a, b)}</p></section>`).join('')}
 <div class="actions">${cta(open + ' ' + p.name, p.link)}${p.id === 'yappo' ? cta(t('Видео в кофейне', 'Café videos'), root + 'yappo/cafe/', 'line') : ''}${p === next ? cta(t('К проектам', 'Back to projects'), link('projects'), 'line') : cta(next.name, home + 'projects/' + next.id + '/', 'line')}</div></div></article>
 <dialog id="lightbox" aria-label="${t('Галерея проекта', 'Project gallery')}"><button aria-label="${t('Закрыть', 'Close')}">×</button><img alt=""><button aria-label="${t('Назад', 'Previous')}">←</button><button aria-label="${t('Далее', 'Next')}">→</button></dialog>`
  }
  let heading = studio.seo[l],
    desc = lead[l],
    body
  if (!path)
    body =
      hero +
      portfolio() +
      offerings() +
      lab +
      story +
      forms(l, arrow, privacy, studio) +
      questions +
      (projects.some((p) => p.id === 'yappo') ? trial : '')
  else if (path === 'book/') {
    heading = t('Запись на консультацию', 'Book a consultation') + ' | VRAEL Studio'
    desc = t(
      'Обсудите свой проект с VRAEL Studio. Выберите услугу, дату и время по Москве.',
      'Discuss your project with VRAEL Studio. Choose a service and suggest a date and time.',
    )
    body = forms(l, arrow, privacy, studio, true)
  } else if (path.startsWith('projects/')) {
    heading = data.name + ' — ' + data.title[l] + ' | VRAEL Studio'
    desc = data.description[l]
    body = casePage(data) + (data.id === 'yappo' ? trial : '')
  } else if (path.startsWith('services/')) {
    heading = data.title[l] + ' | VRAEL Studio'
    desc = data.summary[l]
    body = `<section class="wrap inside split"><div><div class="label">${data.stack}</div><h1>${data.title[l]}</h1><p>${desc}</p><p>${data.detail[l]}</p>${rate(data)}<div class="actions">${cta()}${cta(t('Собрать бриф', 'Create a brief'), link('brief'), 'line')}</div></div><div class="display">${sculpture(data.id)}</div></section><div class="wrap related">${services
      .filter((s) => s !== data)
      .map((s) => `<a href="${home}services/${s.id}/">${s.title[l]} ${arrow()}</a>`)
      .join('')}</div>`
  } else if (path === 'privacy/') {
    heading = t('Политика конфиденциальности', 'Privacy policy')
    desc = t('Как VRAEL Studio обрабатывает заявки.', 'How VRAEL Studio handles enquiries.')
    body = `<section class="wrap inside"><h1>${heading}</h1>${(l
      ? [
          'VRAEL Studio uses your name, contact information, preferred appointment time, project details and optional attachment to respond and prepare an estimate. Please do not include sensitive information.',
          'Draft text stays in session storage until the tab closes. Files are not stored in the draft. The site remembers that you have seen the introduction.',
          studio.endpoint
            ? 'On submission, the server forwards your request and optional file to the studio via Telegram Bot API.'
            : 'Drafts stay on your device until you open a chat or email. The link contains your draft and can appear in the browser history. Press Send in the app to deliver it. Attach files there.',
          'Telegram and your mail provider process messages under their own terms. We retain enquiries during our discussion and remove them when no longer needed unless retention is required by law. GitHub Pages may log technical requests. Contact us for access, correction, erasure or withdrawal of consent.',
        ]
      : [
          'VRAEL Studio использует имя, контактные данные, удобное время, описание проекта и приложенный файл для ответа на запрос и подготовки оценки. Не передавайте конфиденциальные сведения.',
          'Текст черновика хранится в браузере до закрытия вкладки. Файлы в черновике не сохраняются. Сайт запоминает просмотр заставки.',
          studio.endpoint
            ? 'При отправке сервер передаёт заявку и вложение студии через Telegram Bot API.'
            : 'Черновик остаётся на устройстве до открытия чата или письма. Текст передаётся в ссылке и может сохраниться в истории браузера. Для доставки нажмите «Отправить» в приложении. Вложение добавьте в переписке.',
          'Telegram и почтовый сервис обрабатывают сообщения по своим правилам. Мы храним заявки на время обсуждения и удаляем, когда они больше не нужны, если закон не требует иного. GitHub Pages может вести технические журналы запросов. Для доступа, исправления, удаления данных или отзыва согласия напишите нам.',
        ]
    )
      .map((p) => `<p>${p}</p>`)
      .join('')}<a class="mail" href="mailto:${studio.email}">${studio.email}</a></section>`
  } else {
    heading = '404 — VRAEL Studio'
    body = `<section class="inside wrap split"><div><h1>404</h1><p>${t('Страница не найдена.', 'Page not found.')}</p>${back}</div>${metal('errorArt')}</section>`
  }
  const canonical = studio.url + (l ? 'en/' : '') + path
  const og = studio.url + 'assets/' + (data?.screens ? 'yappo' : 'studio') + '.jpg'
  return `<!doctype html><html lang="${l ? 'en' : 'ru'}"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">${path === '404.html' ? '<meta name="robots" content="noindex">' : ''}<meta name="theme-color" content="#07080A">
 <title>${heading}</title><meta name="description" content="${desc}"><link rel="canonical" href="${canonical}">${['ru', 'en'].map((a, i) => `<link rel="alternate" hreflang="${a}" href="${studio.url}${i ? 'en/' : ''}${path}">`).join('')}
 <meta property="og:title" content="${heading}"><meta property="og:type" content="website"><meta property="og:locale" content="${t('ru_RU', 'en_US')}"><meta property="og:description" content="${desc}"><meta property="og:url" content="${canonical}"><meta property="og:image" content="${og}"><meta name="twitter:card" content="summary_large_image">
 ${!path ? `<link rel="preload" href="${asset('arc-s.webp')}" as="image" media="(max-width: 760px)" fetchpriority="high"><link rel="preload" href="${asset('arc.webp')}" as="image" media="(min-width: 761px)" fetchpriority="high">` : ''}
 <link rel="icon" href="${asset('v.svg')}"><link rel="preload" href="${asset('inter-tight-latin.woff2')}" as="font" type="font/woff2" crossorigin>
 <link rel="preload" href="${asset('onest-latin.woff2')}" as="font" type="font/woff2" crossorigin>
 ${!l ? `<link rel="preload" href="${asset('onest-cyrillic.woff2')}" as="font" type="font/woff2" crossorigin>` : ''}
 <link rel="stylesheet"  href="${asset('site.css?v=7')}">
 <script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': data?.screens ? 'CreativeWork' : data ? 'Service' : path ? 'WebPage' : 'Organization', name: path ? heading : 'VRAEL Studio', url: canonical, description: desc, image: og, ...(!path ? { email: studio.email, sameAs: ['https://t.me/' + studio.channel] } : {}) })}</script>
 <script type="module" src="${asset('main.js?v=7')}"></script></head><body id="top">${header}<main>${body}</main>${footer}</body></html>`
}
