#!/usr/bin/env node
// Draws the hand-made SVGs of this repository from code, so they always agree with src/types.js:
//   templates/<type>/<asset>.svg     blank drawing templates (edges labeled, registration box shown)
//   liveries/UV01-UV-Check/          the UV check livery (arrows and edge labels in the key colors), all 21 pictures
//   docs/img/*.svg                   the figures used by docs/FORMAT.md, USING.md and CREATING.md
// The figures are data-driven: every face label, edge name and arrow comes from the surface spec, so a figure that
// looks wrong means the spec is wrong. Run: npm run figures (the tests fail if committed files differ).
import fs from 'node:fs'
import path from 'node:path'
import { AIRCRAFT_TYPES, ASSETS, KEY_COLORS, SCHEMA_VERSION, assetFiles, typeSurfaceKeys, typeAssets } from '../src/types.js'
import { displayToSource } from '../src/surfaces.js'
import { REPO, writeJson, writeCatalog } from './lib/catalog-file.mjs'

// The registration box of the airplane body, in display UV of the LEFT side (= source UV of body.svg).
export const BODY_ID = { left: [0.46, 0.23, 0.81, 0.73], right: [0.19, 0.23, 0.54, 0.73] }
const WORDS = {
  root: 'ROOT', tip: 'TIP', leading: 'LEADING EDGE', trailing: 'TRAILING EDGE', forward: 'FORWARD', aft: 'AFT',
  upper: 'UPPER', lower: 'LOWER', inboard: 'INBOARD', left: "PILOT'S LEFT", right: "PILOT'S RIGHT", start: 'START', end: 'END'
}
const FONT = 'font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-weight="bold"'
const paint = (name, prop = 'fill') => `${prop}="${KEY_COLORS[name]}" style="${prop}:var(--${name},${KEY_COLORS[name]})"`
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
const typeOfAsset = asset => Object.keys(AIRCRAFT_TYPES).find(type => typeAssets(type).includes(asset))

function edgeLabels (asset, size, attrs) {
  const { width: W, height: H, edges } = ASSETS[asset]
  const [l, r, t, b] = edges.map(e => WORDS[e] ?? e.toUpperCase())
  const m = size * 0.9
  const vertical = H > W * 1.2
  return [
    `<text x="${W / 2}" y="${m + size * 0.3}" text-anchor="middle" font-size="${size}" ${FONT} ${attrs}>${esc(t)}</text>`,
    `<text x="${W / 2}" y="${H - m * 0.55}" text-anchor="middle" font-size="${size}" ${FONT} ${attrs}>${esc(b)}</text>`,
    `<text transform="translate(${m} ${H / 2}) rotate(-90)" text-anchor="middle" font-size="${size * (vertical ? 1 : 0.9)}" ${FONT} ${attrs}>${esc(l)}</text>`,
    `<text transform="translate(${W - m} ${H / 2}) rotate(90)" text-anchor="middle" font-size="${size * (vertical ? 1 : 0.9)}" ${FONT} ${attrs}>${esc(r)}</text>`
  ].join('')
}

