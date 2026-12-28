// The paint factory gallery: find a design, pick an aircraft type and colors, see it in 3D, copy or send it.
import {
  loadCatalog, findLiveries, distinctValues, designPalettes, designTypes, shuffleColors, sendSelection,
  makeSelection, AIRCRAFT_TYPES, KEY_COLORS, paintMaskPixels, recolorSvg
} from '../src/index.js'
import { createPreview } from './preview.js'

const $ = id => document.getElementById(id)
const params = new URLSearchParams(location.search)
const TYPE_LABELS = { airplane: 'Airplane', helicopter: 'Helicopter', paraglider: 'Paraglider', balloon: 'Balloon', blimp: 'Blimp' }
const THUMB_ASSET = { airplane: 'body', helicopter: 'cabin', paraglider: 'canopy', balloon: 'gore', blimp: 'envelope' }

// Same-origin AvioWeave Hangar (both are project sites on one origin): '../avioweave-hangar/', or ?hangar=<url>,
// or ?hangar=off to use only the simple shapes.
const hangarParam = params.get('hangar')
const hangarBase = hangarParam === 'off' ? null : new URL(hangarParam || '../avioweave-hangar/', location.href).href

const state = {
  catalog: null, catalogURL: null, built: false, list: [], entry: null,
  type: TYPE_NAMES_OR(params.get('type')), palette: 'default', colors: { ...KEY_COLORS },
  registration: (params.get('registration') || 'NAVIO').toUpperCase(),
  backing: ['none', 'auto', 'panel'].includes(params.get('backing')) ? params.get('backing') : 'auto',
  textColor: 'auto',
  original: params.get('body') === 'original'
}
// The text color override: 'auto', a paint name (follows the colors) or a fixed #RRGGBB.
const textColorValue = () => (['primary', 'accent', 'base'].includes(state.textColor) ? state.colors[state.textColor] : state.textColor)
const registrationStyle = () => ({ backing: state.backing, textColor: textColorValue(), clean: !state.original })
function renderBacking () {
  for (const b of $('backing').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.backing === state.backing))
  $('original').checked = state.original
}
function showRegistrationNote (info) {
  if (state.type !== 'airplane') return
  if (!info?.length) { $('registration-note').textContent = state.registration ? 'Drawn by the hangar model.' : 'Type a registration to letter it on both body sides.'; return }
  const s = info[0]
  $('registration-note').textContent = `${s.textColor} letters${s.backing === 'panel' ? ' on a base-color panel' : ' on the paint'}, contrast ${s.contrast}:1${s.contrast < 4.5 ? ' (low)' : ''}.`
}
function TYPE_NAMES_OR (value) { return Object.keys(AIRCRAFT_TYPES).includes(value) ? value : 'airplane' }

const preview = createPreview($('view'), { hangarBase })
const restyle = async () => { await preview.setRegistrationStyle(registrationStyle()); showRegistrationNote(preview.registrationInfo()) }
{
  // Colors change the automatic text color (and a paint-named override), so restyle after every recolor.
  const setColors = preview.setColors
  preview.setColors = (colors, palette) => { setColors(colors, palette); restyle() }
}
window.paintFactory = { state, preview }   // for tests and the curious

// The built site has catalog.json beside this page (PNG masks and thumbnails); the repository has only the SVGs.
async function openCatalog () {
  const tries = [params.get('catalog'), 'catalog.json', 'liveries/catalog.json'].filter(Boolean)
  for (const path of tries) {
    const url = new URL(path, location.href).href
    try {
      const catalog = await loadCatalog(url)
      return { catalog, url, built: Boolean(catalog.thumbnailSize) }
    } catch { /* try the next place */ }
  }
  throw new Error('No catalog.json found next to this page or in liveries/')
}

function fillSelect (select, values) {
  for (const value of values) select.append(new Option(value, value))
}

function thumbnailFor (entry) {
  const base = new URL(`${entry.folder}/`, state.catalogURL)
  if (state.built && entry.thumbnails?.[state.type]) return new URL(entry.thumbnails[state.type], base).href
  return new URL(entry.assets[THUMB_ASSET[state.type]].vector, base).href
}

