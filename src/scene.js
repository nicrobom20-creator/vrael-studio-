import * as T from 'three'

// Linear radiance map of a strip-lit studio. The high values survive the PMREM blur.
export function environment(renderer) {
  const w = 512,
    h = 256,
    data = new Float32Array(w * h * 4)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const phi = (x / w - 0.5) * Math.PI * 2,
        theta = (y / h - 0.5) * Math.PI
      const a = Math.cos(theta) * Math.cos(phi),
        b = Math.sin(theta),
        c = Math.cos(theta) * Math.sin(phi)
      const strip = (p, width) => Math.exp(-((p / width) ** 2))
      const f = b - 0.52 * a + 0.17
      let bright =
        0.014 +
        strip(f - 0.55, 0.18) * 1.13 +
        strip(f - 0.68, 0.042) * 9 +
        strip(f + 0.61, 0.068) * 2.8 +
        strip(a + 0.86, 0.07) * 4 +
        strip(a - 0.93, 0.024) * 12
      if (c < 0) bright += strip(a - 0.1, 0.18) * 6 + strip(b - 0.55, 0.025) * 16
      const blue = strip(b + 0.4 * a + 0.24, 0.08) * (c < 0 ? 8 : 0.13) + strip(a - 0.68, 0.06) * 1.3
      data.set(
        [bright * 0.89 + blue * 0.014, bright * 0.96 + blue * 0.13, bright + blue, 1],
        (y * w + x) * 4,
      )
    }
  const tex = new T.DataTexture(data, w, h, T.RGBAFormat, T.FloatType)
  tex.mapping = T.EquirectangularReflectionMapping
  tex.needsUpdate = true
  const filter = new T.PMREMGenerator(renderer),
    target = filter.fromEquirectangular(tex)
  tex.dispose()
  filter.dispose()
  return target
}

