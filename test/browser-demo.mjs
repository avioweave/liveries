// Browser check of the paint factory gallery (Playwright + Chromium):
//   NODE_PATH=<folder with playwright> node test/browser-demo.mjs <gallery-url> [shots-dir] [--expect-hangar]
// Checks search, filters, choosing a design, every aircraft type, palettes, colors, shuffle, the registration
// boxes (placed on the right side of the body and reading left to right from outside), Send to hangar
// (BroadcastChannel + localStorage, heard by a second page), Copy JSON, thumbnails painted in the chosen colors
// (clean body, no key-color fringe), panning (Shift/right-drag, double-click reset), the blimp's painted top and
// bottom, no page scrolling at 1440x760 and 1280x700, and whether the AvioWeave Hangar model was used. Saves screenshots for a human (or vision) look.
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const args = process.argv.slice(2)
const url = args.find(a => /^https?:/.test(a))
const shots = args.find(a => !a.startsWith('-') && a !== url) ?? 'test-shots'
const expectHangar = args.includes('--expect-hangar')
if (!url) { console.error('usage: node test/browser-demo.mjs <gallery-url> [shots-dir] [--expect-hangar]'); process.exit(2) }
fs.mkdirSync(shots, { recursive: true })

let passed = 0
let failed = 0
const check = (name, ok, detail = '') => {
  if (ok) passed++; else failed++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`)
}

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const context = await browser.newContext({ viewport: { width: 1440, height: 760 }, ignoreHTTPSErrors: true })
await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {})
// Room for every resource entry: the thumbnail masks would otherwise fill the default 250 and hide the body masks.
await context.addInitScript(() => performance.setResourceTimingBufferSize(5000))
const page = await context.newPage()
const errors = []
page.on('pageerror', e => errors.push(e.message))
page.on('console', m => { if (m.type() === 'error' && !/favicon|404|Failed to load resource/.test(m.text())) errors.push(m.text()) })

const waitShown = () => page.waitForFunction(() => window.paintFactory?.ready && !/Loading/.test(document.getElementById('status').textContent), null, { timeout: 90000 })
const shot = async name => { const file = path.join(shots, `${name}.png`); await page.screenshot({ path: file }); return file }
const canvasShot = async name => { const file = path.join(shots, `${name}.png`); await page.locator('#view').screenshot({ path: file }); return file }

// Pixels of the painted thumbnails now on screen: [{ id, width, height, colors, data: [r, g, b, a, ...] }].
const thumbPixels = () => page.evaluate(() => [...document.querySelectorAll('#results button')].map(button => {
  const c = button.querySelector('canvas.thumb')
  if (!c || c.hidden) return null
  const r = c.getBoundingClientRect(); const box = document.getElementById('results').getBoundingClientRect()
  if (r.bottom < box.top || r.top > box.bottom) return null
  return { id: button.dataset.id, width: c.width, height: c.height, colors: c.dataset.colors, data: [...c.getContext('2d').getImageData(0, 0, c.width, c.height).data] }
}).filter(Boolean))
const hexRgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
const near = (data, i, rgb, tol) => Math.abs(data[i] - rgb[0]) <= tol && Math.abs(data[i + 1] - rgb[1]) <= tol && Math.abs(data[i + 2] - rgb[2]) <= tol
const camera = () => page.evaluate(() => window.paintFactory.preview.camera())
const moved = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

await page.goto(url, { waitUntil: 'load' })
await waitShown()
const total = await page.evaluate(() => window.paintFactory.state.catalog.liveries.length)
check('catalog loads with 93 designs', total === 93, `${total}`)
check('the built site is in use (PNG masks, thumbnails)', await page.evaluate(() => window.paintFactory.state.built))
const firstThumb = await page.locator('#results img').first().evaluate(img => img.decode().then(() => img.naturalWidth > 0).catch(() => false))
check('thumbnails load', firstThumb)
await page.waitForFunction(() => document.querySelectorAll('#results canvas.thumb:not([hidden])').length >= 4, null, { timeout: 30000 }).catch(() => {})
const painted = await page.evaluate(() => ({ canvases: document.querySelectorAll('#results canvas.thumb:not([hidden])').length, all: document.querySelectorAll('#results canvas.thumb').length }))
check('visible thumbnails are painted from their masks; off-screen ones wait', painted.canvases >= 4 && painted.canvases < painted.all, JSON.stringify(painted))
await shot('gallery')

// No page scrolling at the two family sizes.
for (const [w, h] of [[1440, 760], [1280, 700]]) {
  await page.setViewportSize({ width: w, height: h })
  await page.waitForTimeout(300)
  const size = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, cw: innerWidth, ch: innerHeight, panel: (() => { const p = document.querySelector('.panel'); return p.scrollHeight - p.clientHeight })() }))
  check(`no page scrolling at ${w}x${h}`, size.sw <= size.cw && size.sh <= size.ch, JSON.stringify(size))
  check(`the paint panel fits at ${w}x${h}`, size.panel <= 1, `overflow ${size.panel}px`)
  const clipped = await page.evaluate(() => [...document.querySelectorAll('.panel button, .panel input, .panel select, .finder button')].filter(el => {
    const r = el.getBoundingClientRect(); const box = el.closest('.panel, .finder').getBoundingClientRect()
    return r.width > 0 && (r.right > box.right + 0.5 || r.left < box.left - 0.5 || el.scrollWidth > el.clientWidth + 1)
  }).map(el => el.textContent.trim() || el.id).slice(0, 5))
  check(`no control is cut off at ${w}x${h}`, clipped.length === 0, clipped.join(', '))
}
await page.setViewportSize({ width: 1440, height: 760 })

// Search and filters.
await page.fill('#search', 'monarch')
await page.waitForTimeout(200)
const monarch = await page.locator('#results button').allTextContents()
check('search by name finds O37 Monarch', monarch.length === 1 && monarch[0].includes('O37'), monarch.join('|'))
await page.fill('#search', 'O12')
check('search by ID', (await page.locator('#results button').count()) === 1)
const motif = await page.evaluate(() => window.paintFactory.state.catalog.liveries.find(e => e.id === 'C01').sourceName)
await page.fill('#search', motif)
check('search by previous motif name', (await page.locator('#results button').allTextContents()).some(t => t.includes('C01')), motif)
await page.fill('#search', '')
await page.selectOption('#collection', 'Original')
await page.waitForTimeout(100)
const originals = await page.locator('#results button').count()
check('filter by collection', originals === 47, `${originals}`)
await page.selectOption('#series', 'Nature')
check('filter by series', (await page.locator('#results button').count()) === 9)
await page.selectOption('#series', '')
await page.selectOption('#collection', '')

// Choose a design.
await page.fill('#search', 'C02')
await page.locator('#results button').first().click()
await waitShown()
check('choosing a design shows it', (await page.textContent('#design-name')).startsWith('C02'))
const using = await page.evaluate(() => window.paintFactory.preview.using)
check(expectHangar ? 'the airplane is shown on the hangar Needle' : 'the airplane is shown on the simple shape', expectHangar ? using === 'hangar:needle' : using === 'shapes', using)
// Changing the design keeps the camera (zoom and angle); a new aircraft type reframes.
{
  const box = await page.locator('#view').boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, -120); await page.waitForTimeout(50) }
  const zoomed = await page.evaluate(() => window.paintFactory.preview.camera())
  await page.fill('#search', 'O37')
  await page.locator('#results button').first().click()
  await waitShown()
  const after = await page.evaluate(() => window.paintFactory.preview.camera())
  check('changing the pattern keeps the zoom', Math.abs(after.distance - zoomed.distance) < 1e-6, `${zoomed.distance.toFixed(2)} -> ${after.distance.toFixed(2)}`)
  check('changing the pattern keeps the angle', after.yaw === zoomed.yaw && after.pitch === zoomed.pitch)
  // Panning: Shift-drag and right-drag move the target in the screen plane; a plain drag turns and does not.
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  const drag = async (dx, dy, { button = 'left', shift = false } = {}) => {
    await page.mouse.move(cx, cy)
    if (shift) await page.keyboard.down('Shift')
    await page.mouse.down({ button })
    for (let i = 1; i <= 5; i++) await page.mouse.move(cx + (dx * i) / 5, cy + (dy * i) / 5)
    await page.mouse.up({ button })
    if (shift) await page.keyboard.up('Shift')
    await page.waitForTimeout(80)
  }
  const c0 = await camera()
  await drag(120, 0, { shift: true })
  const c1 = await camera()
  check('Shift-drag pans: the target moves', moved(c0.target, c1.target) > 0.2 && c1.yaw === c0.yaw && c1.pitch === c0.pitch, `${c0.target.map(n => n.toFixed(2))} -> ${c1.target.map(n => n.toFixed(2))}`)
  // Drag right and the model follows the cursor right: the target point is now left of the screen center.
  const follows = await page.evaluate(([x, y, z]) => {
    const { camera } = window.paintFactory.preview.debug
    const p = new camera.position.constructor(x, y, z)
    camera.updateMatrixWorld(); return p.project(camera).x
  }, c0.target)
  check('the model follows the cursor (dragged right, it moves right)', follows > 0.05, `the old center is now at screen x ${follows.toFixed(3)}`)
  await drag(0, 80, { button: 'right' })
  const c2 = await camera()
  check('right-drag pans: the target moves', moved(c1.target, c2.target) > 0.1, `${c1.target.map(n => n.toFixed(2))} -> ${c2.target.map(n => n.toFixed(2))}`)
  await drag(90, 30)
  const c3 = await camera()
  check('a plain drag turns and does not move the target', moved(c2.target, c3.target) < 1e-9 && c3.yaw !== c2.yaw, `yaw ${c2.yaw.toFixed(2)} -> ${c3.yaw.toFixed(2)}`)
  await page.fill('#search', 'C14')
  await page.locator('#results button').first().click()
  await waitShown()
  const c4 = await camera()
  check('changing the pattern keeps the pan', moved(c3.target, c4.target) < 1e-9)
  await page.click('#views [data-view=top]')
  await page.waitForTimeout(100)
  check('a view button changes the angle, not the pan', moved((await camera()).target, c4.target) < 1e-9)
  await page.mouse.dblclick(cx, cy)
  await page.waitForTimeout(100)
  const c5 = await camera()
  check('double-click resets the framing', moved(c5.target, c5.home) < 1e-9 && moved(c5.target, c4.target) > 0.1 && c5.distance !== c4.distance, `${c5.target.map(n => n.toFixed(2))}, distance ${c5.distance.toFixed(1)}`)
  const hint = await page.evaluate(() => { const h = document.getElementById('view-hint').getBoundingClientRect(); const v = document.getElementById('view').getBoundingClientRect(); return { text: document.getElementById('view-hint').textContent, below: h.top >= v.bottom - 0.5, visible: h.height > 0 && h.bottom <= innerHeight } })
  check('the view hint sits below the view, not over it', hint.below && hint.visible && /Shift-drag or right-drag to pan/.test(hint.text), hint.text)
  await page.click('#types [data-type=helicopter]')
  await waitShown()
  const heli = await page.evaluate(() => window.paintFactory.preview.camera())
  check('a different aircraft type reframes the camera', Math.abs(heli.distance - zoomed.distance) > 1e-6, `${heli.distance.toFixed(2)}`)
  await page.click('#types [data-type=airplane]')
  await waitShown()
  await page.fill('#search', 'C02')
  await page.locator('#results button').first().click()
  await waitShown()
}
await page.fill('#search', '')

// Registration: two letter panels, one per side, inside the bodyID box, reading left to right from outside.
if (!expectHangar) {
  await page.fill('#registration', 'N0AVW')
  const reg = await page.evaluate(() => {
    const decals = window.paintFactory.preview.debug.decals()
    const entry = window.paintFactory.state.entry
    return decals.map(d => {
      const pos = d.mesh.geometry.attributes.position
      const cols = 8
      const right = [pos.getX(cols) - pos.getX(0), pos.getY(cols) - pos.getY(0), pos.getZ(cols) - pos.getZ(0)]
      const center = new d.mesh.geometry.constructor().copy(d.mesh.geometry)
      center.computeBoundingBox()
      const c = center.boundingBox.getCenter(new (center.boundingBox.min.constructor)())
      return { side: d.side, box: d.mesh.userData.box, expected: entry.bodyID[d.side], rightZ: right[2], x: c.x, text: window.paintFactory.state.registration }
    })
  })
  check('registration panels on both sides', reg.length === 2, JSON.stringify(reg.map(r => r.side)))
  for (const r of reg) {
    check(`registration box on the ${r.side} side matches bodyID`, JSON.stringify(r.box) === JSON.stringify(r.expected))
    check(`registration on the ${r.side} side faces outward`, r.side === 'left' ? r.x < 0 : r.x > 0, `x=${r.x.toFixed(2)}`)
    check(`registration on the ${r.side} side reads left to right from outside`, r.side === 'left' ? r.rightZ > 0 : r.rightZ < 0, `rightZ=${r.rightZ.toFixed(2)}`)
  }
}

// Clean body by default; Original shows the delivered picture. Backing none / auto / panel and contrast.
{
  const masks = () => page.evaluate(() => performance.getEntriesByType('resource').map(r => r.name).filter(n => /\/body(-clean)?-mask\.png$/.test(n)))
  check('the clean body mask is used by default', (await masks()).some(n => n.endsWith('body-clean-mask.png')))
  await page.check('#original')
  await waitShown()
  check('Original shows the delivered body mask', (await masks()).some(n => /C02-[^/]+\/body-mask\.png$/.test(n)))
  await page.uncheck('#original')
  await waitShown()
  if (!expectHangar) {
    await page.fill('#registration', 'N0AVW')
    const info = async backing => { await page.click(`#backing [data-backing=${backing}]`); await page.waitForTimeout(300); return page.evaluate(() => window.paintFactory.preview.registrationInfo()) }
    const panel = await info('panel')
    check('backing panel draws a panel on both sides', panel.length === 2 && panel.every(s => s.backing === 'panel' && s.panelColor), JSON.stringify(panel.map(s => [s.backing, s.textColor, s.contrast])))
    check('panel text reaches 4.5:1 on the base color', panel.every(s => s.contrast >= 4.5))
    const none = await info('none')
    check('backing none letters straight on the paint', none.every(s => s.backing === 'none'), JSON.stringify(none.map(s => [s.textColor, s.contrast])))
    const auto = await info('auto')
    check('backing auto: 4.5:1 on the paint, or a panel', auto.every(s => (s.backing === 'none' && s.contrast >= 4.5) || s.backing === 'panel'), JSON.stringify(auto.map(s => [s.backing, s.textColor, s.contrast])))
    const note = await page.textContent('#registration-note')
    check('the note reports color and contrast', /contrast [\d.]+:1/.test(note), note)
    await page.selectOption('#text-color', '#FFFFFF')
    await page.waitForTimeout(300)
    check('the text color override wins', (await page.evaluate(() => window.paintFactory.preview.registrationInfo())).every(s => s.textColor === '#FFFFFF'))
    await page.selectOption('#text-color', 'auto')
    await page.waitForTimeout(200)
  }
}

