// Catalog integrity: the 90 Fleet designs plus the UV check, every file present, every record valid, mirrored
// pairs consistent, generated files up to date, and a sample of masks rendered from the SVGs adding up to 1.
// (`npm run validate` renders every mask of every design; the import report covers the shipped PNGs.)
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateLivery, checkMaskSum, checkWrapColumns, mirrorKey, AIRCRAFT_TYPES, ASSETS, KEY_COLORS, maskSvg, svgPaintReport } from '../src/index.js'
import { catalogText, designFolders, LIVERIES } from '../scripts/lib/catalog-file.mjs'
import { figures, uvCheckRecord } from '../scripts/make-figures.mjs'
import { renderSvg } from '../scripts/lib/raster.mjs'

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const catalog = JSON.parse(fs.readFileSync(path.join(LIVERIES, 'catalog.json'), 'utf8'))

test('catalog: schema version 2, 90 Fleet designs in batch B1 plus the UV check', () => {
  assert.equal(catalog.schemaVersion, 2)
  assert.match(catalog.provenance, /ChatGPT by Lewis Moten/)
  assert.deepEqual(catalog.keyColors, KEY_COLORS)
  assert.deepEqual(Object.keys(catalog.types), ['airplane', 'helicopter', 'paraglider', 'balloon', 'blimp'])
  const b1 = catalog.liveries.filter(e => e.batch === 'B1')
  assert.equal(b1.length, 90)
  assert.equal(b1.filter(e => /^C\d\d$/.test(e.id)).length, 45)
  assert.equal(b1.filter(e => /^O\d\d$/.test(e.id)).length, 45)
  assert.equal(new Set(catalog.liveries.map(e => e.id)).size, catalog.liveries.length, 'IDs are unique')
  assert.ok(catalog.liveries.some(e => e.id === 'UV01' && e.batch === 'TOOLS'))
  // Batch B2: the two planes from the social preview.
  assert.deepEqual(catalog.liveries.filter(e => e.batch === 'B2').map(e => `${e.id} ${e.name}`), ['O46 Rickrack', 'O47 Flying Geese'])
  assert.match(catalog.batches.find(b => b.id === 'B2').provenance, /social preview, which Lewis Moten made with ChatGPT/)
  const names = catalog.liveries.map(e => e.name.toLowerCase())
  assert.equal(new Set(names).size, names.length, 'names are unique')
  assert.equal(catalog.batches.find(b => b.id === 'B1').count, 90)
  for (const e of b1) {
    assert.ok(e.sourceName && e.sourceFile, `${e.id} keeps its original name and file`)
    assert.deepEqual(Object.keys(e.types), Object.keys(AIRCRAFT_TYPES), `${e.id} paints all five types`)
  }
})

test('catalog.json is up to date with the design folders', () => {
  assert.equal(fs.readFileSync(path.join(LIVERIES, 'catalog.json'), 'utf8'), catalogText(), 'run npm run catalog')
})

test('every design validates and has every SVG it names; only livery.json and SVGs are committed', () => {
  const seen = new Set()
  for (const folder of designFolders()) {
    const dir = path.join(LIVERIES, folder)
    const record = JSON.parse(fs.readFileSync(path.join(dir, 'livery.json'), 'utf8'))
    const { errors, warnings } = validateLivery(record, { existingIds: seen, fileExists: f => fs.existsSync(path.join(dir, f)) })
    seen.add(record.id)
    assert.deepEqual(errors, [], `${record.id}: ${JSON.stringify(errors)}`)
    assert.deepEqual(warnings, [], `${record.id}: ${JSON.stringify(warnings)}`)
    for (const file of fs.readdirSync(dir)) assert.match(file, /^(livery\.json|[a-zA-Z]+\.svg|body\.clean-fix\.svg)$/, `${folder}/${file} should not be committed`)
    assert.equal(fs.readdirSync(dir).filter(f => f.endsWith('.svg') && f !== 'body.clean-fix.svg').length, Object.keys(ASSETS).length)
  }
})

test('left and right surfaces mirror each other; top and bottom faces are consistent', () => {
  for (const entry of catalog.liveries) {
    for (const [key, s] of Object.entries(entry.surfaces)) {
      const other = mirrorKey(key)
      if (!other) continue
      const t = entry.surfaces[other]
      assert.equal(t.asset, s.asset, `${entry.id} ${key}`)
      assert.notEqual(t.flipU, s.flipU, `${entry.id} ${key}: opposite flipU`)
      assert.equal(t.flipV, s.flipV, `${entry.id} ${key}: same flipV`)
      assert.equal(t.rotationDegrees || 0, s.rotationDegrees || 0)
      // A wing's top and bottom on the same side are mirrored too (seen from above and from below).
      if (key.endsWith('.top') && entry.surfaces[key.replace(/\.top$/, '.bottom')]?.asset === s.asset && !key.startsWith('helicopter')) {
        assert.notEqual(entry.surfaces[key.replace(/\.top$/, '.bottom')].flipU, s.flipU, `${entry.id} ${key}: top and bottom mirror`)
      }
    }
  }
})

test('no paint escapes the three variables in any SVG', () => {
  for (const folder of designFolders()) {
    for (const file of fs.readdirSync(path.join(LIVERIES, folder)).filter(f => f.endsWith('.svg'))) {
      const report = svgPaintReport(fs.readFileSync(path.join(LIVERIES, folder, file), 'utf8'))
      assert.deepEqual(report.fixedColorTags, [], `${folder}/${file}`)
    }
  }
})

test('templates, the UV check livery and the doc figures are up to date and the right sizes', () => {
  for (const [file, content] of Object.entries(figures())) {
    assert.equal(fs.readFileSync(path.join(REPO, file), 'utf8'), content, `${file} is stale: run npm run figures`)
  }
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(LIVERIES, 'UV01-UV-Check/livery.json'), 'utf8')), uvCheckRecord())
  for (const [asset, spec] of Object.entries(ASSETS)) {
    const type = Object.keys(AIRCRAFT_TYPES).find(t => Object.values(AIRCRAFT_TYPES[t].surfaces).some(s => s.asset === asset))
    const svg = fs.readFileSync(path.join(REPO, 'templates', type, `${asset}.svg`), 'utf8')
    assert.match(svg, new RegExp(`<svg [^>]*width="${spec.width}" height="${spec.height}"`), `templates/${type}/${asset}.svg size`)
    assert.match(svg, /<g id="guides">/)
  }
})

test('masks rendered from the SVGs add up to 1 (sample: every picture of four designs) and repeats are seamless', async () => {
  for (const id of ['C01', 'C27', 'O37', 'UV01']) {
    const entry = catalog.liveries.find(e => e.id === id)
    for (const [name, asset] of Object.entries(entry.assets)) {
      const spec = ASSETS[name]
      const svg = fs.readFileSync(path.join(LIVERIES, entry.folder, asset.vector), 'utf8')
      const mask = await renderSvg(maskSvg(svg), spec.width, spec.height, { supersample: 2 })
      const sum = checkMaskSum(mask, spec.width, spec.height, { channels: 3 })
      assert.ok(sum.ok, `${id} ${name}: ${sum.badPixels} pixels off by up to ${sum.worstDeviation}`)
      if (spec.wrapU === 'repeat') assert.ok(checkWrapColumns(mask, spec.width, spec.height, { channels: 3, tolerance: 8 }).ok, `${id} ${name} seam`)
    }
  }
})
