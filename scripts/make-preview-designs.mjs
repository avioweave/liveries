#!/usr/bin/env node
// Draws designs O46 Rickrack and O47 Flying Geese (batch B2) from the two planes of the AvioWeave Liveries social
// preview (docs/social-preview.jpg) that the first batch did not have, for all five aircraft types. Writes
// liveries/O46-Rickrack/ and liveries/O47-Flying-Geese/ (livery.json and 21 SVGs each).
//
//   O46 Rickrack       the yellow plane: a red lightning bolt along the side, a black-and-yellow checkered fin
//                      base = yellow, primary = red bolt, accent = black checkers
//   O47 Flying Geese   the dark blue plane: thin cyan and lime shards from mid-body that grow aft into a band of
//                      interlocking triangles and diamonds, sweeping up into a mosaic fin
//                      base = navy, primary = cyan, accent = lime (the preview's lighter blue becomes cyan or navy)
//
// The SVGs, like every design, paint in the key colors through CSS variables; the preview's colors are each type's
// "colorful" palette. Run: node scripts/make-preview-designs.mjs  (then npm run catalog / npm run build)
import fs from 'node:fs'
import path from 'node:path'
import { LIVERIES, readJson } from './lib/catalog-file.mjs'
import { KEY_COLORS } from '../src/types.js'

const PAINT = p => `fill="${KEY_COLORS[p]}" style="fill:var(--${p},${KEY_COLORS[p]})"`
const f = n => +n.toFixed(2)
const poly = (pts, p) => `<path ${PAINT(p)} d="M${pts.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}Z"/>`
const rect = (x, y, w, h, p) => `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" ${PAINT(p)}/>`
const svg = (w, h, parts, viewBox = `0 0 ${w} ${h}`) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${viewBox}" preserveAspectRatio="none">` +
  `<rect x="-4096" y="-4096" width="12288" height="12288" ${PAINT('base')}/>${parts.join('')}</svg>\n`
// Repeating pictures: draw every shape again one width to the left and right so the seam continues.
const wrapX = (w, draw) => [-w, 0, w].flatMap(dx => draw(dx))

