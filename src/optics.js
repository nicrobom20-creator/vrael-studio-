// The scan is a registered second exposure. Pointer movement positions the
// inspection aperture. Tapping the switch reveals the entire inner shell.
export function optics(host, reduce, signal) {
  const button = host.querySelector('.scan')
  const shell = host.querySelector('.shell')
  const xray = host.querySelector('.xray')
  const hero = host.closest('.hero')
  let pending,
    full = false,
    aim = false,
    frame = 0,
    dx = 0,
    dy = 0
  const on = (el, name, fn) => el.addEventListener(name, fn, { signal, passive: true })
  const prime = () => {
    if (pending) return pending
    xray.src = matchMedia('(max-width:760px)').matches ? xray.dataset.small : xray.dataset.file
    pending = xray
      .decode()
      .then(() => {
        shell.classList.add('loaded')
        return true
      })
      .catch(() => {
        pending = null
        return false
      })
    return pending
  }
  on(button, 'pointerenter', prime)
  on(button, 'focus', prime)
  on(button, 'click', async () => {
    full = !full
    button.setAttribute('aria-pressed', String(full))
    button.setAttribute('aria-busy', 'true')
    if (!(await prime())) {
      full = false
      button.setAttribute('aria-pressed', 'false')
      document.querySelector('#toast').textContent =
        document.documentElement.lang === 'ru' ? 'Не удалось загрузить X-Ray' : 'Could not load X-Ray'
    }
    button.removeAttribute('aria-busy')
    shell.classList.toggle('open', full)
  })
  const paint = () => {
    frame = 0
    if (!reduce) {
      shell.style.setProperty('--shift', dx * 12 + 'px')
      shell.style.setProperty('--lift', dy * 11 + 'px')
      shell.style.setProperty('--shine', dx * 90 + '%')
    }
    shell.classList.toggle('aim', aim)
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(paint)
  }
  function examine(e) {
    if (!e.target.closest('.shell')) {
      aim = false
      return
    }
    const rect = shell.getBoundingClientRect()
    const x = (e.clientX - rect.left) / rect.width
    const y = (e.clientY - rect.top) / rect.height
    prime()
    aim = true
    shell.style.setProperty('--mx', x * 100 + '%')
    shell.style.setProperty('--my', y * 100 + '%')
  }
  on(hero, 'pointermove', (e) => {
    if (e.pointerType !== 'mouse' && !e.buttons) return
    dx = e.clientX / innerWidth - 0.5
    dy = e.clientY / innerHeight - 0.5
    examine(e)
    schedule()
  })
  on(shell, 'pointerdown', (e) => {
    examine(e)
    schedule()
  })
  function reset() {
    aim = false
    dx = dy = 0
    schedule()
  }
  on(hero, 'pointerleave', reset)
  on(shell, 'pointerleave', reset)
  on(shell, 'pointercancel', reset)
  on(shell, 'pointerup', (e) => {
    if (e.pointerType !== 'mouse') reset()
  })
  signal.addEventListener('abort', () => cancelAnimationFrame(frame))
}
