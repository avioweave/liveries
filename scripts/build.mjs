#!/usr/bin/env node
// npm run build: make the publishable site in dist/ (git-ignored). This is what GitHub Pages and the demo serve.
//
//   dist/index.html, dist/demo/, dist/src/        the paint factory gallery and the library modules
//   dist/catalog.json                             every design; file paths are relative to this file
//   dist/liveries/<folder>/livery.json, *.svg     copied from liveries/
//   dist/liveries/<folder>/<asset>.png            default palette (the key colors), sRGB
//   dist/liveries/<folder>/<asset>-colorful.png   the colorful palette, sRGB (only with --colorful, see below)
//   dist/liveries/<folder>/<asset>-mask.png       the mask (R = primary, G = accent, B = base), linear data
//   dist/liveries/<folder>/canopy-strip*.png      paraglider canopy over underside, 2048 x 1280
//   dist/liveries/<folder>/thumbs/<type>.webp     a small picture per aircraft type for pickers (256 px, key colors)
//   dist/liveries/<folder>/thumbs/<type>-mask.webp the same as a lossless mask (transparent outside the pictures),
//                                                 painted in the chosen colors by the gallery; both use the clean body
//   dist/liveries/<folder>/body-clean.svg, body-clean-mask.png, body-clean.png
//                                                 the body without its plain registration area (see
//                                                 scripts/lib/clean-body.mjs); outside the overlay's footprint
//                                                 the bytes equal body-mask.png / body.png exactly
//   dist/liveries/<folder>/body-clean.json        the footprint's bounds and the fill score
//   dist/review/registration.html                 before/after crops of every clean body, flagged ones first
//   dist/templates/                               blank drawing templates
//
//   npm run build                  everything (PNGs that are already up to date are kept)
//   npm run build -- C01 O37       only these designs (the catalog still lists all)
//   npm run build -- --force       redraw every PNG
//   npm run build -- --colorful    also draw the colorful-palette PNGs. Off by default: they would add about a third
//                                  to the site, and the mask plus the palette's three colors already make them, so
//                                  the published catalog leaves the `colorful` file names out.
import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import sharp from 'sharp'
import { LIVERIES, REPO, designFolders, readJson, writeCatalog, catalogText } from './lib/catalog-file.mjs'
import { renderSvg, encodePng, stackRows, eachLimited } from './lib/raster.mjs'
import { maskSvg, recolorSvg } from '../src/svg.js'
import { ASSETS, AIRCRAFT_TYPES, CANOPY_STRIP } from '../src/types.js'
import { THUMBNAILS, THUMB_SIZE, thumbnailParts, thumbnailFile, thumbnailMaskFile } from './lib/thumbnails.mjs'
import { cleanSvg, applyCleanFix, CLEAN_FIX_FILE, footprintSvg, regionFromFootprint, composite, regionBounds, scoreFill } from './lib/clean-body.mjs'
import { OVERLAYS_FILE, readOverlays } from './derive-clean-bodies.mjs'
import { writeReviewPage } from './lib/review-page.mjs'

const { values, positionals } = parseArgs({ allowPositionals: true, options: { force: { type: 'boolean' }, out: { type: 'string' }, colorful: { type: 'boolean' } } })
const OUT = path.resolve(values.out ?? path.join(REPO, 'dist'))
const wanted = new Set(positionals.map(id => id.toUpperCase()))
const started = Date.now()
const COLORFUL = Boolean(values.colorful)
const OVERLAYS = readOverlays()
const REVIEW_FILE = path.join(LIVERIES, 'clean-body-review.json')
const REVIEW = fs.existsSync(REVIEW_FILE) ? readJson(REVIEW_FILE).designs : {}
const THUMB_LAYOUT_FILE = path.join(REPO, 'scripts', 'lib', 'thumbnails.mjs')   // a layout change redraws every thumbnail
const stats = { pngs: 0, pngBytes: 0, thumbs: 0, thumbBytes: 0, skipped: 0 }

function copyTree (from, to, filter = () => true) {
  fs.mkdirSync(to, { recursive: true })
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const a = path.join(from, entry.name)
    const b = path.join(to, entry.name)
    if (!filter(entry.name)) continue
    if (entry.isDirectory()) copyTree(a, b, filter)
    else fs.copyFileSync(a, b)
  }
}

const isFresh = (target, sources) => !values.force && fs.existsSync(target) &&
  sources.every(source => fs.statSync(source).mtimeMs <= fs.statSync(target).mtimeMs)