function rng (seed) {
  let a = seed >>> 0
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

// ------------------------------------------------------------------------------------------------ Rickrack
// A lightning bolt from (x0, y0) to (x1, y1), thickness t: two sharp steps, pointed at both ends.
function bolt (x0, y0, x1, y1, t) {
  const upper = [[0, 0], [0.42, -0.6], [0.34, -0.04], [0.78, -0.55], [0.7, 0.02], [1, 0]]
  const lower = [[0.75, 0.6], [0.83, 0.08], [0.39, 0.55], [0.47, 0.02]]
  return [...upper, ...lower].map(([s, n]) => [x0 + (x1 - x0) * s, y0 + (y1 - y0) * s + n * t])
}
// A checkerboard of accent squares over [x, x + cols*s] x [y, y + rows*s]; the square at (0, 0) is accent when
// `first` is true.
function checker (x, y, cols, rows, s, first = true) {
  const out = []
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (((r + c) % 2 === 0) === first) out.push(rect(x + c * s, y + r * s, s, s, 'accent'))
  return out
}
// A rickrack (zigzag) band across a repeating picture: period p, peaks at x = 0, between yTop and yBottom.
function zigzagBand (w, y, amp, thick, p) {
  const top = []
  for (let x = -p; x <= w + p; x += p / 2) top.push([x, y + ((x / (p / 2)) % 2 === 0 ? -amp : amp)])
  return poly([...top, ...top.slice().reverse().map(([x, yy]) => [x, yy + thick])], 'primary')
}

function rickrack () {
  const S = {}
  // Airplane side: nose (768) + body (2048) are one 2816 x 512 picture. The bolt runs from behind the cowl to the
  // tail cone; the registration is lettered over it (backing auto adds a panel when needed).
  const side = poly(bolt(560, 300, 2770, 232, 200), 'primary')
  S.nose = svg(768, 512, [side])
  S.body = svg(2048, 512, [side], '768 0 2048 512')
  S.fin = svg(1024, 1024, checker(0, 0, 8, 8, 128))
  // Wing (also the horizontal stabilizers): a thin red rickrack trim on the outer span; no checkers off the tail.
  S.wing = svg(2048, 768, [poly(bolt(700, 300, 2000, 330, 120), 'primary')])
  // Helicopter.
  const cabin = [poly(bolt(160, 420, 1500, 370, 240), 'primary')]
  S.cabin = svg(1536, 768, cabin)
  S.door = svg(768, 768, cabin, '430.08 0 768 768')
  S.boom = svg(2048, 384, [poly(bolt(-200, 200, 1360, 180, 150), 'primary'), ...checker(1376, 0, 7, 4, 96)])
  S.helicopterFin = svg(1024, 1024, checker(0, 0, 8, 8, 128))
  S.rotorTip = svg(768, 256, [rect(608, 0, 160, 256, 'primary'), ...checker(448, 0, 2, 4, 64)])
  // Paraglider: the bolt across the middle span, checkered tips (the wingtip pictures are the outer quarters).
  const canopy = [poly(bolt(420, 330, 1628, 310, 220), 'primary'), ...checker(0, 0, 3, 8, 80), ...checker(1808, 0, 3, 8, 80, false)]
  S.canopy = svg(2048, 640, canopy)
  S.wingtip = svg(512, 640, canopy, '1536 0 512 640')
  const under = [poly(bolt(420, 320, 1628, 330, 200), 'primary'), ...checker(0, 0, 3, 8, 80), ...checker(1808, 0, 3, 8, 80, false)]
  S.underside = svg(2048, 640, under)
  S.wingtipBottom = svg(512, 640, under, '1536 0 512 640')
  S.harness = svg(512, 768, [poly(bolt(40, 250, 470, 520, 150), 'primary'), ...checker(0, 640, 8, 2, 64)])
  // Balloon: a rickrack band around the envelope, checkered crown and skirt.
  S.gore = svg(384, 1536, [zigzagBand(384, 760, 60, 110, 192)])
  S.crown = svg(768, 768, checker(0, 0, 8, 8, 96))
  S.skirt = svg(1024, 384, wrapX(1024, dx => checker(dx - 64, 0, 9, 3, 128)))
  S.basket = svg(1024, 512, [zigzagBand(1024, 200, 50, 90, 128)])
  // Blimp.
  S.envelope = svg(2048, 640, [poly(bolt(240, 330, 1880, 300, 280), 'primary')])
  S.blimpFin = svg(1024, 1024, checker(0, 0, 8, 8, 128))
  S.gondola = svg(1024, 512, [poly(bolt(80, 270, 950, 250, 180), 'primary')])
  return S
}

// ------------------------------------------------------------------------------------------------ Flying Geese
// A band of shards from x0 to x1: thin forward-pointing shards first, then "flying geese" blocks (a forward-pointing
// triangle with its two side triangles) and diamonds, growing aft. y(a) is the band's center line and hw(a) its
// half height for a = 0..1 along the band.
function geeseBand (x0, x1, y, hw, seed, { start = 0.32 } = {}) {
  const random = rng(seed)
  const X = a => x0 + (x1 - x0) * a
  const C = a => [X(a), y(a)]
  const T = a => [X(a), y(a) - hw(a)]
  const B = a => [X(a), y(a) + hw(a)]
  const pick = () => (random() < 0.55 ? 'primary' : 'accent')
  const other = p => (p === 'primary' ? 'accent' : 'primary')
  const out = []
  // Thin shards, staggered above and below the line, pointing forward.
  for (let k = 0; k < 9; k++) {
    const a0 = (k / 9) * start * 0.9
    const len = 0.05 + 0.12 * (a0 / start)
    const a1 = Math.min(start, a0 + len)
    const off = [0, -0.55, 0.55][k % 3] * hw(a1)
    const half = 0.4 * hw(a1)
    out.push(poly([[X(a0), y(a0) + off * 0.4], [X(a1), y(a1) + off - half], [X(a1), y(a1) + off + half]], k % 2 ? 'accent' : 'primary'))
  }
  // Geese blocks and diamonds, each a little longer than the one before.
  let a = start
  let i = 0
  while (a < 0.995) {
    const step = Math.min(0.03 + 0.06 * a, 1 - a)
    const b = a + step
    const m = (a + b) / 2
    const goose = pick()
    if (i % 4 === 3) {
      out.push(poly([C(a), [X(m), y(m) - hw(m)], C(b), [X(m), y(m) + hw(m)]], goose))
      if (random() < 0.6) out.push(poly([T(a), [X(m), y(m) - hw(m)], C(a)], other(goose)))
    } else {
      out.push(poly([C(a), T(b), B(b)], goose))
      if (random() < 0.7) out.push(poly([T(a), T(b), C(a)], other(goose)))
      if (random() < 0.5) out.push(poly([B(a), C(a), B(b)], other(goose)))
    }
    a = b
    i++
  }
  return out
}
// A mosaic of triangles over a w x h area (offset x, y): a jittered grid, each cell split along a random diagonal,
// colored cyan, lime or left navy.
function mosaic (x, y, w, h, cols, rows, seed, navyShare = 0.22) {
  const random = rng(seed)
  const pts = []
  for (let r = 0; r <= rows; r++) {
    pts.push([])
    for (let c = 0; c <= cols; c++) {
      const edge = r === 0 || c === 0 || r === rows || c === cols
      const jx = edge ? 0 : (random() - 0.5) * 0.6 * (w / cols)
      const jy = edge ? 0 : (random() - 0.5) * 0.6 * (h / rows)
      pts[r].push([x + (c * w) / cols + jx, y + (r * h) / rows + jy])
    }
  }
  const out = []
  const color = () => { const v = random(); return v < navyShare ? null : v < navyShare + (1 - navyShare) * 0.55 ? 'primary' : 'accent' }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const [p00, p10, p01, p11] = [pts[r][c], pts[r][c + 1], pts[r + 1][c], pts[r + 1][c + 1]]
      const tris = random() < 0.5 ? [[p00, p10, p11], [p00, p11, p01]] : [[p00, p10, p01], [p10, p11, p01]]
      for (const t of tris) { const p = color(); if (p) out.push(poly(t, p)) }
    }
  }
  return out
}
// A repeating row of triangles for skirts and baskets: up triangles (cyan) centered on x = k p, down triangles
// (lime) between them; symmetric about x = 0 so the seam's first and last columns match.
function triangleRow (w, y, h, p) {
  // All up triangles first, then all down ones: shared edges then anti-alias the same way at both seams.
  const ups = wrapX(w, dx => Array.from({ length: Math.round(w / p) + 1 }, (_, k) => poly([[dx + k * p - p / 2, y + h], [dx + k * p, y], [dx + k * p + p / 2, y + h]], 'primary')))
  const downs = wrapX(w, dx => Array.from({ length: Math.round(w / p) + 1 }, (_, k) => poly([[dx + k * p - p / 2, y], [dx + k * p, y + h], [dx + k * p + p / 2, y]].map(([x, yy]) => [x + p / 2, yy]), 'accent')))
  // A 6 px base-colored gap on the seam (x = 0 = w): slanted edges anti-alias slightly differently on each side of
  // it, and the gap keeps the picture's first and last columns identical.
  const seam = [rect(-3, y - 1, 6, h + 2, 'base'), rect(w - 3, y - 1, 6, h + 2, 'base')]
  return [...ups, ...downs, ...seam]
}

