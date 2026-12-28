// The 3D preview: a three.js scene that shows one design on one aircraft type.
//
// Two ways to show it:
//   1. AvioWeave Hangar's real models (same origin, '../avioweave-hangar/' or ?hangar=<url>), for the types the
//      hangar's models can wear (docs/USING.md, "Previewing on AvioWeave Hangar models").
//   2. Our own simple shapes (shapes.js) for every other case. The gallery always works without the hangar.
import * as THREE from 'three'
import { createLiveryMaterial, setLiveryColors, LIVERY_FINISH, maskSvg, svgToCanvas, registrationSlots, layoutRegistration, paintShares, chooseRegistrationStyle } from '../src/index.js'
import { buildAircraft, registrationQuads, faceMesh, FRAMING } from './shapes.js'

const VIEWS = {
  three: [1, 0.55, 1.2], left: [-1, 0.08, 0], right: [1, 0.08, 0], top: [0, 1, 0.0001], bottom: [0, -1, 0.0001], front: [0, 0.15, -1]
}

// The design with its clean body pictures in place of the original ones (when the site was built with them).
export function withCleanBody (entry) {
  const body = entry.assets?.body
  if (!body?.clean) return entry
  return { ...entry, assets: { ...entry.assets, body: { ...body, vector: body.clean.vector, mask: body.clean.mask, texture: body.clean.texture } } }
}

// The design with only its original body pictures. Models that follow docs/registration-interface.md prefer
// body.clean when it is there, so "Original" has to remove it rather than just leave it unused.
export function withOriginalBody (entry) {
  const body = entry.assets?.body
  if (!body?.clean) return entry
  const { clean, ...original } = body
  return { ...entry, assets: { ...entry.assets, body: original } }
}

// Letters: a bold sans-serif whose capital letters are about 0.73 of the font size.
const CAP_HEIGHT = 0.73
const fontFor = letterPx => `700 ${letterPx / CAP_HEIGHT}px "DejaVu Sans", Arial, sans-serif`