async function buildDesign (folder) {
  const src = path.join(LIVERIES, folder)
  const dest = path.join(OUT, 'liveries', folder)
  fs.mkdirSync(path.join(dest, 'thumbs'), { recursive: true })
  const record = readJson(path.join(src, 'livery.json'))
  fs.copyFileSync(path.join(src, 'livery.json'), path.join(dest, 'livery.json'))
  const defaults = {}
  const sourcesOf = asset => [path.join(src, asset.vector), path.join(src, 'livery.json')]
  for (const [name, asset] of Object.entries(record.assets)) {
    if (!ASSETS[name]) continue
    fs.copyFileSync(path.join(src, asset.vector), path.join(dest, asset.vector))
    const svg = fs.readFileSync(path.join(src, asset.vector), 'utf8')
    const palettes = record.aircraftPalettes[asset.paletteSource]
    const { width, height } = ASSETS[name]
    const jobs = [[asset.mask, maskSvg(svg)], [asset.texture, recolorSvg(svg, palettes.default)]]
    if (COLORFUL) jobs.push([asset.colorful, recolorSvg(svg, palettes.colorful)])
    else fs.rmSync(path.join(dest, asset.colorful), { force: true })
    for (const [file, text] of jobs) {
      const target = path.join(dest, file)
      if (isFresh(target, sourcesOf(asset))) { stats.skipped++; continue }
      const rgb = await renderSvg(text, width, height)
      if (file === asset.texture) defaults[name] = rgb // reused by the canopy strip and the thumbnails
      const png = await encodePng(rgb, width, height)
      fs.writeFileSync(target, png)
      stats.pngs++
      stats.pngBytes += png.length
    }
  }
  // Paraglider canopy strip: canopy over underside, as stored (default, colorful, mask).
  if (record.assets.canopy && record.assets.underside) {
    const svgs = ['canopy', 'underside'].map(n => fs.readFileSync(path.join(src, record.assets[n].vector), 'utf8'))
    const pal = record.aircraftPalettes.paraglider
    if (!COLORFUL) fs.rmSync(path.join(dest, CANOPY_STRIP.files.colorful), { force: true })
    for (const [kind, recolor] of [['texture', s => recolorSvg(s, pal.default)], ['colorful', s => recolorSvg(s, pal.colorful)], ['mask', maskSvg]]) {
      if (kind === 'colorful' && !COLORFUL) continue
      const target = path.join(dest, CANOPY_STRIP.files[kind])
      if (isFresh(target, [...['canopy', 'underside'].flatMap(n => sourcesOf(record.assets[n]))])) { stats.skipped++; continue }
      const parts = kind === 'texture' && defaults.canopy && defaults.underside
        ? [defaults.canopy, defaults.underside]
        : await Promise.all(svgs.map(s => renderSvg(recolor(s), 2048, 640)))
      const { rgb, width, height } = stackRows(parts, 2048)
      const png = await encodePng(rgb, width, height)
      fs.writeFileSync(target, png)
      stats.pngs++
      stats.pngBytes += png.length
    }
  }
  // The clean body first: the thumbnails use it, as the 3D preview does (no plain registration area).
  const clean = await buildCleanBody(record, src, dest)
  // Thumbnails: one per aircraft type, a key-color picture and a lossless mask the gallery paints in any colors.
  const thumbs = {}
  const thumbMasks = {}
  for (const [type, layout] of Object.entries(THUMBNAILS)) {
    if (!record.types?.[type]) continue
    thumbs[type] = thumbnailFile(type)
    thumbMasks[type] = thumbnailMaskFile(type)
    const parts = thumbnailParts(record, type, { clean: Boolean(clean) })
    const targets = [path.join(dest, thumbs[type]), path.join(dest, thumbMasks[type])]
    const sources = [THUMB_LAYOUT_FILE, ...parts.flatMap(p => [...sourcesOf(record.assets[p.asset]), path.join(dest, p.texture), path.join(dest, p.mask)])]
    if (targets.every(t => isFresh(t, sources))) { stats.skipped++; continue }
    const color = []
    const mask = []
    for (const part of parts) {
      const { width, height } = ASSETS[part.asset]
      const png = async file => sharp(Buffer.from(await readRaw(path.join(dest, file))), { raw: { width, height, channels: 3 } }).png({ compressionLevel: 1 }).toBuffer()
      const [c, m] = [await png(part.texture), await png(part.mask)]
      for (const left of part.lefts) { color.push({ input: c, left, top: part.top }); mask.push({ input: m, left, top: part.top }) }
    }
    const shrink = png => sharp(png).resize({ width: THUMB_SIZE, height: THUMB_SIZE, fit: 'inside' })
    const webp = await sharp({ create: { width: layout.width, height: layout.height, channels: 3, background: layout.background } })
      .composite(color).png().toBuffer().then(png => shrink(png).webp({ quality: 82 }).toBuffer())
    // The mask: transparent around the pictures, lossless so the channel weights survive (linear data, no ICC).
    const maskWebp = await sharp({ create: { width: layout.width, height: layout.height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite(mask).png().toBuffer().then(png => shrink(png).webp({ lossless: true, effort: 4 }).toBuffer())
    fs.writeFileSync(targets[0], webp)
    fs.writeFileSync(targets[1], maskWebp)
    stats.thumbs += 2
    stats.thumbBytes += webp.length + maskWebp.length
  }
  return { id: record.id, folder, thumbs, thumbMasks, clean }
}

const readRaw = async file => new Uint8Array(await sharp(file).removeAlpha().raw().toBuffer())

// The clean body: body.svg without its registration overlay. Inside the overlay's footprint the pixels come from
// the clean render; everywhere else they are the original PNG's bytes. Also a before/after crop for the review page.
async function buildCleanBody (record, src, dest) {
  const overlay = OVERLAYS[record.id]
  const asset = record.assets.body
  if (!overlay || !asset) return null
  const { width: w, height: h } = ASSETS.body
  const svg = fs.readFileSync(path.join(src, asset.vector), 'utf8')
  const fixFile = path.join(src, CLEAN_FIX_FILE)
  const unfixed = cleanSvg(svg, overlay.element)
  const fixed = fs.existsSync(fixFile) ? applyCleanFix(svg, overlay.element, fs.readFileSync(fixFile, 'utf8')) : null
  const clean = fixed ?? unfixed
  fs.writeFileSync(path.join(dest, 'body-clean.svg'), clean)
  const info = path.join(dest, 'body-clean.json')
  const crop = path.join(OUT, 'review', 'registration', `${record.id}.webp`)
  const outputs = [path.join(dest, 'body-clean-mask.png'), path.join(dest, 'body-clean.png'), info, crop]
  const sources = [path.join(src, asset.vector), path.join(src, 'livery.json'), OVERLAYS_FILE, REVIEW_FILE, ...(fixed ? [fixFile] : [])]
  if (outputs.every(file => isFresh(file, sources))) { stats.skipped++; return readJson(info) }
  const region = regionFromFootprint(await renderSvg(maskSvg(footprintSvg(svg, overlay.element)), w, h), w, h)
  const palette = record.aircraftPalettes[asset.paletteSource].default
  const originalMask = await readRaw(path.join(dest, asset.mask))
  const originalColor = await readRaw(path.join(dest, asset.texture))
  const cleanMask = composite(originalMask, await renderSvg(maskSvg(clean), w, h), region)
  const cleanColor = composite(originalColor, await renderSvg(recolorSvg(clean, palette), w, h), region)
  const unfixedColor = fixed ? composite(originalColor, await renderSvg(recolorSvg(unfixed, palette), w, h), region) : null
  fs.writeFileSync(outputs[0], await encodePng(cleanMask, w, h))
  fs.writeFileSync(outputs[1], await encodePng(cleanColor, w, h))
  stats.pngs += 2
  const bounds = regionBounds(region, w, h)
  const review = REVIEW[record.id] ?? null
  const result = { id: record.id, name: record.name, folder: path.basename(dest), overlayUncovers: overlay.uncovers, region: { ...bounds, pixels: region.reduce((a, b) => a + b, 0) }, ...scoreFill(cleanMask, region, w, h), fixed: Boolean(fixed), review }
  fs.writeFileSync(info, JSON.stringify(result, null, 1) + '\n')
  // Review crop: the footprint plus a margin, side by side in the key colors: original | clean (| fixed).
  const m = 40
  const box = { left: Math.max(0, bounds.x0 - m), top: Math.max(0, bounds.y0 - m) }
  box.width = Math.min(w, bounds.x1 + m + 1) - box.left
  box.height = Math.min(h, bounds.y1 + m + 1) - box.top
  const part = async rgb => sharp(Buffer.from(rgb.buffer, rgb.byteOffset, rgb.byteLength), { raw: { width: w, height: h, channels: 3 } }).extract(box).png().toBuffer()
  const panels = [originalColor, ...(fixed ? [unfixedColor] : []), cleanColor]
  fs.mkdirSync(path.dirname(crop), { recursive: true })
  const sideBySide = await sharp({ create: { width: box.width * panels.length + 16 * (panels.length - 1), height: box.height, channels: 3, background: '#1b2330' } })
    .composite(await Promise.all(panels.map(async (rgb, i) => ({ input: await part(rgb), left: i * (box.width + 16), top: 0 }))))
    .png().toBuffer()
  await sharp(sideBySide).resize({ width: 450 * panels.length }).webp({ quality: 80 }).toFile(crop)   // sharp resizes before compositing, so two steps
  return result
}

// 1. The catalog in the repository (folder paths relative to liveries/catalog.json).
writeCatalog()
// 2. The site files.
fs.mkdirSync(OUT, { recursive: true })
fs.copyFileSync(path.join(REPO, 'index.html'), path.join(OUT, 'index.html'))
for (const dir of ['demo', 'src', 'templates', 'brand']) copyTree(path.join(REPO, dir), path.join(OUT, dir))
copyTree(path.join(REPO, 'docs'), path.join(OUT, 'docs'))
for (const file of ['LICENSE', 'README.md']) fs.copyFileSync(path.join(REPO, file), path.join(OUT, file))
fs.writeFileSync(path.join(OUT, '.nojekyll'), '')
// 3. Designs: PNGs, strips and thumbnails, a few designs at a time.
const folders = designFolders()
const keep = new Set(folders)
for (const old of fs.existsSync(path.join(OUT, 'liveries')) ? fs.readdirSync(path.join(OUT, 'liveries')) : []) {
  if (!keep.has(old)) fs.rmSync(path.join(OUT, 'liveries', old), { recursive: true, force: true })
}
const todo = folders.filter(folder => !wanted.size || wanted.has(folder.split('-')[0]))
let done = 0
const built = await eachLimited(todo, 3, async folder => {
  const result = await buildDesign(folder)
  process.stdout.write(`\r${++done}/${todo.length} designs`)
  return result
})
// 4. The public catalog at the site root: folder paths gain "liveries/", and each design lists its thumbnails.
const catalog = JSON.parse(catalogText())
const thumbsById = Object.fromEntries(built.map(b => [b.id, b.thumbs]))
const thumbMasksById = Object.fromEntries(built.map(b => [b.id, b.thumbMasks]))
for (const entry of catalog.liveries) {
  entry.folder = `liveries/${entry.folder}`
  if (!COLORFUL) for (const asset of Object.values(entry.assets)) delete asset.colorful
  const types = Object.keys(THUMBNAILS).filter(t => entry.types?.[t])
  entry.thumbnails = thumbsById[entry.id] ?? Object.fromEntries(types.map(t => [t, thumbnailFile(t)]))
  entry.thumbnailMasks = thumbMasksById[entry.id] ?? Object.fromEntries(types.map(t => [t, thumbnailMaskFile(t)]))
}
catalog.thumbnailSize = THUMB_SIZE
catalog.colorfulPNGs = COLORFUL   // false: recolor the mask with aircraftPalettes.<type>.colorful instead
const { liveries, ...head } = catalog
fs.writeFileSync(path.join(OUT, 'catalog.json'), `${JSON.stringify(head, null, 1).replace(/\n}$/, '')},\n "liveries": [\n${liveries.map(e => '  ' + JSON.stringify(e)).join(',\n')}\n ]\n}\n`)
// The review page for the clean bodies.
const reviewed = built.map(b => b.clean).filter(Boolean)
if (reviewed.length) writeReviewPage(path.join(OUT, 'review', 'registration.html'), reviewed)
// 5. Sizes.
const sizeOf = (dir, test) => fs.readdirSync(dir, { withFileTypes: true, recursive: true })
  .filter(e => e.isFile() && test(e.name)).reduce((sum, e) => sum + fs.statSync(path.join(e.parentPath ?? e.path, e.name)).size, 0)
const total = { all: sizeOf(OUT, () => true), png: sizeOf(OUT, n => n.endsWith('.png')), webp: sizeOf(OUT, n => n.endsWith('.webp')) }
const info = { version: JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'))).version, schemaVersion: catalog.schemaVersion, designs: liveries.length, types: Object.keys(AIRCRAFT_TYPES), bytes: total }
fs.writeFileSync(path.join(OUT, 'build-info.json'), JSON.stringify(info, null, 1) + '\n')
console.log(`\nDrew ${stats.pngs} PNGs (${(stats.pngBytes / 1e6).toFixed(1)} MB) and ${stats.thumbs} thumbnails (${(stats.thumbBytes / 1e3).toFixed(0)} kB); kept ${stats.skipped} up-to-date files.`)
if (reviewed.length) console.log(`Clean bodies: ${reviewed.length}; flagged for review: ${reviewed.filter(r => r.flagged).map(r => r.id).join(', ') || 'none'} (review/registration.html).`)
console.log(`dist/: ${(total.all / 1e6).toFixed(1)} MB in total; PNGs ${(total.png / 1e6).toFixed(1)} MB; thumbnails ${(total.webp / 1e6).toFixed(2)} MB. Took ${((Date.now() - started) / 1000).toFixed(0)} s.`)
