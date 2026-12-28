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
import { footprintSvg, regionFromFootprint, cleanSvg, baseElements } from '../scripts/lib/clean-body.mjs'
import { readOverlays } from '../scripts/derive-clean-bodies.mjs'
import { maskSvg } from '../src/svg.js'

const DIST = path.join(REPO, 'dist', 'liveries')
const overlays = readOverlays()
const catalog = JSON.parse(fs.readFileSync(path.join(LIVERIES, 'catalog.json')))
const designs = catalog.liveries.filter(e => overlays[e.id])
const sample = process.env.CLEAN_ALL ? designs : designs.filter((_, i) => i % 6 === 0)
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
