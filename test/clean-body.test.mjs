// Clean body masks (npm run build): outside the overlay's footprint every byte equals the original mask, and every
// pixel's three paints still add up to 255. The footprint is recomputed here from the SVG, independently of the
// build. Checks every 6th design by default; CLEAN_ALL=1 checks all. Skipped when dist/ has not been built.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { REPO, LIVERIES } from '../scripts/lib/catalog-file.mjs'
import { renderSvg } from '../scripts/lib/raster.mjs'
import { footprintSvg, regionFromFootprint, cleanSvg, baseElements, applyCleanFix, cleanFixShapes, CLEAN_FIX_FILE } from '../scripts/lib/clean-body.mjs'
import { readOverlays } from '../scripts/derive-clean-bodies.mjs'
import { maskSvg } from '../src/svg.js'

const DIST = path.join(REPO, 'dist', 'liveries')
const overlays = readOverlays()
const catalog = JSON.parse(fs.readFileSync(path.join(LIVERIES, 'catalog.json')))
const designs = catalog.liveries.filter(e => overlays[e.id])
const fixedDesigns = designs.filter(e => fs.existsSync(path.join(LIVERIES, e.folder, CLEAN_FIX_FILE)))
// Every design with a clean fix is always checked, plus every 6th design (or all with CLEAN_ALL=1).
const sample = process.env.CLEAN_ALL ? designs : designs.filter((e, i) => i % 6 === 0 || fixedDesigns.includes(e))
const review = JSON.parse(fs.readFileSync(path.join(LIVERIES, 'clean-body-review.json'))).designs
const raw = async file => new Uint8Array(await sharp(file).removeAlpha().raw().toBuffer())

test('every design with a registration box was checked; each recorded overlay is exactly once in its body.svg', () => {
  for (const e of catalog.liveries.filter(e => e.bodyID)) assert.ok(e.id in overlays, `${e.id}: run npm run derive`)
  assert.ok(designs.length >= 90)
  for (const e of designs) {
    const svg = fs.readFileSync(path.join(LIVERIES, e.folder, 'body.svg'), 'utf8')
    const clean = cleanSvg(svg, overlays[e.id].element)
    assert.equal(baseElements(clean).length, baseElements(svg).length - 1, e.id)
    assert.equal(svg.length - clean.length, overlays[e.id].element.length)
  }
})

test(`clean masks equal the originals byte for byte outside the overlay (${sample.length} designs)`, { skip: !fs.existsSync(DIST) && 'run npm run build first' }, async () => {
  const { width: w, height: h } = catalog.liveries[0].assets.body
  for (const e of sample) {
    const folder = path.join(DIST, e.folder)
    const svg = fs.readFileSync(path.join(LIVERIES, e.folder, 'body.svg'), 'utf8')
    const region = regionFromFootprint(await renderSvg(maskSvg(footprintSvg(svg, overlays[e.id].element)), w, h), w, h)
    const [orig, clean, origColor, cleanColor] = await Promise.all(['body-mask.png', 'body-clean-mask.png', 'body.png', 'body-clean.png'].map(f => raw(path.join(folder, f))))
    let outside = 0
    let changedInside = 0
    for (let i = 0; i < w * h; i++) {
      const k = i * 3
      const sum = clean[k] + clean[k + 1] + clean[k + 2]
      assert.ok(Math.abs(sum - 255) <= 1, `${e.id}: mask pixel ${i} sums to ${sum}`)
      if (region[i]) { if (clean[k] !== orig[k] || clean[k + 1] !== orig[k + 1] || clean[k + 2] !== orig[k + 2]) changedInside++; continue }
      outside++
      for (let c = 0; c < 3; c++) {
        if (clean[k + c] !== orig[k + c]) assert.fail(`${e.id}: mask byte differs outside the overlay at pixel ${i}`)
        if (cleanColor[k + c] !== origColor[k + c]) assert.fail(`${e.id}: color byte differs outside the overlay at pixel ${i}`)
      }
    }
    assert.ok(outside > w * h * 0.4, `${e.id}: most of the picture is outside the overlay`)
    assert.ok(changedInside > 0, `${e.id}: the clean body changes something inside the overlay`)
  }
})

test('clean fixes: each one is reviewed, holds only key-color shapes, and changes pixels only inside the footprint', async () => {
  const { width: w, height: h } = catalog.liveries[0].assets.body
  assert.deepEqual(fixedDesigns.map(e => e.id).sort(), Object.keys(review).filter(id => review[id].outcome === 'fixed').sort(), 'fix files and review notes agree')
  for (const [id, r] of Object.entries(review)) {
    assert.ok(['kept', 'fixed', 'approved', 'revised'].includes(r.outcome), id)
    assert.ok(r.note.startsWith(`${r.outcome}: `), `${id}: the note starts with its outcome`)
    if (r.outcome === 'kept') assert.match(r.note, /appear|visible/, `${id}: says where the kept feature appears`)
  }
  assert.throws(() => cleanFixShapes('<svg><script>x</script></svg>'))
  for (const e of fixedDesigns) {
    const fixText = fs.readFileSync(path.join(LIVERIES, e.folder, CLEAN_FIX_FILE), 'utf8')
    for (const m of cleanFixShapes(fixText).matchAll(/(?:fill|stroke)="([^"]+)"/g)) assert.match(m[1], /^(#D71928|#1548AC|#FFFFFF|none)$/, `${e.id}: key colors only`)
    const svg = fs.readFileSync(path.join(LIVERIES, e.folder, 'body.svg'), 'utf8')
    const element = overlays[e.id].element
    const region = regionFromFootprint(await renderSvg(maskSvg(footprintSvg(svg, element)), w, h), w, h)
    const [unfixed, fixed] = await Promise.all([cleanSvg(svg, element), applyCleanFix(svg, element, fixText)].map(s => renderSvg(maskSvg(s), w, h)))
    let changed = 0
    for (let i = 0; i < w * h; i++) {
      const differs = [0, 1, 2].some(c => unfixed[i * 3 + c] !== fixed[i * 3 + c])
      if (!differs) continue
      assert.ok(region[i], `${e.id}: the fix changes pixel ${i % w},${Math.floor(i / w)} outside the footprint`)
      changed++
    }
    assert.ok(changed > 100, `${e.id}: the fix changes something (${changed} px)`)
  }
})