// Palettes, pickers, shuffle.
await page.click('#palettes [data-palette=colorful]')
const colorful = await page.evaluate(() => window.paintFactory.state)
check('colorful palette applies', colorful.palette === 'colorful' && colorful.colors.primary === colorful.entry.aircraftPalettes.airplane.colorful.primary)
await page.click('#palettes [data-palette=default]')
check('key colors palette', await page.evaluate(() => window.paintFactory.state.colors.primary === '#D71928'))
await page.click('#shuffle')
const shuffled = await page.evaluate(() => window.paintFactory.state)
check('shuffle switches to custom colors', shuffled.palette === 'custom' && shuffled.colors.primary !== '#D71928')
await page.locator('#base').evaluate(el => { el.value = '#14213d'; el.dispatchEvent(new Event('input', { bubbles: true })) })
check('a color picker sets a custom base', await page.evaluate(() => window.paintFactory.state.colors.base === '#14213D'))

// Thumbnails follow the colors: a custom primary shows in the thumbnails, no pure key color leaks through, and the
// registration box (clean body) is painted, not blank.
{
  await page.fill('#search', '')
  await page.locator('#results').evaluate(el => { el.scrollTop = 0 })
  const primary = '#12A4B6'
  await page.locator('#primary').evaluate((el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })) }, primary.toLowerCase())
  await page.waitForFunction(p => [...document.querySelectorAll('#results canvas.thumb:not([hidden])')].slice(0, 4).every(c => c.dataset.colors?.startsWith(p)), primary, { timeout: 10000 }).catch(() => {})
  const thumbs = await thumbPixels()
  const want = hexRgb(primary)
  const keys = ['#FF0000', '#00FF00', '#0000FF'].map(hexRgb)
  const report = thumbs.map(t => {
    let hasPrimary = 0; let pureKeys = 0
    for (let i = 0; i < t.data.length; i += 4) {
      if (t.data[i + 3] === 0) continue
      if (near(t.data, i, want, 1)) hasPrimary++
      if (keys.some(k => near(t.data, i, k, 0))) pureKeys++
    }
    return { id: t.id, hasPrimary, pureKeys, colors: t.colors }
  })
  check('custom colors repaint every visible thumbnail', report.length >= 4 && report.every(r => r.colors === `${primary} ${shuffled.colors.accent} #14213D`), `${report.length} thumbnails, ${report[0]?.colors}`)
  check('thumbnails contain the chosen primary', report.filter(r => r.hasPrimary > 20).length >= Math.min(4, report.length) - 1 && report[0]?.hasPrimary > 20, report.map(r => `${r.id}:${r.hasPrimary}`).join(' '))
  check('no pure key color (#FF0000, #00FF00, #0000FF) in any thumbnail', report.every(r => r.pureKeys === 0), report.filter(r => r.pureKeys).map(r => `${r.id}:${r.pureKeys}`).join(' '))
  // The airplane thumbnail: nose + body (2048 x 512 from x 768) over the wing, 2816 px wide before shrinking.
  const boxes = await page.evaluate(() => window.paintFactory.state.list.slice(0, 12).map(e => ({ id: e.id, rect: e.bodyID.left, flipU: e.surfaces['body.left'].flipU })))
  const base = hexRgb('#14213D')
  const regReport = thumbs.map(t => {
    const b = boxes.find(x => x.id === t.id)
    if (!b) return null
    const k = t.width / 2816
    const [u0, v0, u1, v1] = b.rect
    const [a, c] = b.flipU ? [1 - u1, 1 - u0] : [u0, u1]
    let n = 0; let blank = 0; let baseLike = 0
    for (let y = Math.ceil(v0 * 512 * k); y < Math.floor(v1 * 512 * k); y++) {
      for (let x = Math.ceil((768 + a * 2048) * k); x < Math.floor((768 + c * 2048) * k); x++) {
        const i = (y * t.width + x) * 4
        n++
        if (t.data[i + 3] < 255 || near(t.data, i, [255, 255, 255], 3)) blank++
        else if (near(t.data, i, base, 4)) baseLike++
      }
    }
    return { id: t.id, n, blank, base: +(baseLike / n).toFixed(2) }
  }).filter(Boolean)
  check('the registration box in the thumbnails is painted (not blank or background)', regReport.length >= 4 && regReport.every(r => r.n > 100 && r.blank === 0 && r.base < 0.95), regReport.map(r => `${r.id}:${r.base}`).join(' '))
  await shot('gallery-custom')
  // Per-design palettes: Colorful shows each design in its own colorful palette.
  await page.click('#palettes [data-palette=colorful]')
  await page.waitForTimeout(300)
  const perDesign = await page.evaluate(() => [...document.querySelectorAll('#results button')].slice(0, 6).map(b => {
    const e = window.paintFactory.state.catalog.liveries.find(x => x.id === b.dataset.id)
    const p = e.aircraftPalettes.airplane.colorful
    return { id: e.id, shown: b.querySelector('canvas.thumb').dataset.colors, want: `${p.primary} ${p.accent} ${p.base}` }
  }))
  check('Colorful paints each thumbnail in its own design palette', perDesign.every(d => d.shown === d.want) && new Set(perDesign.map(d => d.shown)).size > 1, perDesign.map(d => `${d.id}:${d.shown}`).join(' | '))
  await shot('gallery-colorful')
  await page.click('#palettes [data-palette=default]')
}