// The UV check livery: one SVG per asset, painted only with the three key paints.
function uvCheckSvg (asset) {
  const { width: W, height: H, edges, wrapU } = ASSETS[asset]
  const short = Math.min(W, H)
  const size = Math.round(Math.max(14, Math.min(short * 0.075, W / 16)))
  const parts = [`<rect x="-10" y="-10" width="${W + 20}" height="${H + 20}" ${paint('base')}/>`]
  const grid = []
  const cols = W >= H ? 8 : 4
  const rows = W >= H ? 4 : 8
  for (let i = 1; i < cols; i++) grid.push(`M${(W * i) / cols} 0V${H}`)
  for (let j = 1; j < rows; j++) grid.push(`M0 ${(H * j) / rows}H${W}`)
  parts.push(`<path fill="none" ${paint('accent', 'stroke')} stroke-width="${Math.max(2, short / 300)}" d="${grid.join('')}"/>`)
  // Big arrow: source left -> right. Inset from the sides so repeating pictures keep matching edge columns.
  const ay = H * 0.5
  const ah = Math.min(H * 0.12, W * 0.08)
  parts.push(`<path ${paint('primary')} d="M${W * 0.16} ${ay - ah / 2}H${W * 0.72}V${ay - ah * 1.3}L${W * 0.86} ${ay}L${W * 0.72} ${ay + ah * 1.3}V${ay + ah / 2}H${W * 0.16}Z"/>`)
  // Smaller arrow: source top -> bottom.
  const ax = W * 0.24
  const aw = short * 0.05
  parts.push(`<path ${paint('accent')} d="M${ax - aw / 2} ${H * 0.16}H${ax + aw / 2}V${H * 0.68}H${ax + aw * 1.3}L${ax} ${H * 0.8}L${ax - aw * 1.3} ${H * 0.68}H${ax - aw / 2}Z"/>`)
  // Corner flag at the source top-left corner and a dot at bottom-right: tells corners apart on mirrored faces.
  const c = short * 0.16
  parts.push(`<path ${paint('primary')} d="M${wrapU === 'repeat' ? c * 0.4 : 0} ${wrapU === 'repeat' ? c * 0.4 : 0}h${c}l-${c} ${c}Z"/>`)
  parts.push(`<circle cx="${W - c * 0.7}" cy="${H - c * 0.7}" r="${c * 0.25}" ${paint('accent')}/>`)
  const title = `${asset.toUpperCase()}: ${(WORDS[edges[0]] ?? edges[0]).replace("PILOT'S ", '')} TO ${(WORDS[edges[1]] ?? edges[1]).replace("PILOT'S ", '')}`
  parts.push(`<text x="${W * 0.47}" y="${ay + size * 0.36}" text-anchor="middle" font-size="${Math.min(size, (W * 0.5) / (title.length * 0.62))}" ${FONT} ${paint('base')}>${esc(title)}</text>`)
  parts.push(edgeLabels(asset, size, paint('primary')))
  if (asset === 'body') {
    const [u0, v0, u1, v1] = BODY_ID.left
    parts.push(`<rect x="${u0 * W}" y="${v0 * H}" width="${(u1 - u0) * W}" height="${(v1 - v0) * H}" ${paint('base')}/>`)
    parts.push(`<rect x="${u0 * W}" y="${v0 * H}" width="${(u1 - u0) * W}" height="${(v1 - v0) * H}" fill="none" ${paint('accent', 'stroke')} stroke-width="6" stroke-dasharray="24 12"/>`)
    parts.push(`<text x="${((u0 + u1) / 2) * W}" y="${v1 * H - size * 0.5}" text-anchor="middle" font-size="${size * 0.8}" ${FONT} ${paint('accent')}>REGISTRATION BOX</text>`)
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${parts.join('')}</svg>\n`
}

// A blank template: the base paint plus a "guides" group (gray, fixed colors) to delete before export.
function templateSvg (asset) {
  const { width: W, height: H, wrapU } = ASSETS[asset]
  const size = Math.round(Math.max(14, Math.min(Math.min(W, H) * 0.055, W / 20)))
  const gray = 'fill="#8A8A8A"'
  const guides = [edgeLabels(asset, size, gray)]
  guides.push(`<rect x="2" y="2" width="${W - 4}" height="${H - 4}" fill="none" stroke="#8A8A8A" stroke-width="4" stroke-dasharray="20 10"/>`)
  const lines = [`${asset}.svg ${W} x ${H}`, 'Paint only with var(--primary) red,', 'var(--accent) blue, var(--base) white.', 'Delete the "guides" group before export.']
  if (wrapU === 'repeat') lines.push('Repeats left to right: make both side edges match.')
  if (ASSETS[asset].cropOf) lines.push(`Must match ${ASSETS[asset].cropOf.asset}.svg from U ${ASSETS[asset].cropOf.uv[0]} to ${ASSETS[asset].cropOf.uv[2]}.`)
  lines.forEach((line, i) => guides.push(`<text x="${W / 2}" y="${H * 0.36 + i * size * 1.25}" text-anchor="middle" font-size="${i ? size * 0.7 : size}" ${FONT} ${gray}>${esc(line)}</text>`))
  if (asset === 'body') {
    const [u0, v0, u1, v1] = BODY_ID.left
    guides.push(`<rect x="${u0 * W}" y="${v0 * H}" width="${(u1 - u0) * W}" height="${(v1 - v0) * H}" fill="none" stroke="#8A8A8A" stroke-width="5" stroke-dasharray="16 10"/>`)
    guides.push(`<text x="${((u0 + u1) / 2) * W}" y="${v1 * H - size * 0.5}" text-anchor="middle" font-size="${size * 0.7}" ${FONT} ${gray}>Registration box: keep plain base paint here</text>`)
  }
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">`,
    `<!-- AvioWeave livery template: ${asset} (${typeOfAsset(asset)}). Stored orientation and rules: docs/FORMAT.md. -->`,
    '<g id="paint">',
    `<rect x="-10" y="-10" width="${W + 20}" height="${H + 20}" ${paint('base')}/>`,
    '<!-- Draw here. Paint every shape with the primary, accent or base CSS variable, as the base rectangle above does. -->',
    '</g>',
    `<g id="guides">${guides.join('')}</g>`,
    '</svg>',
    ''
  ].join('\n')
}