// Thumbnails in the chosen colors. The built site has a small lossless mask per design and type
// (thumbs/<type>-mask.webp, with the clean body); each visible one is painted on a canvas with the paint formula
// (paintMaskPixels), and repainted whenever the colors change. The key-color webp stays underneath as the fallback.
// Without a build (the repository), the SVG itself is recolored. Off-screen thumbnails load when scrolled near.
const thumbs = new Map()   // button -> { entry, img, canvas, mask: ImageData | null, svg: string | null }
let thumbObserver = null
let repaintQueued = false

// The colors a thumbnail shows: the design's own palette of that name, or the custom (or shuffled) colors for all.
function thumbColors (entry) {
  if (state.palette === 'custom') return state.colors
  const palettes = designPalettes(entry, state.type)
  return (palettes.find(p => p.name === state.palette) ?? palettes[0]).colors
}

function paintThumb (thumb) {
  const colors = thumbColors(thumb.entry)
  if (thumb.mask) {
    const { width, height, data } = thumb.mask
    if (thumb.canvas.width !== width || thumb.canvas.height !== height) Object.assign(thumb.canvas, { width, height })
    thumb.canvas.getContext('2d').putImageData(new ImageData(paintMaskPixels(data, colors), width, height), 0, 0)
    thumb.canvas.dataset.colors = `${colors.primary} ${colors.accent} ${colors.base}`
    thumb.canvas.hidden = false
    thumb.img.hidden = true
  } else if (thumb.svg) {
    if (thumb.img.src.startsWith('blob:')) URL.revokeObjectURL(thumb.img.src)
    thumb.img.src = URL.createObjectURL(new Blob([recolorSvg(thumb.svg, colors)], { type: 'image/svg+xml' }))
  }
}

async function loadThumb (thumb) {
  if (thumb.loading) return
  thumb.loading = true
  const { entry } = thumb
  const base = new URL(`${entry.folder}/`, state.catalogURL)
  try {
    if (state.built && entry.thumbnailMasks?.[state.type]) {
      const image = new Image()
      image.src = new URL(entry.thumbnailMasks[state.type], base).href
      await image.decode()
      const c = document.createElement('canvas')
      Object.assign(c, { width: image.naturalWidth, height: image.naturalHeight })
      const ctx = c.getContext('2d', { willReadFrequently: true })
      ctx.drawImage(image, 0, 0)
      thumb.mask = ctx.getImageData(0, 0, c.width, c.height)
    } else if (!state.built) {
      const response = await fetch(new URL(entry.assets[THUMB_ASSET[state.type]].vector, base))
      if (response.ok) thumb.svg = await response.text()
    }
    if (thumbs.get(thumb.button) === thumb) paintThumb(thumb)
  } catch { /* keep the key-color picture */ }
}

function repaintThumbs () {
  if (repaintQueued) return
  repaintQueued = true
  requestAnimationFrame(() => {
    repaintQueued = false
    for (const thumb of thumbs.values()) if (thumb.mask || thumb.svg) paintThumb(thumb)
  })
}

function renderList () {
  state.list = findLiveries(state.catalog, { text: $('search').value, collection: $('collection').value, series: $('series').value, aircraftType: state.type })
  const ul = $('results')
  thumbObserver?.disconnect()
  thumbs.clear()
  thumbObserver = new IntersectionObserver(seen => {
    for (const e of seen) {
      if (!e.isIntersecting) continue
      thumbObserver.unobserve(e.target)
      const thumb = thumbs.get(e.target)
      if (thumb) loadThumb(thumb)
    }
  }, { root: ul, rootMargin: '240px 0px' })
  ul.replaceChildren(...state.list.map(entry => {
    const li = document.createElement('li')
    const button = document.createElement('button')
    button.type = 'button'
    button.dataset.id = entry.id
    button.setAttribute('aria-pressed', String(entry.id === state.entry?.id))
    const img = new Image()
    img.loading = 'lazy'
    img.alt = ''
    img.src = thumbnailFor(entry)
    const canvas = document.createElement('canvas')
    canvas.className = 'thumb'
    canvas.hidden = true
    canvas.setAttribute('aria-hidden', 'true')
    const b = document.createElement('b')
    b.textContent = `${entry.id} ${entry.name}`
    const small = document.createElement('small')
    small.textContent = [entry.series, entry.sourceName && `was ${entry.sourceName}`].filter(Boolean).join(' · ')
    button.append(img, canvas, b, small)
    button.addEventListener('click', () => choose(entry))
    li.append(button)
    thumbs.set(button, { entry, button, img, canvas, mask: null, svg: null })
    thumbObserver.observe(button)
    return li
  }))
  $('count').textContent = `${state.list.length} of ${state.catalog.liveries.length} designs`
}

