// Clean body pictures: the same design with the plain registration area painted over by the pattern again.
//
// Every first-batch body.svg leaves the registration area plain with ONE base-colored "overlay" shape drawn on top
// of the pattern (a rounded or angled panel bigger than the registration box). The clean version simply omits that
// shape, so whatever the pattern drew underneath shows through. The original SVG is never changed.
//
//   findOverlay(svg, box)          which element is the overlay (by rendering each candidate's removal)
//   cleanSvg(svg, overlay)          the SVG without it
//   footprintSvg(svg, overlay)      a picture where only the overlay is painted (primary) - its footprint
//   regionFromFootprint(rgb, w, h)  the pixels the overlay touches (any coverage, grown by 1 pixel)
//   composite(orig, clean, region)  clean pixels inside the region, original bytes everywhere else
//   scoreFill(mask, region, w, h)   how naturally the pattern continues across the region's border
//
// The region is the overlay's footprint, not just the bodyID box: the overlay is larger than the box, and keeping
// its margins plain would leave a white halo around the box. Outside the footprint every byte stays the same.
import sharp from 'sharp'
import { maskSvg } from '../../src/svg.js'

// Base-painted shapes, in document order. The first one is the full-size background.
export function baseElements (svg) {
  return [...svg.matchAll(/<(path|rect|circle|ellipse|polygon)\b[^>]*var\(--base[^>]*\/>/g)].map(m => ({ text: m[0], index: m.index }))
}

const without = (svg, el) => svg.slice(0, el.index) + svg.slice(el.index + el.text.length)

async function quickMask (svg, w, h) {
  const sized = maskSvg(svg).replace(/(<svg\b[^>]*?)\swidth="[\d.]+"\s+height="[\d.]+"/, `$1 width="${w}" height="${h}"`)
  return sharp(Buffer.from(sized)).removeAlpha().raw().toBuffer()
}

// The overlay: the base shape whose removal uncovers the most paint inside the box [minU, minV, maxU, maxV]
// (source UV). Returns null when no shape uncovers at least minShare of the box.
export async function findOverlay (svg, box, { w = 512, h = 128, minShare = 0.05 } = {}) {
  const inBox = (x, y) => x >= box[0] * w && x < box[2] * w && y >= box[1] * h && y < box[3] * h
  const base = await quickMask(svg, w, h)
  let best = null
  for (const el of baseElements(svg).slice(1)) {
    const r = await quickMask(without(svg, el), w, h)
    let changed = 0
    let total = 0
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (!inBox(x, y)) continue
        total++
        const i = (y * w + x) * 3 + 2
        if (Math.abs(r[i] - base[i]) > 64) changed++
      }
    }
    const share = changed / total
    if (share >= minShare && (!best || share > best.share)) best = { element: el.text, share }
  }
  return best
}

function locate (svg, element) {
  const index = svg.indexOf(element)
  if (index < 0) throw new Error('the recorded overlay element is not in body.svg any more')
  if (svg.indexOf(element, index + 1) >= 0) throw new Error('the recorded overlay element appears twice in body.svg')
  return { text: element, index }
}

export const cleanSvg = (svg, element) => without(svg, locate(svg, element))

// Clean-body fixes: liveries/<folder>/body.clean-fix.svg, a small standalone SVG in body.svg's own coordinates
// (viewBox 0 0 100 40) with the shapes that tidy the art the overlay used to hide. Its shapes are drawn exactly where
// the overlay was (same coordinates and stacking) and clipped to the overlay's shape, so a fix can never reach
// outside the old plain area. Paint only with the three CSS variables, like every picture.
export const CLEAN_FIX_FILE = 'body.clean-fix.svg'
export function cleanFixShapes (fixText) {
  const inner = fixText.replace(/^[\s\S]*?<svg\b[^>]*>/, '').replace(/<\/svg>\s*$/, '')
  if (/<(script|image|foreignObject)\b|\son\w+=/i.test(inner)) throw new Error('a clean fix may only hold plain shapes')
  return inner.replace(/<!--[\s\S]*?-->/g, '').trim()
}
export function applyCleanFix (svg, element, fixText) {
  const el = locate(svg, element)
  const clip = element.replace(/\s(fill|style)="[^"]*"/g, '')
  const fix = `<clipPath id="clean-fix-clip">${clip}</clipPath><g clip-path="url(#clean-fix-clip)">${cleanFixShapes(fixText)}</g>`
  return svg.slice(0, el.index) + fix + svg.slice(el.index + el.text.length)
}