function flyingGeese () {
  const S = {}
  // Airplane side (nose 768 + body 2048 = 2816 wide): navy nose; shards start about mid-body below the canopy's aft
  // end, run along the lower-mid side and sweep up toward the fin.
  const yLine = a => 300 - 180 * Math.max(0, (a - 0.5) / 0.5) ** 1.4
  const hw = a => 22 + 230 * a ** 0.9
  const side = geeseBand(1080, 2816, yLine, hw, 46)
  S.nose = svg(768, 512, [])
  S.body = svg(2048, 512, side, '768 0 2048 512')
  S.fin = svg(1024, 1024, mosaic(0, 0, 1024, 1024, 7, 7, 4701))
  // Wing (also the stabilizers): a few shards near the tip, pointing inboard; a light touch of the mosaic.
  const tipShards = []
  for (let k = 0; k < 5; k++) {
    const x = 1500 + k * 100
    const y = 220 + (k % 2) * 220
    tipShards.push(poly([[x, y + 90], [x + 260, y], [x + 260, y + 180]], k % 2 ? 'accent' : 'primary'))
  }
  S.wing = svg(2048, 768, tipShards)
  // Helicopter: shards from mid-cabin growing aft, continuing along the boom into a mosaic fin.
  const cabin = geeseBand(520, 1536, a => 450 - 60 * a, a => 24 + 240 * a ** 0.9, 4702)
  S.cabin = svg(1536, 768, cabin)
  S.door = svg(768, 768, cabin, '430.08 0 768 768')
  S.boom = svg(2048, 384, geeseBand(0, 2048, a => 200 - 60 * a, a => 60 + 110 * a, 4703, { start: 0.12 }))
  S.helicopterFin = svg(1024, 1024, mosaic(0, 0, 1024, 1024, 7, 7, 4704))
  S.rotorTip = svg(768, 256, [poly([[420, 128], [700, 20], [700, 236]], 'primary'), poly([[560, 128], [768, 60], [768, 196]], 'accent')])
  // Paraglider: shards small at the center, growing toward both tips.
  const half = (seed, flip) => geeseBand(1024, flip ? 0 : 2048, a => 330, a => 14 + 230 * a ** 1.3, seed, { start: 0.25 })
  S.canopy = svg(2048, 640, [...half(4705, true), ...half(4706, false)])
  S.wingtip = svg(512, 640, [...half(4705, true), ...half(4706, false)], '1536 0 512 640')
  S.underside = svg(2048, 640, [...half(4707, true), ...half(4708, false)])
  S.wingtipBottom = svg(512, 640, [...half(4707, true), ...half(4708, false)], '1536 0 512 640')
  S.harness = svg(512, 768, geeseBand(0, 512, a => 520 - 220 * a, a => 20 + 120 * a, 4709, { start: 0.3 }))
  // Balloon: on each gore the shards fall from the crown and grow toward the mouth (kept inside the gore so the
  // seams match); a star of shards on the crown; triangle rows on the skirt and basket.
  const goreShards = []
  for (let k = 0; k < 7; k++) {
    const y0 = 200 + k * 170
    const h = 90 + k * 30
    const w = 50 + k * 18
    goreShards.push(poly([[192, y0], [192 - w, y0 + h], [192 + w, y0 + h]], k % 2 ? 'accent' : 'primary'))
  }
  S.gore = svg(384, 1536, goreShards)
  const star = []
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * 2 * Math.PI
    const p = (r, d) => [384 + r * Math.sin(a + d), 384 - r * Math.cos(a + d)]
    star.push(poly([p(60, 0), p(330, -0.16), p(330, 0.16)], k % 2 ? 'accent' : 'primary'))
  }
  S.crown = svg(768, 768, star)
  S.skirt = svg(1024, 384, triangleRow(1024, 110, 170, 128))
  S.basket = svg(1024, 512, triangleRow(1024, 170, 170, 128))
  // Blimp: the side band from mid-envelope growing aft and up toward the fins.
  S.envelope = svg(2048, 640, geeseBand(700, 2048, a => 380 - 200 * Math.max(0, (a - 0.5) / 0.5) ** 1.4, a => 26 + 270 * a ** 0.9, 4710))
  S.blimpFin = svg(1024, 1024, mosaic(0, 0, 1024, 1024, 7, 7, 4711))
  S.gondola = svg(1024, 512, geeseBand(300, 1024, a => 300, a => 10 + 120 * a, 4712, { start: 0.3 }))
  return S
}