function renderTypes () {
  const box = $('types')
  box.replaceChildren(...Object.keys(AIRCRAFT_TYPES).map(type => {
    const button = document.createElement('button')
    button.type = 'button'
    button.dataset.type = type
    button.textContent = TYPE_LABELS[type]
    button.setAttribute('aria-pressed', String(type === state.type))
    button.disabled = Boolean(state.entry) && !designTypes(state.entry).includes(type)
    button.addEventListener('click', () => { state.type = type; renderTypes(); renderList(); applyPalette(state.palette === 'custom' ? 'custom' : state.palette); show() })
    return button
  }))
}

function renderPaletteButtons () {
  for (const button of $('palettes').querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.palette === state.palette))
    if (button.dataset.palette === 'colorful') button.disabled = !state.entry?.aircraftPalettes?.[state.type]?.colorful
  }
  for (const paint of ['primary', 'accent', 'base']) $(paint).value = state.colors[paint].toLowerCase()
}

// Pick a palette: 'default' (key colors), 'colorful', or 'custom' (keeps the current colors).
function applyPalette (name, colors) {
  state.palette = name
  if (name !== 'custom') {
    const found = designPalettes(state.entry, state.type).find(p => p.name === name) ?? designPalettes(state.entry, state.type)[0]
    state.colors = { ...found.colors }
  } else if (colors) state.colors = { ...colors }
  renderPaletteButtons()
  repaintThumbs()
}

function renderDesign () {
  const e = state.entry
  $('design-name').textContent = `${e.id} ${e.name}`
  $('design-meta').textContent = [e.collection, e.series, e.sourceName && `previously ${e.sourceName}`, e.batch && `batch ${e.batch}`].filter(Boolean).join(' · ')
  const airplane = state.type === 'airplane'
  $('registration').disabled = !airplane
  $('registration-note').textContent = airplane ? 'Drawn in the registration box on both body sides.' : 'Registration boxes exist on airplanes only.'
  const balloon = state.type === 'balloon'
  $('details-legend').textContent = balloon ? 'Basket' : 'Registration'
  $('registration-row').hidden = balloon
  $('backing-row').hidden = !airplane
  $('registration-note').hidden = balloon
  $('basket-row').hidden = !balloon
}

async function show () {
  if (!state.entry) return
  renderDesign()
  const url = new URL(location.href)
  url.searchParams.set('id', state.entry.id)
  url.searchParams.set('type', state.type)
  history.replaceState(null, '', url)
  $('status').textContent = 'Loading...'
  const using = await preview.show(state.entry, { type: state.type, palette: state.palette, colors: state.colors, registration: state.registration, ...registrationStyle() }, { catalogURL: state.catalogURL, built: state.built, basket: $('basket').checked })
  showRegistrationNote(preview.registrationInfo())
  $('status').textContent = using.startsWith('hangar:')
    ? `Shown on AvioWeave Hangar's ${using.slice(7)[0].toUpperCase()}${using.slice(8)} model.`
    : `Shown on a simple ${state.type} shape${preview.hangarAvailable ? ' (no hangar model wears this type yet)' : ''}.`
}

function choose (entry) {
  state.entry = entry
  if (!designTypes(entry).includes(state.type)) state.type = designTypes(entry)[0]
  for (const b of $('results').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.id === entry.id))
  if (state.palette !== 'custom') applyPalette(state.palette)
  renderTypes()
  renderPaletteButtons()
  show()
}

