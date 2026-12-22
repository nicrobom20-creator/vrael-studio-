import { studio } from './config.js'
import { setupForms } from './brief.js'
import { scene } from './lab.js'
import { optics } from './optics.js'
import { lesson } from './lesson.js'
const one = (s) => document.querySelector(s),
  all = (s) => [...document.querySelectorAll(s)]
const l = Number(document.documentElement.lang === 'en'),
  t = (ru, en) => (l ? en : ru)
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
const fine = matchMedia('(pointer:fine)').matches
const config = studio.motion
const lifecycle = new AbortController(),
  signal = lifecycle.signal
const track = (event) => {
  window.dataLayer?.push({ event })
  window.dispatchEvent(new CustomEvent('vrael:conversion', { detail: event }))
}
function intro() {
  const curtain = one('#intro')
  if (!curtain || reduce || location.hash || scrollY || performance.now() > 1350) return
  let repeat = false
  try {
    repeat = localStorage.vraelIntro
    localStorage.vraelIntro = 'yes'
  } catch {}
  const duration = repeat ? config.repeat : config.intro
  curtain.hidden = false
  const bar = one('#intro progress')

  let closed = false
  function close() {
    if (closed) return
    closed = true
    curtain.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(1.7)' }], {
      duration: repeat ? 110 : 310,
      easing: 'ease-in',
    }).onfinish = () => (curtain.hidden = true)
    all('.mast h1 > svg > g').forEach((el, i) =>
      el.animate(
        [
          { opacity: 0, transform: 'translateY(25%)' },
          { opacity: 1, transform: 'none' },
        ],
        {
          duration: repeat ? 250 : 640,
          delay: i * 21,
          fill: 'backwards',
          easing: 'cubic-bezier(.15,.83,.3,1)',
        },
      ),
    )
  }
  if (repeat) curtain.querySelectorAll('svg,span').forEach((el) => (el.style.animation = 'none'))
  one('#intro button').onclick = close
  addEventListener('scroll', close, { once: true })
  addEventListener('keydown', close, { once: true })
  Promise.allSettled(
    [document.fonts.ready, one('.exterior').decode()].map((p) => p.finally(() => bar.value++)),
  ).then(() => setTimeout(close, Math.max(0, duration - 310 - performance.now())))
  setTimeout(close, 1350)
}
intro()
if (one('.helmet')) optics(one('.helmet'), reduce, signal)
let lenis
if (!reduce && fine)
  import('lenis').then(({ default: Lenis }) => {
    if (signal.aborted) return
    lenis = new Lenis({
      lerp: config.inertia,
      autoRaf: true,
      prevent: (node) => node.matches('textarea,select,dialog,#menu') || !one('#menu').hidden,
    })
  })
const menu = one('#menu'),
  burger = one('.burger')
function toggle(active) {
  burger.setAttribute('aria-expanded', String(active))
  menu.hidden = !active
  one('main').inert = active
  one('footer').inert = active
  if (active) menu.querySelector('a').focus({ preventScroll: true })
}
burger.onclick = () => toggle(menu.hidden)
menu.onclick = (e) => {
  if (e.target.closest('a')) toggle(false)
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !menu.hidden) {
    toggle(false)
    burger.focus()
  }
  if (!menu.hidden && e.key === 'Tab') {
    const last = menu.lastElementChild
    if (e.shiftKey && document.activeElement === burger) {
      last.focus()
      e.preventDefault()
    } else if (!e.shiftKey && document.activeElement === last) {
      burger.focus()
      e.preventDefault()
    }
  }
})
matchMedia('(min-width:961px)').onchange = (e) => {
  if (e.matches) toggle(false)
}
let toastTimer, audio
function play() {
  if (!audio || audio.state !== 'running') return
  const gain = audio.createGain(),
    tone = audio.createOscillator(),
    now = audio.currentTime
  tone.frequency.setValueAtTime(460, now)
  tone.frequency.exponentialRampToValueAtTime(750, now + 0.11)
  gain.gain.setValueAtTime(0.03, now)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.19)
  tone.connect(gain)
  gain.connect(audio.destination)
  tone.start()
  tone.stop(now + 0.2)
}
if (one('.sound'))
  one('.sound').onclick = async (e) => {
    const button = e.currentTarget,
      enabled = button.ariaPressed !== 'true'
    if (!audio) audio = new AudioContext()
    if (enabled) {
      await audio.resume()
      play()
    } else await audio.suspend()
    button.setAttribute('aria-pressed', String(enabled))
    button.lastElementChild.textContent = enabled
      ? t('Звук вкл', 'Sound on')
      : t('Звук выкл', 'Sound off')
  }