// Sweep a rounded metal ribbon along a tapering, twisted spine.
// v runs from the foot to the tip, u across the face.
function ribbon(right, offset, depth, width = 1, shift = 0) {
  const g = new T.BoxGeometry(2, 2, 2, 22, 64, 5)
  const pos = g.attributes.position
  const p = new T.Vector3(),
    inside = new T.Vector3()
  const bevel = Math.min(depth * 0.6, width * 0.3, 0.048)
  const bound = new T.Vector3(width - bevel, 2.4 - bevel, depth - bevel)
  for (let n = 0; n < pos.count; n++) {
    p.fromBufferAttribute(pos, n).multiply(new T.Vector3(width, 2.4, depth))
    inside.copy(p).clamp(bound.clone().negate(), bound)
    p.sub(inside).normalize().multiplyScalar(bevel).add(inside)
    const v = p.y / 4.8 + 0.5,
      u = p.x + shift
    const bottom = right ? [-0.71 + 0.69 * (1 + u), -2.27] : [-0.976 + 0.38 * u, -1.03 + 0.965 * u]
    const top = right ? [2.01 + 0.84 * u, 2.34 + 0.09 * u] : [-2.08 + 0.81 * u, 2.07 - 0.08 * u]
    const spin =
      (right ? 1 : -1) * ((right ? 0.64 : 0.52) * Math.sin((v - 0.14) * Math.PI * 1.27) - 0.13)
    const a = offset + p.z + 0.033 * (1 - u * u)
    const z = a * Math.cos(spin) + 0.66 * u * Math.sin(spin)
    const x = bottom[0] * (1 - v) + top[0] * v + 0.75 * u * (Math.cos(spin) - 1) - a * Math.sin(spin)
    const y = bottom[1] * (1 - v) + top[1] * v
    pos.setXYZ(n, x, y, z)
  }
  g.computeVertexNormals()
  return g
}
export function mount(host, state) {
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' })
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(32, 1, 0.1, 50)
  camera.position.z = 12.8
  renderer.toneMapping = T.ACESFilmicToneMapping
  const env = environment(renderer)
  scene.environment = env.texture
  const metal = (color, roughness) => new T.MeshStandardMaterial({ color, roughness, metalness: 1 })
  const front = metal(0x8895aa, 0.158),
    edge = metal(0x435183, 0.17),
    black = metal(0x414653, 0.29)
  front.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <beginnormal_vertex>',
      `
   #include <beginnormal_vertex>
   objectNormal.xy+=vec2(position.x*.155,position.y*.154)*objectNormal.z;
  `,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `
   #include <roughnessmap_fragment>
   float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233)))*43758.5453);
   roughnessFactor += (grain-.5)*.024;
  `,
    )
  }
  const light = new T.MeshBasicMaterial({ color: 0x095bff, toneMapped: false })
  const core = new T.MeshBasicMaterial({ color: 0xc4faff, toneMapped: false })
  const logo = new T.Group()
  scene.add(logo)
  const wings = [new T.Group(), new T.Group()]
  logo.add(...wings)

  wings.forEach((wing, i) => {
    const add = (offset, depth, mat, width, shift) => {
      const part = new T.Mesh(ribbon(!!i, offset, depth, width, shift), mat)
      wing.add(part)
      return part
    }
    for (let j = 0; j < 7; j++) {
      add(-0.5 + j * 0.108, 0.048, j === 5 ? light : j === 2 ? black : edge)
    }
    add(0.235, 0.015, core, 0.98)
    add(0.39, 0.1, front)
    wing.userData.face = wing.children.at(-1)
  })
  const resize = () => {
    const size = host.clientWidth
    renderer.setSize(size, size, false)
  }
  resize()
  function paint(t = 0, x = 0, y = 0, s = 0) {
    logo.rotation.set(
      0.06 + y + 0.04 * Math.sin(t * 0.57),
      -0.18 + x + 0.09 * Math.sin(t * 0.44) + s * 0.87,
      0.046 + 0.025 * Math.sin(t * 0.67) - 0.3 * s,
    )
    wings[0].position.x = -s * 0.85
    wings[1].position.x = s * 0.85
    wings[0].rotation.y = s * 0.8
    scene.environmentRotation.y = 0.14 * Math.sin(t * 0.52) + s
    renderer.render(scene, camera)
  }
  paint()
  host.append(renderer.domElement)

  const { lab, reduce, signal } = state
  const glass = new T.MeshPhysicalMaterial({
    color: 0xbce7ff,
    transmission: 0.94,
    ior: 1.55,
    thickness: 0.36,
    roughness: 0.08,
    transparent: true,
    opacity: 0.73,
  })
  const chrome = metal(0xeeeeff, 0.072)
  let visible = false,
    frame = 0,
    last = 0,
    elapsed = 0,
    x = 0,
    y = 0,
    material = 0,
    hue = '',
    low = 0
  const observer = new ResizeObserver(() => {
    renderer.setPixelRatio(Math.min(state.dpr, devicePixelRatio, 1440 / host.clientWidth))
    resize()
    if (visible) start()
  })
  observer.observe(host)
  function animate(time) {
    frame = 0
    if (!visible || document.hidden || signal.aborted) return
    const delta = Math.min(80, time - last)
    if (delta < 15) {
      start()
      return
    }
    last = time
    if (!reduce && !state.staticMode) elapsed += delta * 0.001
    if (material !== state.material) {
      material = state.material
      for (const wing of wings) wing.userData.face.material = [front, glass, chrome][material]
    }
    if (hue !== state.hue) {
      hue = state.hue
      light.color.set(hue)
      core.color.set(hue).lerp(new T.Color(0xffffff), 0.64)
    }
    renderer.toneMappingExposure = state.level
    const k = reduce || state.staticMode ? 1 : 1 - Math.exp(-delta * 0.007)
    x += (state.x - x) * k
    y += (state.y - y) * k
    const progress = lab || reduce ? 0 : Math.min(1, scrollY / innerHeight)
    camera.position.z = 12.8 - progress * 1.7 + (lab ? 1 : 0)
    logo.scale.setScalar(1 - 0.12 * progress)
    paint(elapsed, x, y, progress)
    if (!host.classList.contains('live')) host.classList.add('live')
    if (delta > 53 && ++low === 18) {
      renderer.setPixelRatio(Math.min(renderer.getPixelRatio(), 600 / host.clientWidth))
      resize()
    }
    if (!reduce && !state.staticMode) start()
  }
  function start() {
    if (!frame) frame = requestAnimationFrame(animate)
  }
  state.redraw = start
  const io = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    if (visible) start()
  })
  io.observe(host)
  document.addEventListener('visibilitychange', start, { signal })
  function dispose() {
    cancelAnimationFrame(frame)
    io.disconnect()
    observer.disconnect()
    scene.traverse((m) => m.geometry?.dispose())
    ;[front, edge, black, core, light, glass, chrome].forEach((m) => m.dispose())
    env.dispose()
    renderer.dispose()
    renderer.domElement.remove()
    host.classList.remove('live')
    state.redraw = null
  }
  renderer.domElement.addEventListener('webglcontextlost', dispose, { once: true, signal })
  signal.addEventListener('abort', dispose, { once: true })
}
