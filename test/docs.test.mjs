// The docs show real, working code: each docs code block marked "example:" equals its examples/ file, and every
// example runs here (with three.js from demo/vendor and small stand-ins for the browser bits).
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { syncExamples, DOCS } from '../scripts/sync-docs.mjs'
import { findExample } from '../examples/find-designs.mjs'
import { paintModel } from '../examples/three-with-library.mjs'
import { plainLiveryMaterial } from '../examples/three-plain.mjs'
import { loadFromLiveriesSite } from '../examples/load-from-another-page.mjs'
import { listenForLiveries } from '../examples/listen-for-selection.mjs'
import { sendSelection, threeTextureMatrix } from '../src/index.js'

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const catalogFile = path.join(REPO, 'liveries', 'catalog.json')
const catalogURL = pathToFileURL(catalogFile).href
const fileFetch = async url => ({ ok: true, json: async () => JSON.parse(fs.readFileSync(new URL(url), 'utf8')) })
const THREE = await import('../demo/vendor/three.module.min.js')

test('docs code blocks are exact copies of examples/ (run npm run docs)', () => {
  let blocks = 0
  for (const doc of DOCS) {
    const text = fs.readFileSync(path.join(REPO, doc), 'utf8')
    blocks += (text.match(/<!-- example: /g) ?? []).length
    assert.equal(syncExamples(text), text, `${doc} is out of date`)
  }
  assert.ok(blocks >= 5, `found ${blocks} example blocks`)
})

test('the docs link to every guide and figure that exists', () => {
  const readme = fs.readFileSync(path.join(REPO, 'README.md'), 'utf8')
  for (const doc of ['docs/FORMAT.md', 'docs/USING.md', 'docs/CREATING.md']) assert.ok(readme.replace(/^<a href="https:\/\/avioweave\.github\.io\/">.*\n\n/, '').slice(0, 900).includes(doc), `README links ${doc} at the top`)
  for (const doc of DOCS) {
    const text = fs.readFileSync(path.join(REPO, doc), 'utf8')
    for (const [, link] of text.matchAll(/\]\(((?:\.\.\/|docs\/|img\/|\.\/)?[\w./-]+\.(?:svg|md|js|mjs))(?:#[\w-]+)?\)/g)) {
      const target = path.resolve(path.dirname(path.join(REPO, doc)), link)
      assert.ok(fs.existsSync(target), `${doc} links missing ${link}`)
    }
  }
})

test('examples/find-designs.mjs runs', async () => {
  const result = await findExample(catalogURL, fileFetch)
  assert.equal(result.count, 93)
  assert.ok(result.stripes.includes('C01 Running Stitch'))
  assert.deepEqual(result.palettes, ['Key colors', 'Colorful'])
  assert.match(result.boomMask, /O37-Monarch\/boom-mask\.png$/)
  assert.deepEqual(result.sourceOfDisplayPoint, [0.75, 0.5])
})

test('examples/three-with-library.mjs paints every airplane face and recolors', async () => {
  const catalog = JSON.parse(fs.readFileSync(catalogFile, 'utf8'))
  const design = catalog.liveries.find(e => e.id === 'C02')
  const meshes = Object.fromEntries(design.types.airplane.map(key => [key, new THREE.Mesh(new THREE.PlaneGeometry())]))
  const loaded = []
  const loadTexture = async url => { loaded.push(url); return new THREE.DataTexture(new Uint8Array([0, 0, 255, 255]), 1, 1) }
  const { materials, recolor } = await paintModel(THREE, { catalogURL, design, meshes, loadTexture })
  assert.equal(materials.length, 14)
  assert.equal(loaded.length, 4, 'one mask per picture: wing, nose, body, fin')
  assert.ok(Object.values(meshes).every(m => m.material.userData.liveryUniforms))
  recolor({ primary: '#000000' })
  assert.equal(materials[0].userData.liveryUniforms.liveryPrimary.value.getHex(), 0)
})

test('examples/three-plain.mjs builds the same texture matrix as the library', () => {
  const catalog = JSON.parse(fs.readFileSync(catalogFile, 'utf8'))
  const design = catalog.liveries[0]
  for (const key of ['wing.left.top', 'blimp.horizontalFin.left.top', 'balloon.gore', 'helicopter.rotorTip.bottom']) {
    const surface = design.surfaces[key]
    const texture = new THREE.DataTexture(new Uint8Array(4), 1, 1)
    const material = plainLiveryMaterial(THREE, texture, surface, design.colors)
    const m = threeTextureMatrix(surface)
    const e = texture.matrix.elements   // column-major
    assert.deepEqual([e[0], e[3], e[6], e[1], e[4], e[7]].map(n => +n.toFixed(9) + 0), m.slice(0, 6).map(n => +n.toFixed(9) + 0), key)
    assert.equal(texture.wrapS, surface.wrapU === 'repeat' ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping)
    const shader = { uniforms: {}, fragmentShader: '#include <common>\n#include <map_fragment>' }
    material.onBeforeCompile(shader)
    assert.match(shader.fragmentShader, /m\.r \* primary \+ m\.g \* accent \+ m\.b \* base/)
  }
})

test('examples/load-from-another-page.mjs finds masks, colors and thumbnails through the catalog', async () => {
  // A stand-in for the published site: the built catalog when there is one, else the repository catalog.
  const built = path.join(REPO, 'dist', 'catalog.json')
  const site = fs.existsSync(built) ? path.join(REPO, 'dist') + '/' : path.join(REPO, 'liveries') + '/'
  const result = await loadFromLiveriesSite(pathToFileURL(site).href, { id: 'C02', type: 'blimp', palette: 'colorful', fetchFn: fileFetch, page: pathToFileURL(REPO + '/').href })
  assert.equal(result.design.id, 'C02')
  assert.ok(result.colors.primary)
  assert.match(result.files.envelope.mask, /C02-Spearpoint\/envelope-mask\.png$/)
  assert.equal(result.files.envelope.texture, null, 'colorful: paint the mask with the palette colors')
  const keyColors = await loadFromLiveriesSite(pathToFileURL(site).href, { id: 'C02', type: 'blimp', fetchFn: fileFetch, page: pathToFileURL(REPO + '/').href })
  assert.match(keyColors.files.envelope.texture, /C02-Spearpoint\/envelope\.png$/)
  if (fs.existsSync(built)) {
    assert.match(result.thumbnail, /thumbs\/blimp\.webp$/)
    for (const file of [result.files.envelope.mask, keyColors.files.envelope.texture, result.thumbnail]) assert.ok(fs.existsSync(new URL(file)), `${file} is built`)
  }
})

test('examples/listen-for-selection.mjs hears the gallery (BroadcastChannel and localStorage)', async () => {
  const store = new Map()
  const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }
  sendSelection({ id: 'O12', type: 'balloon', palette: 'colorful' }, { storage, Channel: BroadcastChannel })
  const heard = []
  const stop = listenForLiveries(m => heard.push(m), { storage, Channel: BroadcastChannel })
  sendSelection({ id: 'C02', type: 'airplane', palette: 'custom', colors: { primary: '#111111', accent: '#222222', base: '#EEEEEE' }, registration: 'N0AVW' }, { storage, Channel: BroadcastChannel })
  await new Promise(resolve => setTimeout(resolve, 100))
  stop()
  assert.equal(heard[0].id, 'O12', 'the stored choice arrives first')
  assert.equal(heard[1].id, 'C02', 'then the live one')
  assert.equal(heard[1].registration, 'N0AVW')
})