document.addEventListener('click', async (e) => {
  const a = e.target.closest('a'),
    copy = e.target.closest('[data-copy]')
  if (!e.target.closest('.sound') && e.target.closest('a,button,summary')) play()
  if (a?.hash === '#contact') track('discuss_project')
  if (a?.hostname === 't.me') track('telegram_open')
  if (a?.classList.contains('lang') && location.hash) a.hash = location.hash
  if (a && a.pathname === location.pathname && a.hash && one(a.hash) && !reduce) {
    e.preventDefault()
    const dest = one(a.hash)
    if (location.hash !== a.hash) history.pushState(null, '', a.hash)
    if (lenis) lenis.scrollTo(dest, { offset: -18 })
    else dest.scrollIntoView({ behavior: 'smooth' })
    dest.tabIndex = -1
    dest.focus({ preventScroll: true })
  }
  if (copy) {
    const text = copy.dataset.copy || copy.closest('.result').querySelector('textarea').value
    try {
      await navigator.clipboard.writeText(text)
      one('#toast').textContent = t('Скопировано', 'Copied')
    } catch {
      one('#toast').textContent = t('Скопируйте текст вручную', 'Please copy manually')
      copy.closest('.result')?.querySelector('textarea').select()
    }
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => (one('#toast').textContent = ''), 2100)
  }
})
if (one('.case')) track('case_view')
setupForms(l, track, reduce)
const gallery = all('.gallery button'),
  viewer = one('#lightbox')
