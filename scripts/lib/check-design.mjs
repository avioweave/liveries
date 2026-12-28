// Full check of one design folder: the livery.json rules (src/validate.js) plus the checks that need files: SVG
// size and paint variables, odd extra files, masks rendered from the SVGs add up to 1 at every pixel, repeating
// pictures have matching first and last columns, and (when the folder came with PNGs) the shipped PNGs add up and
// match the SVGs.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { validateLivery, checkMaskSum, checkWrapColumns } from '../../src/validate.js'
import { maskSvg, recolorSvg, svgPaintReport } from '../../src/svg.js'
import { ASSETS, CANOPY_STRIP } from '../../src/types.js'
import { renderSvg, decodePng, compareImages, eachLimited } from './raster.mjs'

// Shipped PNG vs SVG render tolerance: average difference under 1 level (of 255) and under 1% of pixels visibly
// different (more than 16 levels). Anti-aliased edges differ a little between renderers; whole shapes must not.
export const MATCH_TOLERANCE = { meanLevels: 1, visiblePercent: 1 }
export const PARALLEL = Math.max(1, Math.min(3, Math.floor(os.cpus().length / 3)))

const assetsOf = record => Object.entries(record.assets ?? {}).filter(([name]) => ASSETS[name])

// Checks that need no rendering (fast).
export function checkDesignStructure (folder, record, { existingIds = new Set() } = {}) {
  const exists = name => fs.existsSync(path.join(folder, name))
  const { errors, warnings } = validateLivery(record, { existingIds, fileExists: exists })
  const notes = []
  const fail = (code, message) => errors.push({ code, message })
  const warn = (code, message) => warnings.push({ code, message })
  const known = new Set(['livery.json', 'body.clean-fix.svg', ...Object.values(CANOPY_STRIP.files)])
  const missingPngs = []
  for (const [name, asset] of assetsOf(record)) {
    const spec = ASSETS[name]
    for (const kind of ['vector', 'texture', 'colorful', 'mask']) if (asset[kind]) known.add(asset[kind])
    for (const kind of ['texture', 'colorful', 'mask']) if (asset[kind] && !exists(asset[kind])) missingPngs.push(asset[kind])
    if (!asset.vector || !exists(asset.vector)) continue
    const svg = fs.readFileSync(path.join(folder, asset.vector), 'utf8')
    const size = /<svg\b[^>]*?\swidth="(\d+)"\s+height="(\d+)"/.exec(svg)
    if (!size || +size[1] !== spec.width || +size[2] !== spec.height) {
      fail('E_SVG_SIZE', `${asset.vector}: the <svg> tag should say width="${spec.width}" height="${spec.height}"${size ? ` (it says ${size[1]} x ${size[2]})` : ''}`)
    }
    const paints = svgPaintReport(svg)
    if (paints.fixedColorTags.length) fail('E_SVG_FIXED_COLOR', `${asset.vector}: ${paints.fixedColorTags.length} shape(s) use a fixed color instead of var(--primary|--accent|--base), e.g. ${paints.fixedColorTags[0].slice(0, 120)}`)
    if (!paints.paints.includes('base')) warn('W_SVG_NO_BASE', `${asset.vector}: never uses --base (a full-size base rectangle first is the usual start)`)
    if (/<image\b/.test(svg)) fail('E_SVG_IMAGE', `${asset.vector}: contains an embedded <image>; draw with shapes only so the colors can change`)
    if (/<script\b|\son[a-z]+=/i.test(svg)) fail('E_SVG_SCRIPT', `${asset.vector}: contains a script or event handler; liveries are pictures only`)
  }
  for (const file of fs.existsSync(folder) ? fs.readdirSync(folder) : []) {
    if (!known.has(file)) warn('W_EXTRA_FILE', `${file} is not part of the design and is not imported`)
  }
  if (missingPngs.length) notes.push(`${missingPngs.length} PNG files not shipped (fine: npm run build makes them from the SVGs)`)
  return { errors, warnings, notes }
}

