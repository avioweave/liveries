// Gallery thumbnails: the recolor mapping that paints a thumbnail mask in the chosen colors, and the build's choice
// of pictures (the clean body, never the delivered one with its blank registration area).
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import * as L from '../src/index.js'
import { THUMBNAILS, thumbnailParts, thumbnailFile, thumbnailMaskFile } from '../scripts/lib/thumbnails.mjs'

const colors = { primary: '#12A4B6', accent: '#F2C14E', base: '#14213D' }
const px = (...pixels) => new Uint8ClampedArray(pixels.flat())
const at = (data, i) => [...data.slice(i * 4, i * 4 + 4)]

test('paintMaskPixels: pure mask pixels become exactly the chosen colors', () => {
  const out = L.paintMaskPixels(px([255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255]), colors)
  assert.deepEqual(at(out, 0), [...L.hexToRgb(colors.primary), 255])
  assert.deepEqual(at(out, 1), [...L.hexToRgb(colors.accent), 255])
  assert.deepEqual(at(out, 2), [...L.hexToRgb(colors.base), 255])
})

test('paintMaskPixels: anti-aliased edges blend in linear light, like mixPaint and the 3D material', () => {
  for (const [r, g, b] of [[102, 0, 153], [128, 127, 0], [0, 40, 215], [85, 85, 85], [1, 0, 254]]) {
    const out = L.paintMaskPixels(px([r, g, b, 255]), colors)
    const want = L.hexToRgb(L.mixPaint([r / 255, g / 255, b / 255], colors))
    at(out, 0).slice(0, 3).forEach((c, i) => assert.ok(Math.abs(c - want[i]) <= 1, `${[r, g, b]}: ${at(out, 0)} vs ${want}`))
  }
})

test('paintMaskPixels: no pure key color comes out of any mask pixel when other colors are chosen', () => {
  const mask = []
  for (let r = 0; r <= 255; r += 15) for (let g = 0; g <= 255 - r; g += 15) mask.push([r, g, 255 - r - g, 255])
  const out = L.paintMaskPixels(px(...mask), colors)
  const keys = Object.values(L.MASK_COLORS).map(h => L.hexToRgb(h).join())
  for (let i = 0; i < mask.length; i++) assert.ok(!keys.includes(at(out, i).slice(0, 3).join()), `mask ${mask[i]} -> ${at(out, i)}`)
})

test('paintMaskPixels: weights are normalized; transparent and empty pixels stay transparent', () => {
  // A shrunk thumbnail's edge: half covered, channels not adding up to 255.
  const out = L.paintMaskPixels(px([60, 0, 0, 128], [0, 0, 0, 255], [255, 0, 0, 0], [200, 0, 0, 255]), colors)
  assert.deepEqual(at(out, 0), [...L.hexToRgb(colors.primary), 128])
  assert.deepEqual(at(out, 1), [0, 0, 0, 0])
  assert.deepEqual(at(out, 2), [0, 0, 0, 0])
  assert.deepEqual(at(out, 3), [...L.hexToRgb(colors.primary), 255])
})

test('paintMaskPixels: writes into a given array (the gallery reuses one per repaint)', () => {
  const target = new Uint8ClampedArray(4)
  assert.equal(L.paintMaskPixels(px([0, 0, 255, 255]), L.KEY_COLORS, target), target)
  assert.deepEqual([...target], [255, 255, 255, 255])
})

const catalog = JSON.parse(fs.readFileSync(new URL('../liveries/catalog.json', import.meta.url)))

test('thumbnails use the clean body when a design has one, and only for the body', () => {
  const overlays = JSON.parse(fs.readFileSync(new URL('../liveries/registration-overlays.json', import.meta.url)))
  for (const id of ['C01', 'O09', 'O12', 'UV01']) {
    const record = catalog.liveries.find(e => e.id === id)
    assert.ok(overlays[id], `${id} has a clean body`)
    const parts = thumbnailParts(record, 'airplane', { clean: true })
    const body = parts.find(p => p.asset === 'body')
    assert.equal(body.texture, 'body-clean.png', id)
    assert.equal(body.mask, 'body-clean-mask.png', id)
    for (const p of parts.filter(p => p.asset !== 'body')) assert.equal(p.mask, record.assets[p.asset].mask)
  }
  const C01 = catalog.liveries.find(e => e.id === 'C01')
  assert.equal(thumbnailParts(C01, 'airplane').find(p => p.asset === 'body').mask, 'body-mask.png', 'no clean body: the body itself')
  assert.equal(thumbnailParts(C01, 'balloon').find(p => p.asset === 'gore').lefts.length, 4)
  assert.ok(Object.keys(THUMBNAILS).every(t => thumbnailParts(C01, t).length > 0))
  assert.equal(thumbnailFile('blimp'), 'thumbs/blimp.webp')
  assert.equal(thumbnailMaskFile('blimp'), 'thumbs/blimp-mask.webp')
})

test('plain painted parts share the livery finish (the same shine as the paint)', async () => {
  const THREE = await import('../demo/vendor/three.module.min.js')
  assert.deepEqual({ ...L.LIVERY_FINISH }, { roughness: 0.45, metalness: 0.05 })
  assert.ok(Object.isFrozen(L.LIVERY_FINISH))
  const mask = new THREE.DataTexture(new Uint8Array([0, 0, 255, 255]), 1, 1)
  const paint = L.createLiveryMaterial(THREE, { mask, colors: L.KEY_COLORS })
  assert.equal(paint.roughness, L.LIVERY_FINISH.roughness)
  assert.equal(paint.metalness, L.LIVERY_FINISH.metalness)
  const preview = fs.readFileSync(new URL('../demo/preview.js', import.meta.url), 'utf8')
  assert.match(preview, /base: new THREE\.MeshStandardMaterial\(\{ \.\.\.LIVERY_FINISH,/, 'the preview builds its plain base material from LIVERY_FINISH')
})