// 3D views (the orientation screenshots), on the UV check pattern and on a real design.
for (const id of ['UV01', 'C02', 'C12', 'C14']) {
  await page.fill('#search', id)
  await page.locator('#results button').first().click()
  await page.click('#palettes [data-palette=default]')
  await waitShown()
  for (const view of ['three', 'left', 'right', 'top', 'bottom']) {
    await page.click(`#views [data-view=${view}]`)
    await page.waitForTimeout(250)
    await canvasShot(`${id}-airplane-${view}`)
  }
}

// Every aircraft type renders.
await page.fill('#search', 'O37')
await page.locator('#results button').first().click()
await waitShown()
for (const type of ['airplane', 'helicopter', 'paraglider', 'balloon', 'blimp']) {
  await page.click(`#types [data-type=${type}]`)
  await waitShown()
  await page.click('#views [data-view=three]')
  await page.waitForTimeout(300)
  const info = await page.evaluate(() => ({ using: window.paintFactory.preview.using, meshes: window.paintFactory.preview.debug.holder.children.length, status: document.getElementById('status').textContent }))
  check(`${type} preview renders`, info.meshes > 0, `${info.using}, ${info.meshes} meshes`)
  const pixels = await page.evaluate(() => {
    const c = document.getElementById('view')
    const gl = c.getContext('webgl2') || c.getContext('webgl')
    const w = gl.drawingBufferWidth
    const h = gl.drawingBufferHeight
    const data = new Uint8Array(w * h * 4)
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data)
    let painted = 0
    for (let i = 0; i < data.length; i += 16) if (Math.abs(data[i] - 27) + Math.abs(data[i + 1] - 35) + Math.abs(data[i + 2] - 48) > 40) painted++
    return painted / (data.length / 16)
  })
  check(`${type} preview draws the aircraft`, pixels > 0.02, `${(pixels * 100).toFixed(1)}% of the view`)
  await canvasShot(`O37-${type}`)
  for (const view of ['top', 'bottom', 'left']) { await page.click(`#views [data-view=${view}]`); await page.waitForTimeout(200); await canvasShot(`O37-${type}-${view}`) }
  if (type === 'balloon') {
    await page.uncheck('#basket')
    await waitShown()
    const without = await page.evaluate(() => window.paintFactory.preview.debug.holder.children.some(c => c.name === 'balloon.basket'))
    check('the balloon basket can be turned off', !without)
    await page.click('#views [data-view=three]'); await page.waitForTimeout(200); await canvasShot('O37-balloon-no-basket')
    await page.check('#basket')
    await waitShown()
    check('the balloon basket comes back', await page.evaluate(() => window.paintFactory.preview.debug.holder.children.some(c => c.name === 'balloon.basket')))
  }
}