export function uvCheckRecord () {
  const types = Object.fromEntries(Object.keys(AIRCRAFT_TYPES).map(type => [type, typeSurfaceKeys(type)]))
  const assets = Object.fromEntries(Object.entries(ASSETS).map(([name, spec]) => [name, { width: spec.width, height: spec.height, ...assetFiles(name), paletteSource: spec.paletteSource }]))
  const surfaces = {}
  for (const type of Object.keys(AIRCRAFT_TYPES)) {
    for (const [key, spec] of Object.entries(AIRCRAFT_TYPES[type].surfaces)) {
      // Find the flips that show the spec's screenEdges (they are unique for a given rotation).
      const flips = [[false, false], [true, false], [false, true], [true, true]].find(([flipU, flipV]) => {
        const s = { flipU, flipV, rotationDegrees: spec.rotationDegrees }
        return JSON.stringify(shownEdges(spec, s)) === JSON.stringify(spec.screenEdges)
      })
      surfaces[key] = { asset: spec.asset, flipU: flips[0], flipV: flips[1], rotationDegrees: spec.rotationDegrees, screenEdges: [...spec.screenEdges] }
      if (spec.wrapU === 'repeat' || type === 'balloon') surfaces[key].wrapU = spec.wrapU
      if (spec.instances) surfaces[key].instances = spec.instances
    }
  }
  const palettes = Object.fromEntries(Object.keys(AIRCRAFT_TYPES).map(type => [type, { default: { ...KEY_COLORS }, colorful: { primary: '#E4572E', accent: '#17BEBB', base: '#FFFFFF' } }]))
  return {
    id: 'UV01',
    name: 'UV Check',
    batch: 'TOOLS',
    collection: 'Test pattern',
    series: 'UV check',
    sourceName: 'UV check pattern',
    version: SCHEMA_VERSION,
    description: 'A test pattern, not a paint scheme. Red arrows point from each stored picture\'s left edge to its right edge; blue arrows from top to bottom; every edge is labeled with its physical name. On faces whose surface says flipU: true the words read mirrored, as expected; the labels must still sit at the right physical edges.',
    colors: { ...KEY_COLORS },
    assets,
    surfaces,
    coordinates: 'Top-left UV. Apply clockwise rotation to the image, then display-space flips. screenEdges order is left, right, top, bottom. Same orientation applies to all palettes and masks.',
    mask: { R: 'primary', G: 'accent', B: 'base', colorSpace: 'linear data' },
    bodyID: { ...BODY_ID, format: 'display UV [minU,minV,maxU,maxV]' },
    types,
    aircraftPalettes: palettes,
    layout: {
      canopy: { cells: 32, wingtipU: [0.75, 1], strip: 'canopy-strip.png', colorfulStrip: 'canopy-strip-colorful.png', maskStrip: 'canopy-strip-mask.png', rows: ['canopy', 'underside'], size: [2048, 1280] },
      cabinDoorUV: [0.28, 0, 0.78, 1],
      balloon: { repeatAxis: 'U', goreCount: 'model-defined', vOrigin: 'crown' }
    }
  }
}

function shownEdges (spec, surface) {
  let [l, r, t, b] = ASSETS[spec.asset].edges
  for (let i = 0; i < (surface.rotationDegrees || 0) / 90; i++) [l, r, t, b] = [b, t, l, r]
  if (surface.flipU) [l, r] = [r, l]
  if (surface.flipV) [t, b] = [b, t]
  return [l, r, t, b].map(e => spec.edgeNames?.[e] ?? e)
}

// ---------- documentation figures ----------
const INK = '#1F2933'
const MUTED = '#5B6B7A'
const text = (x, y, s, { size = 13, anchor = 'middle', color = INK, weight = 'normal', rotate = 0 } = {}) =>
  `<text x="${+x.toFixed(1)}" y="${+y.toFixed(1)}" font-size="${size}" text-anchor="${anchor}" font-family="DejaVu Sans, Arial, sans-serif" font-weight="${weight}" fill="${color}"${rotate ? ` transform="rotate(${rotate} ${+x.toFixed(1)} ${+y.toFixed(1)})"` : ''}>${esc(s)}</text>`
