// Color helpers: hex <-> numbers, sRGB <-> linear light, the paint mix, contrast, and the "shuffle colors" picker.
//
// Why linear light? Screens store colors "gamma encoded" (sRGB): the number 128 is not half as bright as 255.
// Mixing colors by their sRGB numbers gives muddy edges, so the paint mix happens in linear light, where the numbers
// are proportional to the light. three.js does this for you when the mask is marked as non-color data.

export function hexToRgb (hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim())
  if (!m) throw new TypeError(`Not a #RRGGBB color: ${hex}`)
  const n = parseInt(m[1], 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

export function rgbToHex ([r, g, b]) {
  return '#' + [r, g, b].map(c => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, '0')).join('').toUpperCase()
}

// One sRGB channel (0..1) to linear light (0..1), and back.
export const srgbToLinear = c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
export const linearToSrgb = c => c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055

export function hexToLinear (hex) {
  return hexToRgb(hex).map(c => srgbToLinear(c / 255))
}

// The livery paint formula for one pixel: paint = r * primary + g * accent + b * base, in linear light.
// mask: [r, g, b] as 0..1 (a mask pixel divided by 255). colors: { primary, accent, base } as hex. Returns hex.
export function mixPaint (mask, colors) {
  const [p, a, b] = [colors.primary, colors.accent, colors.base].map(hexToLinear)
  const lin = [0, 1, 2].map(i => mask[0] * p[i] + mask[1] * a[i] + mask[2] * b[i])
  return rgbToHex(lin.map(c => linearToSrgb(Math.max(0, Math.min(1, c))) * 255))
}

// linear light (0..65535 steps) -> sRGB byte, shared by paintMaskPixels.
let toSrgbByte = null
const srgbTable = () => toSrgbByte ?? (toSrgbByte = Uint8ClampedArray.from({ length: 65536 }, (_, i) => Math.round(linearToSrgb(i / 65535) * 255)))

// The paint formula for a whole RGBA mask picture at once (an ImageData's data, or any RGBA bytes): every pixel
// becomes r * primary + g * accent + b * base in linear light. The weights are divided by their sum, so a mask that
// was shrunk with transparent edges (the gallery thumbnails) still paints full colors; alpha is copied, and a pixel
// with no weight at all stays transparent. Only the three chosen colors and their blends come out: a pure key color
// (#FF0000, #00FF00, #0000FF) cannot leak through an anti-aliased edge. Returns `out` (a new array by default).
export function paintMaskPixels (mask, colors, out = new Uint8ClampedArray(mask.length)) {
  const [p, a, b] = [colors.primary, colors.accent, colors.base].map(hexToLinear)
  const table = srgbTable()
  for (let i = 0; i < mask.length; i += 4) {
    const r = mask[i]
    const g = mask[i + 1]
    const bl = mask[i + 2]
    const sum = r + g + bl
    if (!sum || !mask[i + 3]) { out[i] = out[i + 1] = out[i + 2] = out[i + 3] = 0; continue }
    const k = 65535 / sum
    out[i] = table[Math.min(65535, Math.round((r * p[0] + g * a[0] + bl * b[0]) * k))]
    out[i + 1] = table[Math.min(65535, Math.round((r * p[1] + g * a[1] + bl * b[1]) * k))]
    out[i + 2] = table[Math.min(65535, Math.round((r * p[2] + g * a[2] + bl * b[2]) * k))]
    out[i + 3] = mask[i + 3]
  }
  return out
}

// WCAG relative luminance and contrast ratio (1 = same, 21 = black on white).
export function luminance (hex) {
  const [r, g, b] = hexToLinear(hex)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrastRatio (a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

// Black or white, whichever reads better on the given background.
export function readableOn (background) {
  return contrastRatio(background, '#000000') >= contrastRatio(background, '#FFFFFF') ? '#000000' : '#FFFFFF'
}

// The best of a few candidate colors for text on a background (used for the registration letters).
export function bestTextColor (background, candidates) {
  return [...candidates, '#000000', '#FFFFFF']
    .map(color => ({ color, ratio: contrastRatio(color, background) }))
    .sort((x, y) => y.ratio - x.ratio)[0].color
}

export function hslToHex (h, s, l) {
  h = ((h % 360) + 360) % 360
  const k = n => (n + h / 30) % 12
  const a = s * Math.min(l, 1 - l)
  const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))
  return rgbToHex([f(0) * 255, f(8) * 255, f(4) * 255])
}

// Base color moods for shuffling. Most are NOT white, on purpose: dark, colored and cream bases make the same
// design look new. weight = how often each mood comes up.
const BASE_MOODS = [
  { name: 'dark', weight: 3, h: [0, 360], s: [0.15, 0.6], l: [0.08, 0.2] },
  { name: 'deep color', weight: 3, h: [0, 360], s: [0.55, 0.9], l: [0.22, 0.38] },
  { name: 'bright color', weight: 2, h: [0, 360], s: [0.6, 0.95], l: [0.45, 0.6] },
  { name: 'pastel', weight: 2, h: [0, 360], s: [0.35, 0.8], l: [0.8, 0.9] },
  { name: 'cream or gray', weight: 1, h: [30, 60], s: [0, 0.35], l: [0.86, 0.95] },
  { name: 'white', weight: 1, h: [0, 0], s: [0, 0], l: [1, 1] }
]

const pickIn = (random, [lo, hi]) => lo + (hi - lo) * random()

function pickMood (random) {
  const total = BASE_MOODS.reduce((sum, mood) => sum + mood.weight, 0)
  let roll = random() * total
  return BASE_MOODS.find(mood => (roll -= mood.weight) < 0) ?? BASE_MOODS[0]
}

// A varied but readable { primary, accent, base }: both paints stand out from the base (contrast >= 3) and from
// each other (different hues, contrast >= 1.4). random: any function returning 0..1 (pass a seeded one in tests).
export function shuffleColors (random = Math.random) {
  for (let attempt = 0; attempt < 400; attempt++) {
    const mood = pickMood(random)
    const baseHue = pickIn(random, mood.h)
    const base = hslToHex(baseHue, pickIn(random, mood.s), pickIn(random, mood.l))
    const darkBase = luminance(base) < 0.18
    const primaryHue = baseHue + pickIn(random, [60, 300])
    const accentHue = primaryHue + pickIn(random, [90, 270])
    const paintL = () => darkBase ? pickIn(random, [0.55, 0.85]) : pickIn(random, [0.2, 0.5])
    const primary = hslToHex(primaryHue, pickIn(random, [0.65, 1]), paintL())
    const accent = hslToHex(accentHue, pickIn(random, [0.55, 1]), darkBase ? pickIn(random, [0.6, 0.92]) : pickIn(random, [0.15, 0.55]))
    if (contrastRatio(primary, base) >= 3 && contrastRatio(accent, base) >= 3 && contrastRatio(primary, accent) >= 1.4) {
      return { primary, accent, base }
    }
  }
  return { primary: '#F2B705', accent: '#E8EEF2', base: '#14213D' }
}

// A small seeded random number generator (mulberry32) so tests and demos can repeat a shuffle.
export function seededRandom (seed = 1) {
  let t = seed >>> 0
  return () => {
    t = (t + 0x6D2B79F5) >>> 0
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r)
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}