export function createPreview (canvas, { hangarBase = null } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#1b2330')
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 400)
  scene.add(new THREE.HemisphereLight('#ffffff', '#3a4250', 1.6))
  const sun = new THREE.DirectionalLight('#ffffff', 1.6)
  sun.position.set(5, 9, 4)
  scene.add(sun)
  const fill = new THREE.DirectionalLight('#ffffff', 0.6)
  fill.position.set(-6, -3, -5)
  scene.add(fill)
  const holder = new THREE.Group()
  scene.add(holder)

  const state = { yaw: 0.8, pitch: 0.35, distance: 11, target: new THREE.Vector3(), framing: FRAMING.airplane, using: 'shapes', model: null }
  const maskCache = new Map()
  let materials = []
  let plainMaterials = {}
  let decals = []
  let current = null
  let hangar = undefined   // undefined = not tried yet, null = not available
  let hangarModel = null
  const pixelCache = new Map()
  const measureCtx = document.createElement('canvas').getContext('2d')

  function resize () {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  function placeCamera () {
    const { yaw, pitch, distance, target } = state
    camera.position.set(target.x + distance * Math.cos(pitch) * Math.sin(yaw), target.y + distance * Math.sin(pitch), target.z + distance * Math.cos(pitch) * Math.cos(yaw))
    camera.up.set(0, 1, 0)
    if (Math.abs(Math.sin(pitch)) > 0.999) camera.up.set(0, 0, -1)   // straight above or below: keep the nose up
    camera.lookAt(target)
  }
  function render () { resize(); placeCamera(); renderer.render(scene, camera) }

  // Drag to turn; Shift-drag, right-drag, middle-drag or a two-finger drag to pan; wheel to zoom; double-click to
  // reset the framing.
  const right = new THREE.Vector3()
  const up = new THREE.Vector3()
  // Move the target in the camera's screen plane so the model follows the pointer: dx, dy in CSS pixels. One pixel
  // is the height of the view at the target's distance divided by the canvas height, so it feels the same at any zoom.
  function pan (dx, dy) {
    placeCamera()
    camera.updateMatrixWorld()
    right.setFromMatrixColumn(camera.matrixWorld, 0)
    up.setFromMatrixColumn(camera.matrixWorld, 1)
    const perPixel = 2 * state.distance * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / Math.max(1, canvas.clientHeight)
    state.target.addScaledVector(right, -dx * perPixel).addScaledVector(up, dy * perPixel)
    render()
  }
  function turn (dx, dy) {
    state.yaw -= dx * 0.008
    state.pitch = Math.max(-1.5, Math.min(1.5, state.pitch + dy * 0.006))
    render()
  }
  const pointers = new Map()   // pointerId -> { x, y }
  let dragMode = null          // 'turn' or 'pan' for the current (single-pointer) drag
  const middle = () => {
    const list = [...pointers.values()]
    return { x: list.reduce((s, p) => s + p.x, 0) / list.length, y: list.reduce((s, p) => s + p.y, 0) / list.length }
  }
  let lastMiddle = null
  canvas.addEventListener('pointerdown', e => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    canvas.setPointerCapture(e.pointerId)
    dragMode = pointers.size > 1 || e.shiftKey || e.button === 1 || e.button === 2 ? 'pan' : 'turn'
    lastMiddle = middle()
    if (e.button === 1) e.preventDefault()   // no auto-scroll on middle-drag
  })
  canvas.addEventListener('pointermove', e => {
    if (!pointers.has(e.pointerId)) return
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const now = middle()
    const [dx, dy] = [now.x - lastMiddle.x, now.y - lastMiddle.y]
    lastMiddle = now
    if (dragMode === 'pan' || pointers.size > 1) pan(dx, dy)
    else turn(dx, dy)
  })
  const release = e => {
    pointers.delete(e.pointerId)
    lastMiddle = pointers.size ? middle() : null
    if (!pointers.size) dragMode = null
  }
  canvas.addEventListener('pointerup', release)
  canvas.addEventListener('pointercancel', release)
  canvas.addEventListener('contextmenu', e => e.preventDefault())   // right-drag pans
  canvas.addEventListener('dblclick', () => resetFraming())
  canvas.addEventListener('wheel', e => { e.preventDefault(); state.distance = Math.max(3, Math.min(60, state.distance * (1 + Math.sign(e.deltaY) * 0.1))); render() }, { passive: false })
  window.addEventListener('resize', render)

  // The framing a type starts with (target and distance; for a hangar model, fitted to the model), and the
  // starting angle. Double-click returns to it.
  const START_ANGLE = { yaw: state.yaw, pitch: state.pitch }
  let home = { target: state.target.clone(), distance: state.distance }
  function resetFraming () {
    state.target.copy(home.target)
    state.distance = home.distance
    Object.assign(state, START_ANGLE)
    render()
  }

  function setView (name) {
    const [x, y, z] = VIEWS[name] ?? VIEWS.three
    state.yaw = Math.atan2(x, z)
    state.pitch = Math.asin(y / Math.hypot(x, y, z))
    if (name === 'top') state.pitch = Math.PI / 2 - 1e-4
    if (name === 'bottom') state.pitch = -Math.PI / 2 + 1e-4
    if (name === 'top' || name === 'bottom') state.yaw = 0
    render()
  }

  // Masks: built PNGs when the site was built, otherwise drawn from the SVGs in the browser.
  async function loadMask (entry, assetName, { catalogURL, built }) {
    const asset = entry.assets[assetName]
    const base = new URL(`${entry.folder}/`, catalogURL)
    const key = `${entry.id}/${assetName}/${asset.mask}`
    if (!maskCache.has(key)) {
      maskCache.set(key, (async () => {
        if (built) {
          const texture = await new THREE.TextureLoader().loadAsync(new URL(asset.mask, base).href)
          texture.anisotropy = renderer.capabilities.getMaxAnisotropy()
          return texture
        }
        const svg = await (await fetch(new URL(asset.vector, base))).text()
        const texture = new THREE.CanvasTexture(await svgToCanvas(maskSvg(svg), asset.width, asset.height))
        texture.anisotropy = renderer.capabilities.getMaxAnisotropy()
        return texture
      })())
    }
    return maskCache.get(key)
  }

  function clear () {
    for (const child of [...holder.children]) {
      holder.remove(child)
      child.traverse?.(o => { if (o.geometry) o.geometry.dispose() })
    }
    for (const m of materials) m.dispose()
    for (const m of Object.values(plainMaterials)) m.dispose()
    materials = []
    plainMaterials = {}
    decals = []
    hangarModel = null
  }

  const toGeometry = meshes => {
    const positions = []
    const uvs = []
    const indices = []
    for (const m of meshes) {
      const offset = positions.length / 3
      positions.push(...m.positions)
      uvs.push(...m.uvs)
      indices.push(...m.indices.map(i => i + offset))
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    g.setIndex(indices)
    // The shapes bring smooth normals computed over each whole solid; decals compute their own.
    if (meshes.every(m => m.normals)) g.setAttribute('normal', new THREE.Float32BufferAttribute(meshes.flatMap(m => m.normals), 3))
    else g.computeVertexNormals()
    return g
  }

  async function showShapes (entry, type, colors, registration, options) {
    const { faces, parts, lines } = buildAircraft(entry, type, { basket: options.basket !== false })
    const masks = {}
    await Promise.all([...new Set(faces.map(f => f.asset))].map(async a => { masks[a] = await loadMask(entry, a, options) }))
    const regPixels = type === 'airplane' && registration ? await bodyMaskPixels(entry, options) : null
    if (current?.token !== options.token) return
    clear()
    for (const face of faces) {
      const material = createLiveryMaterial(THREE, { mask: masks[face.asset], colors, surface: face.surface, material: { side: THREE.FrontSide } })
      materials.push(material)
      const mesh = new THREE.Mesh(toGeometry(face.meshes), material)
      mesh.name = face.key
      holder.add(mesh)
    }
    plainMaterials = {
      base: new THREE.MeshStandardMaterial({ ...LIVERY_FINISH, color: colors.base, side: THREE.FrontSide }),   // the same finish as the paint
      dark: new THREE.MeshStandardMaterial({ color: '#2a2f36', roughness: 0.6 }),
      glass: new THREE.MeshStandardMaterial({ color: '#1d3346', roughness: 0.15, metalness: 0.3 })
    }
    for (const kind of ['base', 'dark', 'glass']) {
      const list = parts.filter(p => p.kind === kind).map(p => p.mesh)
      if (list.length) holder.add(new THREE.Mesh(toGeometry(list), plainMaterials[kind]))
    }
    if (lines.length) {
      const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(lines.flat(2), 3))
      holder.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#c9d1d9' })))
    }
    if (type === 'airplane') drawRegistration(entry, colors, registration, current.selection, regPixels)
    state.using = 'shapes'
  }

  // The body mask's pixels, for reading which paints lie under the letters.
  async function bodyMaskPixels (entry, { catalogURL, built }) {
    const asset = entry.assets.body
    const base = new URL(`${entry.folder}/`, catalogURL)
    const url = new URL(built ? asset.mask : asset.vector, base).href
    if (!pixelCache.has(url)) {
      pixelCache.set(url, (async () => {
        let source
        if (built) {
          source = new Image()
          source.crossOrigin = 'anonymous'
          source.src = url
          await source.decode()
        } else source = await svgToCanvas(maskSvg(await (await fetch(url)).text()), asset.width, asset.height)
        const c = document.createElement('canvas')
        c.width = asset.width
        c.height = asset.height
        const ctx = c.getContext('2d', { willReadFrequently: true })
        ctx.drawImage(source, 0, 0, asset.width, asset.height)
        return { data: ctx.getImageData(0, 0, asset.width, asset.height).data, width: asset.width, height: asset.height }
      })())
    }
    return pixelCache.get(url)
  }

  // Registration letters (registration slot version 1): one small plane per slot, drawn AFTER the paint's
  // mirroring so the letters read left to right from outside on both sides. The text color and the backing panel
  // follow chooseRegistrationStyle() from the paint under the letters.
  function drawRegistration (entry, colors, text, selection = {}, pixels = null) {
    for (const d of decals) { holder.remove(d.mesh); d.mesh.geometry.dispose(); d.material.map?.dispose(); d.material.dispose() }
    decals = []
    if (!text) return
    const reg = registrationSlots(entry)
    const [W, H] = [entry.assets.body.width, entry.assets.body.height]
    for (const quad of registrationQuads(entry)) {
      const slot = { rect: quad.box }
      const layout = layoutRegistration(slot, text, {
        surfacePx: [W, H], textHeight: reg.textHeight, padding: reg.padding,
        measure: (t, h) => { measureCtx.font = fontFor(h); return measureCtx.measureText(t).width }
      })
      const surface = entry.surfaces[`body.${quad.side}`]
      const shares = pixels ? paintShares(pixels.data, pixels.width, pixels.height, surface, layout.text) : { primary: 0, accent: 0, base: 1 }
      const style = chooseRegistrationStyle({ colors, shares, backing: selection.backing ?? reg.backing, textColor: selection.textColor ?? reg.textColor, minContrast: reg.minContrast })
      // A canvas over the whole slot, 2 canvas pixels per picture pixel.
      const [u0, v0, u1, v1] = quad.box
      const k = 2
      const canvas2 = document.createElement('canvas')
      canvas2.width = Math.round((u1 - u0) * W * k)
      canvas2.height = Math.round((v1 - v0) * H * k)
      const ctx = canvas2.getContext('2d')
      const X = u => (u - u0) * W * k
      const Y = v => (v - v0) * H * k
      if (style.backing === 'panel') {
        const [a, b, c, d] = layout.panel
        const r = (Y(d) - Y(b)) * layout.radius
        ctx.fillStyle = style.panelColor
        ctx.beginPath()
        ctx.roundRect(X(a), Y(b), X(c) - X(a), Y(d) - Y(b), r)
        ctx.fill()
      }
      ctx.fillStyle = style.textColor
      ctx.font = fontFor(layout.letterHeightPx * k)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'alphabetic'
      ctx.fillText(text, (X(layout.text[0]) + X(layout.text[2])) / 2, Y(layout.text[3]))
      const texture = new THREE.CanvasTexture(canvas2)
      texture.colorSpace = THREE.SRGBColorSpace
      texture.anisotropy = 8
      const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })
      const mesh = new THREE.Mesh(toGeometry([faceMesh(quad.point, { columns: 8, rows: 8, offset: 0.006 })]), material)
      mesh.name = `registration.${quad.side}`
      mesh.userData.box = quad.box
      mesh.userData.style = { ...style, layout, shares: { primary: +shares.primary.toFixed(3), accent: +shares.accent.toFixed(3), base: +shares.base.toFixed(3) } }
      holder.add(mesh)
      decals.push({ mesh, material, side: quad.side, style })
    }
  }

  async function redrawRegistration () {
    if (!current || hangarModel || current.selection.type !== 'airplane') return
    const { entry, selection, options } = current
    const paint = paintEntry(entry, selection, options)
    const pixels = selection.registration ? await bodyMaskPixels(paint, options) : null
    drawRegistration(paint, selection.colors, selection.registration, selection, pixels)
    render()
  }

  const paintEntry = (entry, selection, options) => (selection.clean !== false && options.built ? withCleanBody(entry) : withOriginalBody(entry))

  // The hangar: import its public module once; null when it can't be reached.
  async function loadHangar () {
    if (hangar !== undefined) return hangar
    if (!hangarBase) { hangar = null; return null }
    try {
      const mod = await import(new URL('src/index.js', hangarBase).href)
      hangar = typeof mod.buildModel === 'function' && typeof mod.designFromRecord === 'function' ? mod : null
    } catch (error) {
      console.info('AvioWeave Hangar not available, using the simple preview shapes:', error.message)
      hangar = null
    }
    return hangar
  }

  // Try a hangar model for the type; resolves true when it shows the design.
  async function showHangar (entry, type, selection, options) {
    const H = await loadHangar()
    const id = H?.modelForLiveryType?.(type)
    if (!id) return false
    try {
      const model = H.buildModel(id, { registration: selection.registration || undefined, level: 'high' })
      if (model.wearsLiveries === false || typeof model.applyDesign !== 'function') return false
      const design = H.designFromRecord(entry, options.catalogURL, { type, palette: selection.palette === 'key' ? 'default' : selection.palette, colors: selection.colors })
      await model.applyDesign(design)
      if (current?.token !== options.token) return true
      clear()
      model.update?.({}, 0)
      hangarModel = model
      holder.add(model.group)
      const box = new THREE.Box3().setFromObject(model.group)
      const size = box.getSize(new THREE.Vector3())
      if (options.reframe) {
        state.target.copy(box.getCenter(new THREE.Vector3()))
        state.distance = Math.max(size.x, size.y, size.z) * 1.9
        home = { target: state.target.clone(), distance: state.distance }
      }
      state.using = `hangar:${id}`
      return true
    } catch (error) {
      console.warn(`Hangar model ${id} could not show ${entry.id}:`, error)
      return false
    }
  }

  // Show a design: selection = { type, palette, colors, registration }; options = { catalogURL, built }.
  async function show (entry, selection, options) {
    const token = Symbol('show')
    const type = selection.type
    // Keep the learner's camera (zoom, angle, pan) when only the design changes;
    // reframe only for the first show or a different aircraft type.
    const reframe = !current || current.selection?.type !== type
    current = { entry, selection, token, options }
    const opts = { ...options, token, reframe }
    const paint = paintEntry(entry, selection, options)
    if (reframe) {
      state.framing = FRAMING[type]
      state.target.set(...state.framing.target)
      state.distance = state.framing.distance
      home = { target: state.target.clone(), distance: state.distance }
    }
    const viaHangar = await showHangar(paint, type, selection, opts)
    if (!viaHangar && current.token === token) await showShapes(paint, type, selection.colors, selection.registration, opts)
    render()
    return state.using
  }

  // Cheap updates: colors and registration without reloading masks.
  function setColors (colors, palette) {
    if (hangarModel) hangarModel.setDesignColors?.(colors, palette === 'key' ? 'default' : palette)
    for (const m of materials) setLiveryColors(m, colors)
    if (plainMaterials.base) plainMaterials.base.color.set(colors.base)
    if (current) current.selection = { ...current.selection, colors }
    render()
    redrawRegistration()
  }
  function setRegistration (text) {
    if (!current) return
    current.selection = { ...current.selection, registration: text }
    if (hangarModel) { hangarModel.setRegistration?.(text); render() } else return redrawRegistration()
  }
  function setRegistrationStyle ({ backing, textColor } = {}) {
    if (!current) return
    current.selection = { ...current.selection, backing, textColor }
    return redrawRegistration()
  }

  resize()
  return {
    show, setColors, setRegistration, setRegistrationStyle, setView, render, resetFraming,
    camera: () => ({ distance: state.distance, yaw: state.yaw, pitch: state.pitch, target: state.target.toArray(), home: home.target.toArray() }),   // for tests
    registrationInfo: () => decals.map(d => ({ side: d.side, ...d.style })),
    get using () { return state.using },
    get hangarAvailable () { return hangar ? true : hangar === null ? false : undefined },
    loadHangar,
    debug: { scene, camera, holder, state, decals: () => decals }
  }
}