const arrow = (a, b, color, width = 3) => {
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0])
  const h = 10
  const p1 = [b[0] - h * Math.cos(ang - 0.45), b[1] - h * Math.sin(ang - 0.45)]
  const p2 = [b[0] - h * Math.cos(ang + 0.45), b[1] - h * Math.sin(ang + 0.45)]
  const f = n => +n.toFixed(1)
  return `<path d="M${f(a[0])} ${f(a[1])}L${f(b[0])} ${f(b[1])}" stroke="${color}" stroke-width="${width}" fill="none"/><path d="M${f(b[0])} ${f(b[1])}L${f(p1[0])} ${f(p1[1])}L${f(p2[0])} ${f(p2[1])}Z" fill="${color}"/>`
}
const svgDoc = (w, h, body, title) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><title>${esc(title)}</title><rect width="${w}" height="${h}" fill="#FFFFFF"/>${body}</svg>\n`

// Source (u, v) -> display (u, v) for a surface: the inverse of displayToSource (it is affine, so solve it).
function sourceToDisplay (surface, su, sv) {
  for (const [u, v] of [[su, sv], [1 - su, sv], [su, 1 - sv], [1 - su, 1 - sv], [sv, su], [1 - sv, su], [sv, 1 - su], [1 - sv, 1 - su]]) {
    const [a, b] = displayToSource(surface, u, v)
    if (Math.abs(a - su) < 1e-9 && Math.abs(b - sv) < 1e-9) return [u, v]
  }
  throw new Error('no inverse')
}

// One face in a figure: corners in figure pixels as seen from outside [topLeft, topRight, bottomRight, bottomLeft].
function face (key, corners, { label = true, fill = '#FFFFFF', small = false, labelAt = null } = {}) {
  const type = Object.keys(AIRCRAFT_TYPES).find(t => AIRCRAFT_TYPES[t].surfaces[key])
  const spec = AIRCRAFT_TYPES[type].surfaces[key]
  const surface = { ...spec, ...flipsFor(spec) }
  const [tl, tr, br, bl] = corners
  const at = (u, v) => {
    const top = [tl[0] + (tr[0] - tl[0]) * u, tl[1] + (tr[1] - tl[1]) * u]
    const bottom = [bl[0] + (br[0] - bl[0]) * u, bl[1] + (br[1] - bl[1]) * u]
    return [top[0] + (bottom[0] - top[0]) * v, top[1] + (bottom[1] - top[1]) * v]
  }
  const o = [`<path d="M${corners.map(p => p.map(n => +n.toFixed(1)).join(' ')).join('L')}Z" fill="${fill}" stroke="${INK}" stroke-width="1.6"/>`]
  // Red: the stored picture's left -> right. Blue: its top -> bottom.
  o.push(arrow(at(...sourceToDisplay(surface, 0.2, 0.62)), at(...sourceToDisplay(surface, 0.8, 0.62)), KEY_COLORS.primary))
  o.push(arrow(at(...sourceToDisplay(surface, 0.12, 0.2)), at(...sourceToDisplay(surface, 0.12, 0.82)), KEY_COLORS.accent, 2))
  const fs = small ? 9 : 10.5
  const [l, r, t, b] = spec.screenEdges
  const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]
  o.push(text(...mid(tl, tr).map((n, i) => n + (i ? -4 : 0)), t, { size: fs, color: MUTED }))
  o.push(text(...mid(bl, br).map((n, i) => n + (i ? 12 : 0)), b, { size: fs, color: MUTED }))
  const ml = mid(tl, bl)
  const mr = mid(tr, br)
  // Side labels sit just inside the face so neighbors never cover them.
  o.push(text(ml[0] + 12, ml[1], l, { size: fs, color: MUTED, rotate: -90 }))
  o.push(text(mr[0] - 12, mr[1], r, { size: fs, color: MUTED, rotate: 90 }))
  if (label) {
    const c = at(...(labelAt ?? [0.5, 0.3]))
    const flags = [surface.flipU && 'flipU', surface.flipV && 'flipV', surface.rotationDegrees && `turned ${surface.rotationDegrees}`].filter(Boolean).join(', ') || 'as stored'
    const name = key.replace(/^(helicopter|paraglider|balloon|blimp)\./, '')
    const lines = small && name.length > 18 ? [name.slice(0, name.indexOf('.')), name.slice(name.indexOf('.'))] : [name]
    lines.forEach((line, i) => o.push(text(c[0], c[1] + i * 11, line, { size: small ? 9.5 : 12, weight: 'bold' })))
    o.push(text(c[0], c[1] + (lines.length - 1) * 11 + (small ? 12 : 15), `${spec.asset}.svg, ${flags}`, { size: small ? 9 : 10.5, color: surface.flipU || surface.flipV || surface.rotationDegrees ? KEY_COLORS.accent : MUTED }))
  }
  return o.join('')
}

function flipsFor (spec) {
  return [[false, false], [true, false], [false, true], [true, true]]
    .map(([flipU, flipV]) => ({ flipU, flipV, rotationDegrees: spec.rotationDegrees }))
    .find(s => JSON.stringify(shownEdges(spec, s)) === JSON.stringify(spec.screenEdges))
}

const LEGEND = (W, H) => text(W / 2, H - 10, 'Red arrow: the stored picture\'s left edge to its right edge. Blue arrow: its top to its bottom. Gray words: the physical edge on each side of the face.', { size: 11, color: MUTED })
const titleOf = (W, s) => text(W / 2, 24, s, { size: 15, weight: 'bold' })
const rect = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]
const outline = d => `<path d="${d}" fill="#E9EDF1" stroke="${INK}" stroke-width="1.2"/>`

function airplanePlan (fromBelow) {
  const W = 900
  const H = 470
  const cx = W / 2
  const s = fromBelow ? 'bottom' : 'top'
  const L = fromBelow ? 'right' : 'left'
  const R = fromBelow ? 'left' : 'right'
  const o = [titleOf(W, `Airplane from ${fromBelow ? 'BELOW (looking up)' : 'ABOVE'}, nose at the top of the page: pilot's ${L} is on screen left`)]
  o.push(outline(`M${cx - 24} 110Q${cx} 40 ${cx + 24} 110V400L${cx + 8} 440H${cx - 8}L${cx - 24} 400Z`))
  o.push(text(cx, 72, 'NOSE', { size: 11, weight: 'bold' }))
  o.push(face(`wing.${L}.${s}`, [[cx - 384, 150], [cx - 24, 132], [cx - 24, 262], [cx - 384, 232]]))
  o.push(face(`wing.${R}.${s}`, [[cx + 24, 132], [cx + 384, 150], [cx + 384, 232], [cx + 24, 262]]))
  o.push(face(`horizontalStabilizer.${L}.${s}`, [[cx - 224, 352], [cx - 24, 344], [cx - 24, 414], [cx - 224, 398]], { small: true, labelAt: [0.45, 0.28] }))
  o.push(face(`horizontalStabilizer.${R}.${s}`, [[cx + 24, 344], [cx + 224, 352], [cx + 224, 398], [cx + 24, 414]], { small: true, labelAt: [0.55, 0.28] }))
  o.push(LEGEND(W, H))
  return svgDoc(W, H, o.join(''), `Airplane from ${fromBelow ? 'below' : 'above'}`)
}

