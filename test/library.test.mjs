// The library's pure parts: surface transforms, texture matrices, palettes, search, colors, selection messages.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import * as L from '../src/index.js'

const catalog = L.normalizeCatalog(JSON.parse(fs.readFileSync(new URL('../liveries/catalog.json', import.meta.url))))
const C01 = catalog.liveries.find(e => e.id === 'C01')
const close = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < 1e-9)

test('VERSION matches package.json', () => {
  const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url)))
  assert.equal(L.VERSION, pkg.version)
  assert.equal(pkg.name, '@lewismoten/avioweave-liveries')
  assert.equal(pkg.license, 'MIT')
  assert.equal(pkg.dependencies, undefined, 'the library has no runtime dependencies (three.js is passed in)')
})

test('displayToSource: flips first, then the clockwise rotation is undone', () => {
  assert.deepEqual(L.displayToSource({ flipU: false, flipV: false }, 0.2, 0.3), [0.2, 0.3])
  assert.deepEqual(L.displayToSource({ flipU: true, flipV: false }, 0.2, 0.3), [0.8, 0.3])
  assert.ok(close(L.displayToSource({ flipU: false, flipV: true }, 0.2, 0.3), [0.2, 0.7]))
  // Turned a quarter clockwise: the display's left edge is the stored picture's bottom edge.
  assert.deepEqual(L.displayToSource({ rotationDegrees: 90 }, 0, 0.5), [0.5, 1])
  assert.ok(close(L.displayToSource({ rotationDegrees: 90, flipU: true }, 0, 0.5), [0.5, 0]))
})

test('surfaceMatrix and resolveSurface agree with sourceUV on every surface', () => {
  const url = 'https://example.com/liveries/catalog.json'
  for (const key of Object.keys(C01.surfaces)) {
    const s = L.resolveSurface(C01, key, url, 'colorful')
    for (const [u, v] of [[0, 0], [1, 0], [0, 1], [0.3, 0.8]]) {
      const [[a, b, c], [d, e, f]] = s.matrix
      assert.ok(close([a * u + b * v + c, d * u + e * v + f], s.sourceUV(u, v)), key)
    }
    assert.match(s.mask, /^https:\/\/example\.com\/liveries\/C01-Running-Stitch\/[a-zA-Z]+-mask\.png$/)
    assert.match(s.texture, /-colorful\.png$/)
    assert.equal(s.scale === null, Boolean(C01.surfaces[key].rotationDegrees))
  }
  // The published catalog has no colorful file names: no texture, paint the mask with the colors.
  const published = { ...C01, assets: Object.fromEntries(Object.entries(C01.assets).map(([n, a]) => { const { colorful, ...rest } = a; return [n, rest] })) }
  const s = L.resolveSurface(published, 'wing.left.top', url, 'colorful')
  assert.equal(s.texture, null)
  assert.match(s.mask, /wing-mask\.png$/)
  assert.equal(s.colors.primary, C01.aircraftPalettes.airplane.colorful.primary)
})

test('threeTextureMatrix samples the right stored pixel in three.js (bottom-left, flipY) coordinates', () => {
  for (const key of Object.keys(C01.surfaces)) {
    const surface = C01.surfaces[key]
    const m = L.threeTextureMatrix(surface)
    for (const [u, v] of [[0.1, 0.2], [0.9, 0.4], [0.5, 0.95]]) {
      const [su, sv] = L.displayToSource(surface, u, v)
      const x = u
      const y = 1 - v
      const got = [m[0] * x + m[1] * y + m[2], m[3] * x + m[4] * y + m[5]]
      assert.ok(close(got, [su, 1 - sv]), `${key} at ${u},${v}`)
    }
  }
})

test('displayedEdges reproduces the screenEdges of every catalog surface', () => {
  for (const entry of catalog.liveries) {
    for (const type of Object.keys(entry.types)) {
      for (const key of entry.types[type]) {
        const spec = L.AIRCRAFT_TYPES[type].surfaces[key]
        assert.deepEqual(L.displayedEdges(L.ASSETS[spec.asset].edges, entry.surfaces[key], spec.edgeNames), entry.surfaces[key].screenEdges, `${entry.id} ${key}`)
      }
    }
  }
})

test('findLiveries searches ID, name, series, collection and previous motif; filters combine', () => {
  assert.deepEqual(L.findLiveries(catalog, { text: 'o37' }).map(e => e.id), ['O37'])
  assert.ok(L.findLiveries(catalog, { text: 'running stitch' }).some(e => e.id === 'C01'))
  assert.ok(L.findLiveries(catalog, { text: C01.sourceName }).some(e => e.id === 'C01'), 'previous motif name')
  const classic = L.findLiveries(catalog, { collection: 'Classic' })
  assert.equal(classic.length, 45)
  const series = L.findLiveries(catalog, { collection: 'Original', series: 'Nature' })
  assert.equal(series.length, 9)
  assert.equal(L.findLiveries(catalog, { aircraftType: 'balloon' }).length, catalog.liveries.length)
  assert.equal(L.findLiveries(catalog, { text: 'zzzz-nothing' }).length, 0)
})

test('designPalettes: key colors first, then colorful', () => {
  const pals = L.designPalettes(C01, 'blimp')
  assert.deepEqual(pals.map(p => p.name), ['default', 'colorful'])
  assert.deepEqual(pals[0].colors, L.KEY_COLORS)
  assert.equal(pals[0].label, 'Key colors')
})