// The blimp's top and bottom carry the envelope pictures (they meet along the center line): with a high-contrast
// custom palette on a dark base, a strip along the center line seen from above and below shows paint.
{
  await page.fill('#search', 'O01')
  await page.locator('#results button').first().click()
  await waitShown()
  await page.click('#types [data-type=blimp]')
  await waitShown()
  for (const [paint, value] of [['primary', '#e000e0'], ['accent', '#00c8ff'], ['base', '#202020']]) {
    await page.locator(`#${paint}`).evaluate((el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })) }, value)
  }
  await page.waitForTimeout(200)
  for (const view of ['top', 'bottom', 'three']) {
    await page.click(`#views [data-view=${view}]`)
    await page.waitForTimeout(300)
    if (view !== 'three') {
      const share = await page.evaluate(() => {
        const c = document.getElementById('view')
        const gl = c.getContext('webgl2') || c.getContext('webgl')
        const w = gl.drawingBufferWidth
        const h = gl.drawingBufferHeight
        const data = new Uint8Array(w * h * 4)
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data)
        // The center column, over the middle half of the height (the envelope runs nose-up through the middle).
        let paint = 0; let n = 0
        for (let y = Math.round(h * 0.25); y < Math.round(h * 0.75); y++) {
          for (let x = Math.round(w / 2) - 2; x <= Math.round(w / 2) + 2; x++) {
            const i = (y * w + x) * 4
            const [r, g, b] = [data[i], data[i + 1], data[i + 2]]
            n++
            if (Math.max(r, g, b) - Math.min(r, g, b) > 70) paint++   // magenta or cyan paint; the base is gray
          }
        }
        return paint / n
      })
      check(`the blimp's ${view} center line shows the pattern`, share > 0.15, `${(share * 100).toFixed(0)}% painted pixels on the center line`)
    }
    await canvasShot(`O01-blimp-${view}-custom`)
  }
  await page.click('#palettes [data-palette=default]')
  await page.fill('#search', 'O37')
  await page.locator('#results button').first().click()
  await waitShown()
}