function airplaneSide (side) {
  const W = 900
  const H = 330
  const left = side === 'left'
  const X = (x, w = 0) => left ? x : W - x - w
  const o = [titleOf(W, `Airplane, pilot's ${side.toUpperCase()} side from outside: nose at screen ${left ? 'left' : 'right'}`)]
  const r = (x, y, w, h) => rect(X(x, w), y, w, h)
  o.push(face(`fin.${side}`, left ? [[690, 70], [780, 70], [810, 160], [640, 160]] : [[W - 780, 70], [W - 690, 70], [W - 640, 160], [W - 810, 160]], { small: true }))
  o.push(face(`nose.${side}`, r(50, 160, 190, 100)))
  o.push(face(`body.${side}`, r(240, 160, 600, 100), { labelAt: [left ? 0.22 : 0.78, 0.3] }))
  const [u0, v0, u1, v1] = BODY_ID[side]
  const bx = X(240, 600)
  o.push(`<rect x="${bx + u0 * 600}" y="${160 + v0 * 100}" width="${(u1 - u0) * 600}" height="${(v1 - v0) * 100}" fill="none" stroke="${KEY_COLORS.accent}" stroke-width="1.5" stroke-dasharray="5 4"/>`)
  o.push(text(bx + ((u0 + u1) / 2) * 600, 160 + ((v0 + v1) / 2) * 100 + 8, 'N123AW', { size: 22, weight: 'bold' }))
  o.push(text(bx + ((u0 + u1) / 2) * 600, 290, `bodyID.${side} = [${BODY_ID[side].join(', ')}]: registration reads left to right on both sides`, { size: 11, color: KEY_COLORS.accent }))
  o.push(LEGEND(W, H))
  return svgDoc(W, H, o.join(''), `Airplane ${side} side`)
}

