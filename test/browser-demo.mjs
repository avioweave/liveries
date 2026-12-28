// Browser check of the paint factory gallery (Playwright + Chromium):
//   NODE_PATH=<folder with playwright> node test/browser-demo.mjs <gallery-url> [shots-dir] [--expect-hangar]
// Checks search, filters, choosing a design, every aircraft type, palettes, colors, shuffle, the registration
// boxes (placed on the right side of the body and reading left to right from outside), Send to hangar
// (BroadcastChannel + localStorage, heard by a second page), Copy JSON, no page scrolling at 1440x760 and
// 1280x700, and whether the AvioWeave Hangar model was used. Saves screenshots for a human (or vision) look.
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
const page = await context.newPage()
const errors = []
page.on('pageerror', e => errors.push(e.message))
page.on('console', m => { if (m.type() === 'error' && !/favicon|404|Failed to load resource/.test(m.text())) errors.push(m.text()) })

const waitShown = () => page.waitForFunction(() => window.paintFactory?.ready && !/Loading/.test(document.getElementById('status').textContent), null, { timeout: 90000 })
const shot = async name => { const file = path.join(shots, `${name}.png`); await page.screenshot({ path: file }); return file }
const canvasShot = async name => { const file = path.join(shots, `${name}.png`); await page.locator('#view').screenshot({ path: file }); return file }

await page.goto(url, { waitUntil: 'load' })
await waitShown()
const total = await page.evaluate(() => window.paintFactory.state.catalog.liveries.length)
check('catalog loads with 93 designs', total === 93, `${total}`)
check('the built site is in use (PNG masks, thumbnails)', await page.evaluate(() => window.paintFactory.state.built))
const firstThumb = await page.locator('#results img').first().evaluate(img => img.decode().then(() => img.naturalWidth > 0).catch(() => false))
check('thumbnails load', firstThumb)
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