test('mixPaint does the mask math in linear light', () => {
  assert.equal(L.mixPaint([1, 0, 0], L.KEY_COLORS), '#D71928')
  assert.equal(L.mixPaint([0, 0, 1], L.KEY_COLORS), '#FFFFFF')
  // Half red, half white in linear light is lighter than the sRGB average.
  const half = L.hexToRgb(L.mixPaint([0.5, 0, 0.5], { primary: '#000000', accent: '#000000', base: '#FFFFFF' }))
  assert.ok(half[0] > 180 && half[0] < 190, `got ${half}`)
})

test('shuffleColors gives readable, varied schemes with many non-white bases', () => {
  const random = L.seededRandom(42)
  const runs = Array.from({ length: 300 }, () => L.shuffleColors(random))
  for (const c of runs) {
    assert.ok(L.contrastRatio(c.primary, c.base) >= 3, JSON.stringify(c))
    assert.ok(L.contrastRatio(c.accent, c.base) >= 3, JSON.stringify(c))
  }
  const white = runs.filter(c => c.base === '#FFFFFF').length
  const dark = runs.filter(c => L.luminance(c.base) < 0.05).length
  assert.ok(white < runs.length * 0.2, `white bases: ${white}`)
  assert.ok(dark > runs.length * 0.2, `dark bases: ${dark}`)
  assert.ok(new Set(runs.map(c => c.base)).size > 200)
})

test('recolorSvg and maskSvg replace only the paint variables', () => {
  const svg = '<svg><rect style="fill:var(--primary,#D71928)"/><path style="stroke:var(--accent,#1548AC)"/><rect style="fill:var(--base,#FFFFFF)"/></svg>'
  assert.equal(L.maskSvg(svg), '<svg><rect style="fill:#FF0000"/><path style="stroke:#00FF00"/><rect style="fill:#0000FF"/></svg>')
  assert.match(L.recolorSvg(svg, { primary: '#123456' }), /fill:#123456.*stroke:#1548AC/)
})

test('bodyIDRect and registrationPlacement put the registration inside the box on both sides', () => {
  const left = L.bodyIDRect(C01, 'left')
  const right = L.bodyIDRect(C01, 'right')
  assert.ok(close([left.minU, left.maxU], [0.46, 0.81]))
  assert.ok(close([right.source.minU, right.source.maxU], [left.minU, left.maxU]), 'the right box lands on the same stored pixels')
  const place = L.registrationPlacement(C01, 'left', { faceWidth: 2048, faceHeight: 512, text: 'NAVIO' })
  assert.ok(place.letterHeight > 50 && place.letterHeight <= place.height)
  assert.ok(place.centerX > place.x && place.centerX < place.x + place.width)
})

test('selection messages follow the documented format', () => {
  const sent = []
  const store = new Map()
  class FakeChannel { constructor (name) { this.name = name } postMessage (m) { sent.push([this.name, m]) } close () {} }
  const storage = { setItem: (k, v) => store.set(k, v), getItem: k => store.get(k) ?? null }
  const m = L.sendSelection({ id: 'C02', type: 'blimp', palette: 'custom', colors: { primary: '#0b6e4f', accent: '#f2c14e', base: '#14213d' }, registration: 'navio' }, { storage, Channel: FakeChannel })
  assert.deepEqual(sent[0], ['avioweave-livery', m])
  assert.deepEqual(JSON.parse(store.get('avioweave.livery.selection')), m)
  assert.deepEqual(m.colors, { primary: '#0B6E4F', accent: '#F2C14E', base: '#14213D' })
  assert.equal(m.registration, 'NAVIO')
  assert.deepEqual(L.readSelection({ storage }), m)
  assert.equal(L.makeSelection({ id: 'O01', palette: 'key' }).palette, 'default')
  assert.equal(L.makeSelection({ id: 'O01', palette: 'colorful', colors: { primary: '#000000' } }).colors, undefined)
  assert.throws(() => L.makeSelection({ id: 'bad id!' }))
  assert.throws(() => L.makeSelection({ id: 'C01', type: 'rocket' }))
})

test('createLiveryMaterial works with a real THREE (vendored copy) and sets up wrap and the matrix', async () => {
  const THREE = await import('../demo/vendor/three.module.min.js')
  const mask = new THREE.DataTexture(new Uint8Array([255, 0, 0, 255]), 1, 1)
  const gore = C01.surfaces['balloon.gore']
  const material = L.createLiveryMaterial(THREE, { mask, colors: L.KEY_COLORS, surface: gore })
  assert.equal(material.map.wrapS, THREE.RepeatWrapping)
  assert.equal(material.map.colorSpace, THREE.NoColorSpace)
  const fin = L.createLiveryMaterial(THREE, { mask, colors: L.KEY_COLORS, surface: C01.surfaces['blimp.horizontalFin.left.top'] })
  assert.notEqual(fin.map, material.map, 'a second surface gets its own texture object')
  assert.equal(fin.map.wrapS, THREE.ClampToEdgeWrapping)
  assert.deepEqual([...fin.map.matrix.elements].map(n => Math.round(n * 1e6) / 1e6), (() => {
    const m = L.threeTextureMatrix(C01.surfaces['blimp.horizontalFin.left.top'])
    return [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]].map(n => Math.round(n * 1e6) / 1e6 + 0)
  })())
  L.setLiveryColors(material, { base: '#000000' })
  assert.equal(material.userData.liveryUniforms.liveryBase.value.getHex(), 0)
  // The shader patch replaces the map lookup with the three-paint mix.
  const shader = { uniforms: {}, fragmentShader: '#include <common>\n#include <map_fragment>' }
  material.onBeforeCompile(shader)
  assert.match(shader.fragmentShader, /liveryMask\.r \* liveryPrimary \+ liveryMask\.g \* liveryAccent \+ liveryMask\.b \* liveryBase/)
})