function helicopterSide (side) {
  const W = 900
  const H = 330
  const left = side === 'left'
  const X = (x, w = 0) => left ? x : W - x - w
  const r = (x, y, w, h) => rect(X(x, w), y, w, h)
  const o = [titleOf(W, `Helicopter, pilot's ${side.toUpperCase()} side from outside: nose at screen ${left ? 'left' : 'right'}`)]
  o.push(face(`helicopter.cabin.${side}`, r(40, 90, 330, 165)))
  const doorX = left ? 40 + 0.28 * 330 : W - 40 - 0.78 * 330
  o.push(`<rect x="${doorX}" y="70" width="${0.5 * 330}" height="205" fill="none" stroke="${KEY_COLORS.accent}" stroke-width="1.5" stroke-dasharray="5 4"/>`)
  o.push(text(doorX + 0.25 * 330, 66, `helicopter.door.${side} = cabin U 0.28 to 0.78 (separate panel)`, { size: 10, color: KEY_COLORS.accent }))
  o.push(face(`helicopter.boom.${side}`, r(370, 140, 380, 70)))
  o.push(face(`helicopter.fin.${side}`, left ? [[760, 60], [850, 60], [850, 220], [750, 220]] : [[W - 850, 60], [W - 760, 60], [W - 750, 220], [W - 850, 220]], { small: true }))
  o.push(LEGEND(W, H))
  return svgDoc(W, H, o.join(''), `Helicopter ${side} side`)
}

function helicopterRotor () {
  const W = 900
  const H = 300
  const o = [titleOf(W, 'Helicopter rotor blade tip, repeated on every blade with U pointing outboard (tip at screen right)')]
  o.push(outline('M80 95H420V125H80Z'))
  o.push(text(250, 88, 'inner blade (plain)', { size: 11, color: MUTED }))
  o.push(face('helicopter.rotorTip.top', rect(420, 80, 400, 60)))
  o.push(text(620, 172, 'seen from ABOVE, blade moving toward the top of the page', { size: 11 }))
  o.push(outline('M80 211H420V241H80Z'))
  o.push(face('helicopter.rotorTip.bottom', rect(420, 196, 400, 60)))
  o.push(text(620, 280, 'seen from BELOW, tip still at screen right: the chord reverses (flipV)', { size: 11 }))
  return svgDoc(W, H, o.join(''), 'Helicopter rotor tip')
}

function paragliderPlan (fromBelow) {
  const W = 900
  const H = 300
  const s = fromBelow ? 'bottom' : 'top'
  const o = [titleOf(W, `Paraglider canopy from ${fromBelow ? 'BELOW' : 'ABOVE'}, flying toward the top of the page`)]
  const tipL = fromBelow ? 'right' : 'left'
  const tipR = fromBelow ? 'left' : 'right'
  o.push(face(`paraglider.wingtip.${tipL}.${s}`, [[50, 120], [210, 92], [210, 192], [50, 180]], { small: true }))
  o.push(face(`paraglider.canopy.${s}`, [[210, 92], [690, 92], [690, 192], [210, 192]]))
  o.push(face(`paraglider.wingtip.${tipR}.${s}`, [[690, 92], [850, 120], [850, 180], [690, 192]], { small: true }))
  o.push(text(450, 232, 'With separate tips (as here), the middle shows the strip from U 0.25 to 0.75 and the wingtip pictures (each strip\'s outer quarter) cover the tips. Without them, use the whole strip.', { size: 11, color: MUTED }))
  o.push(text(450, 250, fromBelow ? "From below, the pilot's right is on screen left." : "From above, the pilot's left is on screen left.", { size: 11, weight: 'bold', color: KEY_COLORS.accent }))
  o.push(LEGEND(W, H))
  return svgDoc(W, H, o.join(''), `Paraglider ${s}`)
}