if (gallery.length && viewer) {
  let idx = 0
  function show(i) {
    idx = (i + gallery.length) % gallery.length
    const img = gallery[idx].querySelector('img')
    Object.assign(viewer.querySelector('img'), { src: img.src, alt: img.dataset.label })
    if (!viewer.open) viewer.showModal()
  }
  gallery.forEach((btn, i) => (btn.onclick = () => show(i)))
  const [close, prev, next] = all('#lightbox button')
  close.onclick = () => viewer.close()
  prev.onclick = () => show(idx - 1)
  next.onclick = () => show(idx + 1)
  viewer.onkeydown = (e) => {
    if (e.key === 'ArrowRight') next.click()
    if (e.key === 'ArrowLeft') prev.click()
  }
  viewer.onclick = (e) => {
    if (e.target === viewer) viewer.close()
  }
}
for (const button of all('.try')) button.onclick = () => lesson(one('#lesson'), l)
const reel = one('#reel')
if (reel) {
  const film = reel.querySelector('video')
  one('.reel').onclick = () => {
    reel.showModal()
    film.play().catch(() => {})
  }
  reel.onclose = () => {
    film.pause()
    film.currentTime = 0
  }
  reel.onclick = (e) => {
    if (e.target !== film) reel.close()
  }
}
const cards = all('.service')
function drawStudy(id) {
  const object = one('#services .object')
  if (object.dataset.mode === id) return
  const img = object.querySelector('img')
  object.dataset.mode = id
  img.src = new URL(id + '-obj.webp', import.meta.url).href
  if (!reduce)
    img.animate(
      [
        { opacity: 0, transform: 'rotateY(-45deg) scale(.72)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 480, easing: 'cubic-bezier(.15,.83,.3,1)' },
    )
}

function selectCard(item) {
  if (!item) return
  cards.forEach((card) =>
    card.querySelector('button').setAttribute('aria-expanded', String(item === card)),
  )
  drawStudy(item.dataset.id)
}
cards.forEach((card) => {
  const btn = card.querySelector('button')
  btn.onclick = () => {
    if (btn.getAttribute('aria-expanded') === 'true') {
      btn.setAttribute('aria-expanded', 'false')
    } else selectCard(card)
  }
  btn.onpointerenter = (e) => {
    if (e.pointerType === 'mouse') drawStudy(card.dataset.id)
  }
  btn.onpointerleave = () => {
    const active = one('.service:has([aria-expanded=true])')
    if (active) drawStudy(active.dataset.id)
  }
})
if (one('.heroArt')) {
  scene(one('.heroArt'), false, reduce, signal)
  scene(one('.labArt'), true, reduce, signal)
}
const visibility = new IntersectionObserver((entries) => {
  for (const entry of entries) entry.target.classList.toggle('paused', !entry.isIntersecting)
})
all('.hero,.cover,.labstage').forEach((el) => visibility.observe(el))
const steps = all('.step'),
  layers = all('#process .sculpt i')
function updateProcess() {
  const focus = innerHeight * (innerWidth < 700 ? 0.63 : 0.5)
  const index = steps.reduce((n, el, i) => (el.getBoundingClientRect().top < focus ? i : n), 0)
  const phase = one('.phase')
  if (phase) phase.textContent = '0' + (index + 1) + ' / 08'
  layers.forEach((el, i) => el.classList.toggle('built', i <= index))
  steps.forEach((el, i) => el.classList.toggle('active', i === index))
}
if (steps.length) {
  updateProcess()
  addEventListener('scroll', updateProcess, { passive: true, signal })
}
if (!reduce) {
  for (const el of all('.object,.showcase')) {
    const area = el.closest('.cover,.display')
    area.onpointermove = (e) => {
      if (e.pointerType !== 'mouse') return
      const box = area.getBoundingClientRect()
      const dx = (e.clientX - box.left) / box.width - 0.5,
        dy = (e.clientY - box.top) / box.height - 0.5
      el.style.transform =
        'perspective(900px) rotateY(' +
        dx * 19 +
        'deg) rotateX(' +
        -dy * 16 +
        'deg) translate(' +
        dx * 19 +
        'px,' +
        dy * 18 +
        'px)'
    }
    area.onpointerleave = () => (el.style.transform = '')
  }
  const curve = 'cubic-bezier(.19,.7,.21,1)'
  const reveal = new IntersectionObserver(
    (entries) => {
      for (const entry of entries)
        if (entry.isIntersecting) {
          const el = entry.target
          reveal.unobserve(el)
          if (el.matches('.heading h2,.manifest p')) {
            el.setAttribute('aria-label', el.textContent)
            const words = el.textContent.split(' ')
            el.replaceChildren()
            words.forEach((word, i) => {
              const span = document.createElement('span')
              span.textContent = word
              span.style.display = 'inline-block'
              el.append(span, ' ')
              span.animate(
                [
                  { clipPath: 'inset(0 0 100%)', translate: '0 35%' },
                  { clipPath: 'inset(-20% -12%)', translate: '0 0' },
                ],
                { duration: config.reveal, delay: i * 32, easing: curve, fill: 'backwards' },
              )
            })
          } else
            el.animate(
              [
                { opacity: 0, clipPath: 'inset(10% 0 15%)', translate: '0 32px' },
                { opacity: 1, clipPath: 'inset(-12%)', translate: '0 0' },
              ],
              { duration: config.reveal, easing: curve },
            )
        }
    },
    { threshold: 0.05 },
  )
  signal.addEventListener('abort', () => reveal.disconnect())
  all('.manifest p,.heading h2,.cover,.gallery button,.chapter,.panel,.step,.inside h1,details').forEach(
    (el) => reveal.observe(el),
  )
  all('details').forEach(
    (el) =>
      (el.ontoggle = () => {
        if (el.open)
          el.querySelector('p').animate(
            [
              { opacity: 0, translate: '0 -8px' },
              { opacity: 1, translate: '0 0' },
            ],
            { duration: 350 },
          )
      }),
  )
  if (fine) {
    const pointer = one('.pointer')
    document.addEventListener(
      'pointermove',
      (e) => {
        pointer.style.opacity = 1
        pointer.style.transform = 'translate(' + e.clientX + 'px,' + e.clientY + 'px)'
        pointer.classList.toggle('hover', !!e.target.closest('button,a,summary'))
      },
      { signal },
    )
    document.onpointerleave = () => (pointer.style.opacity = 0)
    all('.btn,.massive i').forEach((el) => {
      el.onpointermove = (e) => {
        const r = el.getBoundingClientRect()
        el.style.transform =
          'translate(' +
          (e.clientX - r.left - r.width / 2) * 0.08 +
          'px,' +
          (e.clientY - r.top - r.height / 2) * 0.13 +
          'px)'
      }
      el.onpointerleave = () => (el.style.transform = '')
    })
  }
  if (window.ViewTimeline && CSS.supports('animation-timeline: view()')) {
    const motion = (el, frames, start = 'entry 0%', end = 'entry 100%') => {
      if (!el) return
      el.animate(frames, {
        timeline: new ViewTimeline({ subject: el.closest('.hero,.skills,footer,.project') || el }),
        rangeStart: start,
        rangeEnd: end,
        fill: 'both',
      })
    }
    all('.mast h1 > svg > g').forEach((el, i) =>
      motion(
        el,
        [
          { transform: 'none' },
          { transform: 'translate(' + (i ? 1 : -1) * 76 + 'px,-20%)', opacity: 0 },
        ],
        'exit 0%',
        'exit 58%',
      ),
    )
    motion(
      one('.helmet'),
      [{ transform: 'none' }, { transform: 'translateY(12%) rotate(5deg)' }],
      'exit 0%',
      'exit 100%',
    )
    motion(one('.near'), [{ translate: '-13% 16%' }, { translate: '0 0' }])
    motion(one('.far'), [{ translate: '15% -22%' }, { translate: '0 0' }])
    motion(
      one('.detailPlate'),
      [
        { scale: '1.2', translate: '0 8%' },
        { scale: '1', translate: '0 0' },
      ],
      'cover 0%',
      'cover 85%',
    )
    motion(one('.mascot'), [{ translate: '0 35%' }, { translate: '0 -15%' }])
    motion(one('.soundcard'), [{ translate: '0 50%' }, { translate: '0 -15%' }])
    all('.skills span').forEach((el, i) =>
      motion(
        el,
        [
          { opacity: 1, transform: 'none' },
          { opacity: 0, transform: 'translate(' + (i % 2 ? '-' : '') + '70%,0) scale(.5)' },
        ],
        'cover 39%',
        'cover 72%',
      ),
    )
    motion(
      one('.studioArt'),
      [
        { scale: '.45', opacity: 0.25 },
        { scale: '1', opacity: 1 },
      ],
      'cover 20%',
      'cover 68%',
    )
    const end = one('.endArt img')
    if (end) {
      const other = end.cloneNode()
      end.parentElement.append(other)
      end.style.clipPath = 'polygon(0 0,64% 0,30% 100%,0 100%)'
      other.style.clipPath = 'polygon(64% 0,100% 0,100% 100%,30% 100%)'
      motion(end, [
        { translate: '-24% 20%', rotate: '-32deg' },
        { translate: '0 0', rotate: '0deg' },
      ])
      motion(other, [
        { translate: '18% -40%', rotate: '22deg' },
        { translate: '0 0', rotate: '0deg' },
      ])
    }
  }
}
window.addEventListener('pagehide', (e) => {
  if (!e.persisted) {
    lifecycle.abort()
    lenis?.destroy()
    visibility.disconnect()
    audio?.close()
  }
})