// Send to hangar: a second page on the same origin hears it, and localStorage keeps it.
const listener = await context.newPage()
await listener.goto(new URL('demo/style.css', url).href)
await listener.evaluate(() => { window.heard = []; const ch = new BroadcastChannel('avioweave-livery'); ch.onmessage = e => window.heard.push(e.data) })
await page.click('#types [data-type=blimp]')
await waitShown()
await page.click('#palettes [data-palette=colorful]')
await page.click('#send')
await listener.waitForFunction(() => window.heard.length > 0, null, { timeout: 5000 }).catch(() => {})
const heard = await listener.evaluate(() => window.heard[0])
check('Send to hangar reaches another page', heard?.id === 'O37' && heard?.type === 'blimp' && heard?.palette === 'colorful', JSON.stringify(heard))
const stored = await listener.evaluate(() => JSON.parse(localStorage.getItem('avioweave.livery.selection')))
check('Send to hangar is remembered in localStorage', stored?.id === 'O37')
await listener.close()

// Copy JSON.
await page.click('#copy')
const copied = await page.evaluate(() => navigator.clipboard.readText().catch(() => ''))
let doc = null
try { doc = JSON.parse(copied) } catch {}
check('Copy JSON gives the design and colors', doc?.id === 'O37' && doc?.type === 'blimp' && doc?.files?.envelope?.mask?.endsWith('envelope-mask.png'), copied.slice(0, 80))

check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '))
await page.setViewportSize({ width: 1280, height: 700 })
await page.fill('#search', '')
await page.click('#types [data-type=airplane]')
await waitShown()
await shot('gallery-1280x700')
await browser.close()
console.log(`\n${passed} passed, ${failed} failed. Screenshots in ${shots}/`)
process.exit(failed ? 1 : 0)
