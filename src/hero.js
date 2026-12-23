// One scroll clock for the HTML lettering, camera and two moving wings.
// The scene never consumes a vertical swipe, even when a drag starts on the V.
export function directHero(hero, state, reduced, signal) {
  const logo = hero.querySelector('.heroArt')
  const hit = hero.querySelector('.rotate-logo')
  const fallback = logo.querySelector('img')
  const other = fallback.cloneNode()
  other.alt = ''
  logo.appendChild(other)
  const on = (el, type, listener) => el.addEventListener(type, listener, { signal, passive: true })
  const clamp = (x) => Math.max(0, Math.min(1, x))
  const card = document.querySelector('#projects .project')
  let tick = 0,
    turn = 0,
    start = 0,
    pressed = false,
    moved = false,
    width = 0,
    height = 0
  function scroll() {
    tick = 0
    const s = reduced ? 0 : clamp(window.scrollY / (height * 0.85))
    if (s === state.progress && width === hero.clientWidth) return
    width = hero.clientWidth
    state.progress = s
    hero.style.setProperty('--pass', s)
    hero.style.setProperty('--retreat', clamp(s * 2.35))
    hero.style.setProperty('--drift', height * s * 0.26 + 'px')
    if (card && !reduced) {
      const open = clamp((s - 0.12) / 0.58)
      const inset = (1 - open) ** 2
      card.style.clipPath =
        open === 1
          ? 'none'
          : 'polygon(' +
            inset * 40 +
            '% 0,' +
            (100 - inset * 40) +
            '% 0,' +
            (100 - inset * 50) +
            '% 100%,' +
            inset * 50 +
            '% 100%)'
    }
  }
  function resize() {
    width = 0
    height = hero.offsetHeight
    scroll()
  }
  if (card) on(card, 'focus', () => (card.style.clipPath = 'none'))
  resize()
  on(window, 'resize', resize)
  if (!reduced)
    on(window, 'scroll', () => {
      if (!tick && (state.progress !== 1 || scrollY < height)) tick = requestAnimationFrame(scroll)
    })
  function aim(x, y) {
    state.x = x
    state.y = y
    logo.style.setProperty('--tilt', x + 'rad')
    hero.style.setProperty('--light', x * 30 + '%')
  }
  const reset = () => {
    pressed = false
    aim(0, 0)
  }
  on(hit, 'pointerdown', (e) => {
    if (reduced) return
    start = e.clientX
    pressed = true
    moved = false
    hit.setPointerCapture(e.pointerId)
  })
  on(hero, 'pointermove', (e) => {
    if (reduced) return
    if (pressed) {
      moved ||= Math.abs(e.clientX - start) > 6
      aim(Math.max(-1.6, Math.min(1.6, (e.clientX - start) * 0.012)), 0)
    } else if (e.pointerType === 'mouse')
      aim((e.clientX / innerWidth - 0.5) * 0.57, (e.clientY / height - 0.5) * 0.38)
  })
  on(hit, 'pointercancel', reset)
  on(hit, 'pointerup', reset)
  on(hero, 'pointerleave', reset)
  on(hit, 'click', (e) => {
    if ((moved && e.detail) || turn) return
    if (reduced) {
      state.x = state.x ? 0 : 0.58
      logo.style.setProperty('--tilt', state.x + 'rad')
      logo.style.rotate = state.x ? '10deg' : '0deg'
      return
    }
    const begin = performance.now()
    const spin = (now) => {
      const t = clamp((now - begin) / 1180)
      state.spin = 2 * Math.PI * t * t * (3 - 2 * t)
      logo.style.setProperty('--spin', state.spin + 'rad')
      if (t < 1) turn = requestAnimationFrame(spin)
      else {
        turn = 0
        state.spin = 0
      }
    }
    turn = requestAnimationFrame(spin)
  })
  signal.addEventListener('abort', () => {
    cancelAnimationFrame(tick)
    cancelAnimationFrame(turn)
  })
}