// What Copy JSON and Download give you: the choice plus links to the design's files.
function selectionDocument () {
  const e = state.entry
  const base = new URL(`${e.folder}/`, state.catalogURL)
  const files = {}
  for (const key of e.types[state.type]) {
    const asset = e.assets[e.surfaces[key].asset]
    files[e.surfaces[key].asset] = { vector: new URL(asset.vector, base).href, mask: new URL(asset.mask, base).href, texture: state.palette === 'default' ? new URL(asset.texture, base).href : null }
    if (asset.clean && !state.original) Object.assign(files[e.surfaces[key].asset], { vector: new URL(asset.clean.vector, base).href, mask: new URL(asset.clean.mask, base).href, texture: state.palette === 'default' ? new URL(asset.clean.texture, base).href : null })
  }
  return {
    format: 'avioweave-livery-choice',
    version: 1,
    id: e.id,
    name: e.name,
    type: state.type,
    palette: state.palette,
    colors: { ...state.colors },
    registration: state.type === 'airplane' ? state.registration : undefined,
    backing: state.type === 'airplane' ? state.backing : undefined,
    textColor: state.type === 'airplane' ? textColorValue() : undefined,
    body: state.original ? 'original' : 'clean',
    catalog: state.catalogURL,
    livery: new URL('livery.json', base).href,
    surfaces: e.types[state.type],
    files
  }
}

function flash (text) { $('status').textContent = text }

function wire () {
  for (const id of ['search', 'collection', 'series']) $(id).addEventListener('input', renderList)
  $('basket').addEventListener('change', show)
  for (const button of $('palettes').querySelectorAll('button')) {
    button.addEventListener('click', () => { applyPalette(button.dataset.palette); preview.setColors(state.colors, state.palette) })
  }
  for (const paint of ['primary', 'accent', 'base']) {
    $(paint).addEventListener('input', () => {
      applyPalette('custom', { ...state.colors, [paint]: $(paint).value.toUpperCase() })
      preview.setColors(state.colors, 'custom')
    })
  }
  $('shuffle').addEventListener('click', () => { applyPalette('custom', shuffleColors()); preview.setColors(state.colors, 'custom') })
  $('registration').addEventListener('input', () => {
    state.registration = $('registration').value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 8)
    preview.setRegistration(state.registration)?.then?.(() => showRegistrationNote(preview.registrationInfo()))
  })
  for (const button of $('backing').querySelectorAll('button')) {
    button.addEventListener('click', () => { state.backing = button.dataset.backing; renderBacking(); restyle() })
  }
  $('text-color').addEventListener('change', () => { state.textColor = $('text-color').value; restyle() })
  $('original').addEventListener('change', () => { state.original = $('original').checked; show() })
  for (const button of $('views').querySelectorAll('button')) button.addEventListener('click', () => preview.setView(button.dataset.view))
  $('copy').addEventListener('click', async () => {
    const text = JSON.stringify(selectionDocument(), null, 2)
    try { await navigator.clipboard.writeText(text); flash('Copied the design and colors as JSON.') } catch {
      const area = Object.assign(document.createElement('textarea'), { value: text })
      document.body.append(area); area.select(); document.execCommand('copy'); area.remove()
      flash('Copied the design and colors as JSON.')
    }
  })
  $('download').addEventListener('click', () => {
    const doc = selectionDocument()
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(doc, null, 2) + '\n'], { type: 'application/json' }))
    a.download = `${doc.id}-${doc.type}-${doc.palette}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
    flash(`Downloaded ${a.download}.`)
  })
  $('send').addEventListener('click', () => {
    const message = sendSelection({ id: state.entry.id, type: state.type, palette: state.palette, colors: state.colors, registration: state.type === 'airplane' ? state.registration : '', backing: state.backing, textColor: textColorValue(), body: state.original ? 'original' : 'clean', catalog: state.catalogURL })
    window.paintFactory.lastSent = message
    flash(`Sent ${message.id} (${message.type}, ${message.palette === 'default' ? 'key colors' : message.palette}) to open hangar tabs.`)
  })
}

async function start () {
  try {
    const { catalog, url, built } = await openCatalog()
    Object.assign(state, { catalog, catalogURL: url, built })
  } catch (error) {
    $('design-name').textContent = 'No designs found'
    $('status').textContent = error.message
    return
  }
  fillSelect($('collection'), distinctValues(state.catalog, 'collection'))
  fillSelect($('series'), distinctValues(state.catalog, 'series'))
  $('registration').value = state.registration
  if (params.get('q')) $('search').value = params.get('q')
  wire()
  renderBacking()
  renderTypes()
  renderList()
  const first = state.catalog.liveries.find(e => e.id === (params.get('id') || '').toUpperCase()) ?? state.catalog.liveries[0]
  state.entry = first
  applyPalette(['default', 'colorful'].includes(params.get('palette')) ? params.get('palette') : 'default')
  choose(first)
  window.paintFactory.ready = true
}

start()
export { makeSelection }
