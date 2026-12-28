// Turning SVGs into PNGs (Node only; used by the build, validate and import scripts).
//
// Rendering: sharp (libvips with librsvg, a mature SVG renderer) draws the SVG at 4x the final size, then every
// 4x4 block of pixels is averaged into one. That gives smooth, honest edges: a pixel half covered by red and half
// by white comes out half and half. For a mask this average IS the paint coverage, so R + G + B stays 255.
// This recipe was checked against the PNGs Lewis shipped (see docs/png-regeneration.md).
import sharp from 'sharp'

export const SUPERSAMPLE = 4
sharp.cache(false)

// Render an SVG string to width x height RGB bytes (3 bytes per pixel, no alpha; liveries are opaque).
export async function renderSvg (svgText, width, height, { supersample = SUPERSAMPLE } = {}) {
  const ss = supersample
  const sized = svgText.replace(/<svg\b([^>]*?)\swidth="[^"]*"\s+height="[^"]*"/, `<svg$1 width="${width * ss}" height="${height * ss}"`)
  const { data: src, info } = await sharp(Buffer.from(sized), { limitInputPixels: false })
    .flatten({ background: '#ffffff' }).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const big = width * ss
  if (info.width !== big || info.height !== height * ss || info.channels !== 3) {
    throw new Error(`Rendered ${info.width}x${info.height}x${info.channels}, expected ${big}x${height * ss}x3`)
  }
  const out = new Uint8Array(width * height * 3)
  const sums = new Uint32Array(width * 3)
  const area = ss * ss
  for (let y = 0; y < height; y++) {
    sums.fill(0)
    for (let j = 0; j < ss; j++) {
      let o = (y * ss + j) * big * 3
      for (let x = 0; x < width; x++) {
        const s = x * 3
        for (let i = 0; i < ss; i++, o += 3) { sums[s] += src[o]; sums[s + 1] += src[o + 1]; sums[s + 2] += src[o + 2] }
      }
    }
    const row = y * width * 3
    for (let k = 0; k < width * 3; k++) out[row + k] = Math.round(sums[k] / area)
  }
  return out
}

const raw = (rgb, width, height) => sharp(Buffer.from(rgb.buffer, rgb.byteOffset, rgb.byteLength), { raw: { width, height, channels: 3 } })

// RGB bytes -> PNG file bytes (8-bit RGB, best compression).
export function encodePng (rgb, width, height) {
  return raw(rgb, width, height).png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer()
}

// RGB bytes -> a small WebP thumbnail that fits inside size x size.
export function encodeThumbnail (rgb, width, height, size = 256) {
  return raw(rgb, width, height).resize({ width: size, height: size, fit: 'inside' }).webp({ quality: 80 }).toBuffer()
}

// Stack RGB pictures of the same width on top of each other (the paraglider's canopy strip).
export function stackRows (pictures, width) {
  const total = pictures.reduce((sum, p) => sum + p.length, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const p of pictures) { out.set(p, offset); offset += p.length }
  return { rgb: out, width, height: total / (width * 3) }
}

// PNG (or any image) file bytes -> { width, height, data } with RGBA bytes.
export async function decodePng (buffer) {
  const { data, info } = await sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  return { width: info.width, height: info.height, data }
}

// Compare two images (RGB or RGBA, given channel counts). Returns mean and max difference in 0..255 levels and the
// share of pixels that differ by more than 16 levels (those are visible; smaller ones are not).
export function compareImages (a, aChannels, b, bChannels, width, height) {
  let sum = 0
  let max = 0
  let visible = 0
  for (let i = 0, n = width * height; i < n; i++) {
    let worst = 0
    for (let c = 0; c < 3; c++) {
      const d = Math.abs(a[i * aChannels + c] - b[i * bChannels + c])
      sum += d
      if (d > worst) worst = d
    }
    if (worst > max) max = worst
    if (worst > 16) visible++
  }
  const n = width * height
  return { meanLevels: sum / n / 3, maxLevels: max, visiblePercent: (visible / n) * 100 }
}

// Run an async job over items, a few at a time.
export async function eachLimited (items, limit, job) {
  const results = new Array(items.length)
  let next = 0
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++
      results[i] = await job(items[i], i)
    }
  }))
  return results
}
