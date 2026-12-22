import * as T from 'three'

// Linear radiance map of a strip-lit studio. The high values survive the PMREM blur.
function environment(renderer) {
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
        strip(f - 0.55, 0.152) * 1.5 +
        strip(f - 0.68, 0.042) * 9 +
        strip(f + 0.61, 0.086) * 4.5 +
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
function plate(points, depth, bevel) {
  const shape = new T.Shape()
  const pts = points.map((p) => new T.Vector2(...p))
  pts.forEach((v, i) => {
    const at = (j) =>
      v.clone().lerp(pts[j], Math.min(0.13, v.distanceTo(pts[j]) * 0.19) / v.distanceTo(pts[j]))
    const p = at((i + pts.length - 1) % pts.length),
      q = at((i + 1) % pts.length)
    if (i) shape.lineTo(p.x, p.y)
    else shape.moveTo(p.x, p.y)
    shape.quadraticCurveTo(v.x, v.y, q.x, q.y)
  })
  shape.closePath()
  return new T.ExtrudeGeometry(shape, {
    depth,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 8,
    curveSegments: 8,
  }).translate(0, 0, -depth / 2)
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
  const front = metal(0x767e8a, 0.21),
    edge = metal(0x9ca5b3, 0.14),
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
   roughnessFactor += (grain-.5)*.064;
  `,
    )
  }
  const light = new T.MeshBasicMaterial({ color: 0x095bff, toneMapped: false })
  const core = new T.MeshBasicMaterial({ color: 0xc4faff, toneMapped: false })
  const logo = new T.Group()
  scene.add(logo)
  const wings = [new T.Group(), new T.Group()]
  logo.add(...wings)
  const shapeL = [
    [-2.8, 1.82],
    [-1.47, 1.82],
    [-0.17, -0.55],
    [-0.84, -1.82],
  ]
  const shapeR = [
    [-0.59, -2.16],
    [0.73, -2.16],
    [2.98, 2.39],
    [1.66, 2.39],
  ]
  wings.forEach((wing, i) => {
    const corners = i ? shapeR : shapeL
    function layer(z, depth, b, mat, outline = corners) {
      const part = new T.Mesh(plate(outline, depth, b), mat)
      part.position.z = z
      wing.add(part)
    }
    layer(-0.42, 0.29, 0.059, [black, edge])
    layer(-0.18, 0.047, 0.046, black)
    layer(-0.099, 0.039, 0.049, light)
    layer(-0.099, 0.007, 0.052, core)
    layer(0.016, 0.11, 0.053, [black, edge])
    layer(0.148, 0.04, 0.034, black)
    layer(0.315, 0.18, 0.066, [front, edge])
    wing.userData.face = wing.children.at(-1)
    const [a, b, c, d] = i ? corners : [corners[3], corners[2], corners[1], corners[0]]
    const line = (u, width) =>
      [a, b, c, d].map(([x, y], j) => {
        const m = j === 0 || j === 3 ? 0 : 1
        const other = [b, a, d, c][j]
        return [
          x + (other[0] - x) * (m ? 1 - u - width : u),
          y + (other[1] - y) * (m ? 1 - u - width : u),
        ]
      })
    const at = i ? 0.086 : 0.87
    layer(0.47, 0.006, 0.008, black, line(at - 0.016, 0.055))
    layer(0.482, 0.003, 0.003, light, line(at, 0.032))
    layer(0.487, 0.001, 0.001, core, line(at + 0.008, 0.014))
  })
  const resize = () => {
    const size = host.clientWidth
    renderer.setSize(size, size, false)
  }
  resize()
  function paint(t = 0, x = 0, y = 0, s = 0) {
    logo.rotation.set(
      0.24 + y + 0.04 * Math.sin(t * 0.57),
      -0.49 + x + 0.09 * Math.sin(t * 0.44) + s * 0.87,
      0.14 + 0.025 * Math.sin(t * 0.67) - 0.3 * s,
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
      for (const wing of wings) wing.userData.face.material = [[front, glass, chrome][material], edge]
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