function paragliderHarness () {
  const W = 900
  const H = 300
  const o = [titleOf(W, 'Paraglider harness sides from outside (one picture, mirrored for the right side)')]
  o.push(face('paraglider.harness.left', rect(150, 60, 150, 200)))
  o.push(text(225, 280, "pilot's left side: forward at screen left", { size: 11 }))
  o.push(face('paraglider.harness.right', rect(600, 60, 150, 200)))
  o.push(text(675, 280, "pilot's right side: forward at screen right", { size: 11 }))
  return svgDoc(W, H, o.join(''), 'Paraglider harness')
}

function balloonFigure () {
  const W = 900
  const H = 420
  const o = [titleOf(W, 'Hot-air balloon pieces from outside (gore, skirt and basket repeat around; crown from above)')]
  o.push(face('balloon.gore', [[80, 70], [200, 70], [180, 330], [100, 330]]))
  o.push(text(140, 364, 'one gore; U repeats, V: crown to skirt', { size: 11 }))
  o.push(face('balloon.skirt', [[290, 150], [600, 150], [570, 230], [320, 230]]))
  o.push(text(445, 264, 'the skirt wraps once around the base', { size: 11 }))
  o.push(face('balloon.basket', rect(330, 290, 220, 90), { small: true }))
  o.push(text(440, 410, 'one panel per basket face', { size: 11 }))
  o.push(face('balloon.crown', rect(660, 90, 200, 200)))
  o.push(`<circle cx="760" cy="190" r="98" fill="none" stroke="${MUTED}" stroke-dasharray="4 4"/>`)
  o.push(text(760, 322, 'crown seen from above, centered at (0.5, 0.5)', { size: 11 }))
  return svgDoc(W, H, o.join(''), 'Balloon pieces')
}

function blimpSide (side) {
  const W = 900
  const H = 330
  const left = side === 'left'
  const X = (x, w = 0) => left ? x : W - x - w
  const r = (x, y, w, h) => rect(X(x, w), y, w, h)
  const o = [titleOf(W, `Blimp, pilot's ${side.toUpperCase()} side from outside: nose at screen ${left ? 'left' : 'right'}`)]
  o.push(face(`blimp.fin.${side}`, left ? [[700, 50], [800, 50], [840, 120], [650, 120]] : [[W - 800, 50], [W - 700, 50], [W - 650, 120], [W - 840, 120]], { small: true }))
  o.push(face(`blimp.envelope.${side}`, r(60, 120, 780, 120)))
  o.push(face(`blimp.gondola.${side}`, r(300, 240, 170, 60), { small: true }))
  return svgDoc(W, H, o.join(''), `Blimp ${side} side`)
}

function blimpFins (fromBelow) {
  const W = 900
  const H = 300
  const s = fromBelow ? 'bottom' : 'top'
  const L = fromBelow ? 'right' : 'left'
  const R = fromBelow ? 'left' : 'right'
  const o = [titleOf(W, `Blimp horizontal fins from ${fromBelow ? 'BELOW' : 'ABOVE'}, nose at the top: the fin picture turned a quarter clockwise`)]
  o.push(outline('M410 40H490V270H410Z'))
  o.push(text(450, 60, 'NOSE', { size: 11, weight: 'bold' }))
  o.push(face(`blimp.horizontalFin.${L}.${s}`, [[150, 150], [410, 120], [410, 250], [150, 230]]))
  o.push(face(`blimp.horizontalFin.${R}.${s}`, [[490, 120], [750, 150], [750, 230], [490, 250]]))
  o.push(LEGEND(W, H))
  return svgDoc(W, H, o.join(''), `Blimp horizontal fins ${s}`)
}

function sourcePictures () {
  const W = 900
  const order = Object.keys(AIRCRAFT_TYPES)
  const o = []
  let y = 50
  const s = 0.11
  for (const type of order) {
    o.push(text(20, y + 4, type, { size: 14, weight: 'bold', anchor: 'start' }))
    let x = 130
    let rowH = 0
    for (const asset of typeAssets(type)) {
      const spec = ASSETS[asset]
      const w = spec.width * s
      const h = spec.height * s
      if (x + w > W - 20) { x = 130; y += rowH + 34; rowH = 0 }
      o.push(`<rect x="${x}" y="${y - 8}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="#FFFFFF" stroke="${INK}" stroke-width="1.2"/>`)
      o.push(text(x + w / 2, y - 12, `${asset} ${spec.width}x${spec.height}${spec.wrapU === 'repeat' ? ' (repeats in U)' : ''}`, { size: 10 }))
      o.push(text(x + 3, y - 8 + h / 2, spec.edges[0], { size: 8.5, color: KEY_COLORS.primary, anchor: 'start' }))
      o.push(text(x + w - 3, y - 8 + h / 2, spec.edges[1], { size: 8.5, color: KEY_COLORS.primary, anchor: 'end' }))
      o.push(text(x + w / 2, y - 8 + h - 3, spec.edges[3], { size: 8.5, color: KEY_COLORS.accent }))
      x += w + 18
      rowH = Math.max(rowH, h)
    }
    y += rowH + 46
  }
  const H = y + 10
  return svgDoc(W, H, titleOf(W, 'Every stored picture, to scale (11%), with its left, right and bottom edges as stored') + o.join(''), 'Source pictures')
}