// Checks that render the masks. compareTextures also renders both palettes and compares them with shipped PNGs.
export async function checkDesignPixels (folder, record, { compareTextures = false } = {}) {
  const errors = []
  const warnings = []
  const stats = {}
  const read = async file => (file && fs.existsSync(path.join(folder, file))) ? decodePng(fs.readFileSync(path.join(folder, file))) : null
  for (const [name, asset] of assetsOf(record)) {
    const spec = ASSETS[name]
    const svgFile = asset.vector && path.join(folder, asset.vector)
    if (!svgFile || !fs.existsSync(svgFile)) continue
    const svg = fs.readFileSync(svgFile, 'utf8')
    if (!/<svg\b[^>]*?\swidth="\d+"\s+height="\d+"/.test(svg)) continue
    const { width, height } = spec
    let mask
    try { mask = await renderSvg(maskSvg(svg), width, height) } catch (error) {
      errors.push({ code: 'E_RENDER', message: `${asset.vector} could not be drawn: ${error.message}` })
      continue
    }
    const sum = checkMaskSum(mask, width, height, { channels: 3 })
    stats[name] = { maskSum: { ok: sum.ok, badPixels: sum.badPixels, worstDeviation: sum.worstDeviation } }
    if (!sum.ok) errors.push({ code: 'E_MASK_SUM', message: `${asset.vector}: ${sum.badPixels} mask pixels do not add up to 1 (first at ${sum.firstBad.x},${sum.firstBad.y} = rgb(${sum.firstBad.rgb})); something is transparent or uses a fourth color` })
    if (spec.wrapU === 'repeat') {
      const wrap = checkWrapColumns(mask, width, height, { channels: 3, tolerance: 8 })
      stats[name].wrap = wrap
      if (!wrap.ok) warnings.push({ code: 'W_WRAP_SEAM', message: `${asset.vector} repeats in U, but its first and last columns differ by up to ${wrap.worstDeviation} levels; a seam will show` })
    }
    const jobs = [['mask', asset.mask, async () => mask]]
    if (compareTextures) {
      const palettes = record.aircraftPalettes?.[asset.paletteSource] ?? {}
      if (palettes.default) jobs.push(['default', asset.texture, () => renderSvg(recolorSvg(svg, palettes.default), width, height)])
      if (palettes.colorful) jobs.push(['colorful', asset.colorful, () => renderSvg(recolorSvg(svg, palettes.colorful), width, height)])
    }
    for (const [kind, file, render] of jobs) {
      const shipped = await read(file)
      if (!shipped) continue
      if (shipped.width !== width || shipped.height !== height) {
        errors.push({ code: 'E_PNG_SIZE', message: `${file} is ${shipped.width}x${shipped.height}, expected ${width}x${height}` })
        continue
      }
      if (kind === 'mask') {
        const shippedSum = checkMaskSum(shipped.data, width, height, { channels: 4 })
        if (!shippedSum.ok) errors.push({ code: 'E_MASK_SUM', message: `${file}: ${shippedSum.badPixels} pixels do not add up to 1 (first at ${shippedSum.firstBad.x},${shippedSum.firstBad.y})` })
      }
      const diff = compareImages(await render(), 3, shipped.data, 4, width, height)
      stats[name][kind] = diff
      if (diff.meanLevels > MATCH_TOLERANCE.meanLevels || diff.visiblePercent > MATCH_TOLERANCE.visiblePercent) {
        warnings.push({ code: 'W_PNG_DIFFERS', message: `${file} does not match its SVG (mean ${diff.meanLevels.toFixed(2)} levels, ${diff.visiblePercent.toFixed(2)}% of pixels visibly different); the SVG wins` })
      }
    }
  }
  // The combined paraglider strip, when shipped: canopy on top, underside below, as stored.
  for (const kind of ['texture', 'colorful', 'mask']) {
    const strip = await read(CANOPY_STRIP.files[kind])
    const top = await read(record.assets?.canopy?.[kind])
    const bottom = await read(record.assets?.underside?.[kind])
    if (!strip || !top || !bottom) continue
    const half = top.width * top.height * 4
    let worst = 0
    for (let i = 0; i < half; i++) {
      if ((i & 3) === 3) continue
      worst = Math.max(worst, Math.abs(strip.data[i] - top.data[i]), Math.abs(strip.data[half + i] - bottom.data[i]))
    }
    stats.canopyStrip = { ...(stats.canopyStrip ?? {}), [kind]: worst }
    if (worst > 2) warnings.push({ code: 'W_STRIP_MISMATCH', message: `${CANOPY_STRIP.files[kind]} is not canopy over underside (differs by up to ${worst} levels); the build remakes it from the parts` })
  }
  return { errors, warnings, stats }
}

// Pixel checks for many designs, a few at a time. list: [{ folder, record }]. Results come back in the same order.
export async function checkPixelsInChildren (list, { compareTextures = false, onProgress = () => {} } = {}) {
  let done = 0
  return eachLimited(list, PARALLEL, async ({ folder, record }) => {
    const result = await checkDesignPixels(folder, record, { compareTextures })
    onProgress(++done, list.length)
    return result
  })
}