// ------------------------------------------------------------------------------------------------ records
const PROVENANCE = 'Adapted from the AvioWeave Liveries social preview, which Lewis Moten made with ChatGPT.'
function record (template, { id, name, folder, series, sourceName, palette }) {
  const r = JSON.parse(JSON.stringify(template))
  r.id = id
  r.name = name
  r.batch = 'B2'
  r.collection = 'Original'
  r.series = series
  r.sourceName = sourceName
  r.sourceFile = 'docs/social-preview.jpg'
  r.colors = { ...KEY_COLORS }
  for (const type of Object.keys(r.aircraftPalettes)) r.aircraftPalettes[type] = { default: { ...KEY_COLORS }, colorful: { ...palette } }
  return { folder, record: r }
}

const template = readJson(path.join(LIVERIES, 'O05-Hot-Rod', 'livery.json'))
const designs = [
  { ...record(template, { id: 'O46', name: 'Rickrack', folder: 'O46-Rickrack', series: 'Racing', sourceName: 'Social preview: yellow plane (bolt with checkered tail)', palette: { primary: '#E0241B', accent: '#111111', base: '#F7D117' } }), svgs: rickrack() },
  { ...record(template, { id: 'O47', name: 'Flying Geese', folder: 'O47-Flying-Geese', series: 'Abstract', sourceName: 'Social preview: dark blue plane (cyan and lime shards)', palette: { primary: '#22C3E6', accent: '#A6E22E', base: '#1C2A7A' } }), svgs: flyingGeese() }
]
for (const { folder, record: r, svgs } of designs) {
  const dir = path.join(LIVERIES, folder)
  fs.mkdirSync(dir, { recursive: true })
  for (const [name, asset] of Object.entries(r.assets)) {
    if (!svgs[name]) throw new Error(`${r.id}: no picture for ${name}`)
    fs.writeFileSync(path.join(dir, asset.vector), svgs[name])
  }
  fs.writeFileSync(path.join(dir, 'livery.json'), JSON.stringify(r, null, 2) + '\n')
  console.log(`${r.id} ${r.name}: ${Object.keys(r.assets).length} pictures -> liveries/${folder}/`)
}
export { PROVENANCE }