function maskMath () {
  const W = 860
  const H = 220
  const o = [titleOf(W, 'paint = R x primary + G x accent + B x base (in linear light)')]
  const sw = (x, y, color, label, sub) => `<rect x="${x}" y="${y}" width="90" height="60" fill="${color}" stroke="${INK}"/>` + text(x + 45, y + 80, label, { size: 13, weight: 'bold' }) + text(x + 45, y + 98, sub, { size: 11, color: MUTED })
  o.push(sw(30, 60, '#FF0000', 'mask R', 'how much primary'))
  o.push(sw(140, 60, '#00FF00', 'mask G', 'how much accent'))
  o.push(sw(250, 60, '#0000FF', 'mask B', 'how much base'))
  o.push(text(375, 98, 'x', { size: 26 }))
  o.push(sw(420, 60, KEY_COLORS.primary, 'primary', KEY_COLORS.primary))
  o.push(sw(530, 60, KEY_COLORS.accent, 'accent', KEY_COLORS.accent))
  o.push(sw(640, 60, '#FFFFFF', 'base', '#FFFFFF'))
  o.push(text(760, 98, '=', { size: 26 }))
  o.push(`<defs><linearGradient id="mix"><stop offset="0" stop-color="${KEY_COLORS.primary}"/><stop offset=".5" stop-color="${KEY_COLORS.accent}"/><stop offset="1" stop-color="#FFFFFF"/></linearGradient></defs>`)
  o.push(`<rect x="780" y="60" width="60" height="60" fill="url(#mix)" stroke="${INK}"/>`)
  o.push(text(810, 140, 'paint', { size: 13, weight: 'bold' }))
  o.push(text(W / 2, 195, 'R + G + B = 255 at every pixel. An edge pixel that is 40% red and 60% white has R = 102, B = 153.', { size: 12, color: MUTED }))
  return svgDoc(W, H, o.join(''), 'Mask math')
}

export function figures () {
  const out = {}
  for (const asset of Object.keys(ASSETS)) {
    out[`templates/${typeOfAsset(asset)}/${asset}.svg`] = templateSvg(asset)
    out[`liveries/UV01-UV-Check/${asset}.svg`] = uvCheckSvg(asset)
  }
  Object.assign(out, {
    'docs/img/airplane-top.svg': airplanePlan(false),
    'docs/img/airplane-bottom.svg': airplanePlan(true),
    'docs/img/airplane-left.svg': airplaneSide('left'),
    'docs/img/airplane-right.svg': airplaneSide('right'),
    'docs/img/helicopter-left.svg': helicopterSide('left'),
    'docs/img/helicopter-right.svg': helicopterSide('right'),
    'docs/img/helicopter-rotor.svg': helicopterRotor(),
    'docs/img/paraglider-top.svg': paragliderPlan(false),
    'docs/img/paraglider-bottom.svg': paragliderPlan(true),
    'docs/img/paraglider-harness.svg': paragliderHarness(),
    'docs/img/balloon.svg': balloonFigure(),
    'docs/img/blimp-left.svg': blimpSide('left'),
    'docs/img/blimp-right.svg': blimpSide('right'),
    'docs/img/blimp-fins-top.svg': blimpFins(false),
    'docs/img/blimp-fins-bottom.svg': blimpFins(true),
    'docs/img/source-pictures.svg': sourcePictures(),
    'docs/img/mask-math.svg': maskMath()
  })
  return out
}

if (import.meta.url === `file://${process.argv[1]}`) {
  for (const [file, content] of Object.entries(figures())) {
    fs.mkdirSync(path.dirname(path.join(REPO, file)), { recursive: true })
    fs.writeFileSync(path.join(REPO, file), content)
  }
  writeJson(path.join(REPO, 'liveries/UV01-UV-Check/livery.json'), uvCheckRecord())
  writeCatalog()
  console.log('Wrote templates, the UV check livery and docs/img figures.')
}