// Only the overlay is painted primary; every other shape is base. Rendered as a mask, red = the overlay's coverage.
export function footprintSvg (svg, element) {
  const el = locate(svg, element)
  const flat = s => s.replace(/var\(--(primary|accent),/g, 'var(--base,')
  return flat(svg.slice(0, el.index)) + el.text.replace('var(--base,', 'var(--primary,') + flat(svg.slice(el.index + el.text.length))
}

// 1 where the overlay has any coverage (red > 0), grown by one pixel so anti-aliased edges are included.
export function regionFromFootprint (rgb, w, h) {
  const covered = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) covered[i] = rgb[i * 3] > 0 ? 1 : 0
  const region = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let hit = 0
      for (let dy = -1; dy <= 1 && !hit; dy++) for (let dx = -1; dx <= 1 && !hit; dx++) {
        const xx = x + dx
        const yy = y + dy
        if (xx >= 0 && yy >= 0 && xx < w && yy < h && covered[yy * w + xx]) hit = 1
      }
      region[y * w + x] = hit
    }
  }
  return region
}

export function composite (original, clean, region, channels = 3) {
  const out = Buffer.from(original)
  for (let i = 0; i < region.length; i++) {
    if (region[i]) for (let c = 0; c < channels; c++) out[i * channels + c] = clean[i * channels + c]
  }
  return out
}

export function regionBounds (region, w, h) {
  let [x0, y0, x1, y1] = [w, h, -1, -1]
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (region[y * w + x]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
  return { x0, y0, x1, y1 }
}

// Grow a region by r pixels (square neighborhood), in two separable passes.
export function dilate (region, w, h, r) {
  const row = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    let last = -1e9
    for (let x = 0; x < w; x++) { if (region[y * w + x]) last = x; row[y * w + x] = x - last <= r ? 1 : 0 }
    last = 1e9
    for (let x = w - 1; x >= 0; x--) { if (region[y * w + x]) last = x; if (last - x <= r) row[y * w + x] = 1 }
  }
  const out = new Uint8Array(w * h)
  for (let x = 0; x < w; x++) {
    let last = -1e9
    for (let y = 0; y < h; y++) { if (row[y * w + x]) last = y; out[y * w + x] = y - last <= r ? 1 : 0 }
    last = 1e9
    for (let y = h - 1; y >= 0; y--) { if (row[y * w + x]) last = y; if (last - y <= r) out[y * w + x] = 1 }
  }
  return out
}

// Share of border crossings of `region` where the paint `step` px outside matches the paint `step` px inside.
function crossingAgreement (mask, region, w, h, step = 4) {
  const paint = (x, y) => { const i = (y * w + x) * 3; return mask[i] >= mask[i + 1] && mask[i] >= mask[i + 2] ? 0 : mask[i + 1] >= mask[i + 2] ? 1 : 2 }
  let crossings = 0
  let agree = 0
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!region[y * w + x]) continue
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx
        const ny = y + dy
        if (nx < 0 || ny < 0 || nx >= w || ny >= h || region[ny * w + nx]) continue
        const ox = x + dx * step
        const oy = y + dy * step
        const ix = x - dx * step
        const iy = y - dy * step
        if (ox < 0 || oy < 0 || ox >= w || oy >= h || ix < 0 || iy < 0 || ix >= w || iy >= h || !region[iy * w + ix]) continue
        crossings++
        if (paint(ox, oy) === paint(ix, iy)) agree++
      }
    }
  }
  return crossings ? agree / crossings : 1
}

// Fill quality of a clean mask:
//   continuity  border crossings where the paint 4 px outside the footprint matches the paint 4 px inside, divided
//               by the same measure on a border 12 px further out (all original pattern). About 1 when stripes and
//               bands carry on across the border as naturally as they do elsewhere; lower when they break there.
//   blank       how much plainer the inside is than a 24 px ring around it (base share inside minus outside);
//               high when the area is still mostly an empty patch
//   score       continuity minus any blank excess over 0.2; flagged when continuity < 0.9 or blank > 0.35
export function scoreFill (mask, region, w, h) {
  const at = (x, y) => (y * w + x) * 3
  const raw = crossingAgreement(mask, region, w, h)
  const baseline = crossingAgreement(mask, dilate(region, w, h, 12), w, h)
  const ring = dilate(region, w, h, 24)
  let inBase = 0
  let inCount = 0
  let ringBase = 0
  let ringCount = 0
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      if (!ring[i]) continue
      const b = mask[at(x, y) + 2] / 255
      if (region[i]) { inBase += b; inCount++ } else { ringBase += b; ringCount++ }
    }
  }
  const continuity = Math.min(1, raw / Math.max(baseline, 1e-6))
  const blank = (inCount ? inBase / inCount : 0) - (ringCount ? ringBase / ringCount : 0)
  const score = continuity - Math.max(0, blank - 0.2)
  return {
    continuity: +continuity.toFixed(3),
    rawContinuity: +raw.toFixed(3),
    baseline: +baseline.toFixed(3),
    blank: +blank.toFixed(3),
    insideBase: +(inCount ? inBase / inCount : 0).toFixed(3),
    score: +score.toFixed(3),
    flagged: continuity < 0.9 || blank > 0.35
  }
}
