import { studio } from './config.js'
const one = (s) => document.querySelector(s)
export function scene(host, lab, reduce, signal) {
  const defaults = { x: 0, y: 0, material: 0, hue: '#4169ff', level: 1 }
  const state = { ...defaults, lab, reduce, signal, dpr: studio.motion.maxPixelRatio }
  function update() {
    if (state.redraw) return state.redraw()
    if (!lab) return
    const img = host.querySelector('img')
    img.style.transform = 'perspective(900px) rotateY(' + state.x + 'rad) rotateX(' + state.y + 'rad)'
    img.style.filter =
      'brightness(' +
      state.level +
      ') ' +
      ['', 'opacity(.54) contrast(1.6)', 'grayscale(1) contrast(1.75)'][state.material]
    img.style.filter += ' drop-shadow(0 0 18px ' + state.hue + ')'
  }
  const save =
    navigator.connection?.saveData || navigator.deviceMemory <= 2 || navigator.hardwareConcurrency <= 2
  async function create() {
    if (!lab && (save || reduce)) return
    try {
      if (!lab) {
        await new Promise((resolve) => setTimeout(resolve, Math.max(0, 1250 - performance.now())))
        if (signal.aborted) return
      }
      const probe = document
        .createElement('canvas')
        .getContext('webgl2', { failIfMajorPerformanceCaveat: !lab })
      if (!probe) return
      const software = /swiftshader|llvmpipe/i.test(
        probe.getParameter(
          probe.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL || probe.RENDERER,
        ),
      )
      probe.getExtension('WEBGL_lose_context')?.loseContext()
      if (software && !lab) return
      if (software || save) {
        state.dpr = 0.85
        state.staticMode = true
      }
      const { mount } = await import('./scene.js')
      if (!signal.aborted) await mount(host, state)
    } catch {
      host.classList.remove('live')
    }
  }
  const io = new IntersectionObserver(
    ([entry]) => {
      if (entry.isIntersecting) {
        io.disconnect()
        create()
      }
    },
    { rootMargin: '240px' },
  )
  io.observe(host)
  signal.addEventListener('abort', () => io.disconnect())
  if (!lab) {
    if (!reduce) {
      window.addEventListener(
        'pointermove',
        (e) => {
          if (e.pointerType !== 'mouse') return
          const { top, bottom } = host.getBoundingClientRect()
          if (top > innerHeight || bottom < 0) return
          state.x = (e.clientX / innerWidth - 0.5) * 0.27
          state.y = (e.clientY / innerHeight - 0.5) * 0.18
          host.style.transform = 'translate(' + state.x * 42 + 'px,' + state.y * 40 + 'px)'
        },
        { signal },
      )
      document.addEventListener(
        'pointerleave',
        () => {
          state.x = state.y = 0
          host.style.transform = ''
        },
        { signal },
      )
    }
    return
  }
  const box = one('.experiment'),
    stage = one('.labstage'),
    dust = one('.dust')
  let drag = null
  box.onpointerdown = (e) => {
    drag = [e.clientX, e.clientY, state.x, state.y]
    box.setPointerCapture(e.pointerId)
  }
  box.onlostpointercapture = () => (drag = null)
  box.onpointermove = (e) => {
    if (drag) {
      state.x = drag[2] + (e.clientX - drag[0]) * 0.012
      state.y = drag[3] + (e.clientY - drag[1]) * 0.009
      update()
    }
    if (!reduce)
      dust.style.transform =
        'translate(' +
        (e.offsetX / box.clientWidth - 0.5) * 44 +
        'px,' +
        (e.offsetY / box.clientHeight - 0.5) * 44 +
        'px)'
  }
  box.onkeydown = (e) => {
    if (!e.key.startsWith('Arrow')) return
    e.preventDefault()
    state.x += e.key === 'ArrowRight' ? 0.2 : e.key === 'ArrowLeft' ? -0.2 : 0
    state.y += e.key === 'ArrowUp' ? -0.2 : e.key === 'ArrowDown' ? 0.2 : 0
    update()
  }
  for (const key of ['material', 'color']) {
    const buttons = document.querySelectorAll('[data-' + key + ']')
    for (const button of buttons)
      button.onclick = () => {
        buttons.forEach((b) => b.setAttribute('aria-pressed', String(b === button)))
        if (key === 'material') {
          state.material = Number(button.dataset.material)
          one('.readout span').textContent = ['TITANIUM', 'GLASS', 'CHROME'][state.material]
        } else {
          state.hue = button.dataset.color
          stage.style.setProperty('--glow', state.hue)
        }
        update()
      }
  }
  one('#exposure').oninput = (e) => {
    state.level = e.target.value / 100
    update()
  }
  const effects = [one('#particles'), one('#typefx')]
  function particles() {
    dust.replaceChildren()
    effects.forEach((b, index) => {
      if (b.ariaPressed !== 'true') return
      for (let i = 0; i < (index ? 20 : 95); i++) {
        const dot = document.createElement('i')
        dot.textContent = index ? 'VRAEL'[i % 5] : '•'
        const x = (Math.random() - 0.5) * box.clientWidth,
          y = (Math.random() - 0.5) * box.clientHeight
        dot.style.cssText = '--x:' + x + 'px;--y:' + y + 'px;animation-delay:-' + Math.random() * 4 + 's'
        if (reduce) dot.style.transform = 'translate(' + x + 'px,' + y + 'px)'
        dust.append(dot)
      }
    })
  }
  effects.forEach(
    (b) =>
      (b.onclick = () => {
        b.setAttribute('aria-pressed', String(b.ariaPressed !== 'true'))
        particles()
      }),
  )
  one('#reset').onclick = () => {
    Object.assign(state, defaults)
    one('#exposure').value = 100
    one('[data-material]').click()
    one('[data-color]').click()
    effects.forEach((b) => b.setAttribute('aria-pressed', 'false'))
    particles()
    update()
  }
}
