// Registration (the aircraft's identity, like N123AW): WHERE it goes is design data, HOW it looks is drawn on top.
//
// Format: "registration slot" version 1 (docs/FORMAT.md, "Registration slots"). Each catalog record has
//
//   "registration": {
//     "version": 1,
//     "backing": "auto",          // default backing: "none" | "auto" | "panel"
//     "textColor": "auto",        // or a fixed "#RRGGBB"
//     "minContrast": 4.5,         // WCAG contrast ratio the text aims for
//     "padding": 0.15,            // panel padding around the text, as a share of the letter height
//     "textHeight": 0.5,          // letter height as a share of the slot height
//     "slots": { "body.left": { "rect": [minU, minV, maxU, maxV] }, "body.right": { ... } }
//   }
//
// rect is in the surface's DISPLAY UV (seen from outside, u to the right, v down, 0..1), the same space as the old
// bodyID box. Text always reads along +u with its top toward -v, so it reads left to right on BOTH sides even
// though the paint itself is mirrored. Older records with only bodyID still work: registrationSlots() reads both.
//
// Drawing (what models do):
//   1. Measure the text at a letter height of textHeight x slot height (shrink it to fit the slot width).
//   2. Look at the paint under the text box (paintShares from the mask).
//   3. chooseRegistrationStyle() picks the text color (best contrast, >= minContrast when possible) and whether to
//      draw a panel: "none" never, "panel" always, "auto" only when the text cannot reach minContrast on the paint.
//   4. A panel is a rounded rectangle in the base color: the text box plus padding on every side.
import { contrastRatio } from './colors.js'

export const REGISTRATION_VERSION = 1
export const BACKINGS = Object.freeze(['none', 'auto', 'panel'])
export const REGISTRATION_DEFAULTS = Object.freeze({ backing: 'auto', textColor: 'auto', minContrast: 4.5, padding: 0.15, textHeight: 0.5 })

// The slots of a record: { 'body.left': { surface, side, rect, ... }, ... } plus the record's settings.
export function registrationSlots (entry) {
  const reg = entry?.registration
  const { slots: given, ...rest } = reg ?? {}
  const slots = {}
  if (given) {
    for (const [surface, slot] of Object.entries(given)) slots[surface] = { surface, side: surface.split('.').pop(), ...slot }
  } else if (entry?.bodyID) {
    for (const side of ['left', 'right']) if (entry.bodyID[side]) slots[`body.${side}`] = { surface: `body.${side}`, side, rect: [...entry.bodyID[side]] }
  }
  return { ...REGISTRATION_DEFAULTS, ...rest, version: reg?.version ?? REGISTRATION_VERSION, slots }
}

// The registration block a catalog record carries, made from its bodyID box.
export function registrationFromBodyID (bodyID, overrides = {}) {
  const slots = {}
  for (const side of ['left', 'right']) if (bodyID?.[side]) slots[`body.${side}`] = { rect: [...bodyID[side]] }
  return { version: REGISTRATION_VERSION, ...REGISTRATION_DEFAULTS, ...overrides, slots }
}

// The slot on one side ('left' or 'right') in display UV of the body surface (seen from outside, origin top left),
// plus the same box in source-picture UV (flips applied), handy for drawing into the texture itself.
export function bodyIDRect (entry, side) {
  const slot = registrationSlots(entry).slots[`body.${side}`]
  if (!slot) throw new RangeError(`Design ${entry.id} has no registration slot for side "${side}"`)
  const [minU, minV, maxU, maxV] = slot.rect
  const surface = entry.surfaces?.[`body.${side}`]
  const fu = u => surface?.flipU ? 1 - u : u
  const fv = v => surface?.flipV ? 1 - v : v
  return {
    side,
    minU, minV, maxU, maxV,
    width: maxU - minU,
    height: maxV - minV,
    centerU: (minU + maxU) / 2,
    centerV: (minV + maxV) / 2,
    source: {
      minU: Math.min(fu(minU), fu(maxU)), maxU: Math.max(fu(minU), fu(maxU)),
      minV: Math.min(fv(minV), fv(maxV)), maxV: Math.max(fv(minV), fv(maxV))
    }
  }
}

// Where and how big to draw a registration on a body side that is faceWidth x faceHeight (any unit: pixels,
// meters). Returns the box in face units from the top left plus a letter height that fits the text inside the box
// with a margin. charAspect = letter width / height of your font (0.62 suits a bold sans-serif).
export function registrationPlacement (entry, side, { faceWidth = 1, faceHeight = 1, text = 'N123AW', charAspect = 0.62, margin = 0.1 } = {}) {
  const rect = bodyIDRect(entry, side)
  const box = { x: rect.minU * faceWidth, y: rect.minV * faceHeight, width: rect.width * faceWidth, height: rect.height * faceHeight }
  const usableW = box.width * (1 - 2 * margin)
  const usableH = box.height * (1 - 2 * margin)
  const letterHeight = Math.min(usableH, usableW / Math.max(1, String(text).length * charAspect))
  return { ...box, centerX: box.x + box.width / 2, centerY: box.y + box.height / 2, letterHeight, rect }
}

// Text and panel layout inside a slot, in the surface's display UV. surfacePx = [width, height] of the picture
// (2048 x 512 for the body) so letters keep their shape; measure(text, letterHeightPx) returns the text width in
// pixels (default: 0.66 x letter height per character, a bold sans-serif). The letters are textHeight of the slot
// height, smaller when the text plus its padding would not fit the slot's width.
// Returns { text: [u0, v0, u1, v1], panel: [u0, v0, u1, v1], radius (share of the panel height), letterHeight (UV) }.
export function layoutRegistration (slot, text, { surfacePx = [2048, 512], textHeight = REGISTRATION_DEFAULTS.textHeight, padding = REGISTRATION_DEFAULTS.padding, measure = (t, h) => t.length * 0.66 * h } = {}) {
  const [W, H] = surfacePx
  const [u0, v0, u1, v1] = slot.rect
  const slotW = (u1 - u0) * W
  let letter = (v1 - v0) * H * textHeight
  let width = measure(String(text), letter)
  const needed = width + 2 * padding * letter
  if (needed > slotW) { const k = slotW / needed; letter *= k; width *= k }
  const cx = ((u0 + u1) / 2) * W
  const cy = ((v0 + v1) / 2) * H
  const pad = padding * letter
  const box = [cx - width / 2, cy - letter / 2, cx + width / 2, cy + letter / 2]
  const panel = [box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad]
  const toUV = r => [r[0] / W, r[1] / H, r[2] / W, r[3] / H]
  return { text: toUV(box), panel: toUV(panel), radius: 0.25, letterHeight: letter / H, letterHeightPx: letter, widthPx: width }
}

// Paint shares under a display-UV rect of a surface, read from mask pixels (RGBA or RGB, row-major, source
// picture). surface supplies flipU/flipV (registration surfaces are not rotated). Returns { primary, accent, base }
// area shares (summing to 1) and `dominant`, the share of samples where each paint is the largest.
export function paintShares (pixels, width, height, surface, rect, { channels = 4, samples = 48 } = {}) {
  const sum = [0, 0, 0]
  const dominant = [0, 0, 0]
  let n = 0
  const rows = Math.max(4, Math.round(samples / 4))
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < samples; i++) {
      let u = rect[0] + (rect[2] - rect[0]) * (i + 0.5) / samples
      let v = rect[1] + (rect[3] - rect[1]) * (j + 0.5) / rows
      if (surface?.flipU) u = 1 - u
      if (surface?.flipV) v = 1 - v
      const x = Math.min(width - 1, Math.max(0, Math.floor(u * width)))
      const y = Math.min(height - 1, Math.max(0, Math.floor(v * height)))
      const k = (y * width + x) * channels
      const px = [pixels[k], pixels[k + 1], pixels[k + 2]]
      const total = px[0] + px[1] + px[2] || 1
      for (let c = 0; c < 3; c++) sum[c] += px[c] / total
      dominant[px.indexOf(Math.max(...px))]++
      n++
    }
  }
  return {
    primary: sum[0] / n, accent: sum[1] / n, base: sum[2] / n,
    dominant: { primary: dominant[0] / n, accent: dominant[1] / n, base: dominant[2] / n }
  }
}

// The worst contrast of a text color against every paint that dominates at least `present` of the text box.
export function worstContrast (color, colors, shares, present = 0.03) {
  const paints = ['primary', 'accent', 'base'].filter(p => (shares.dominant?.[p] ?? shares[p]) >= present)
  if (!paints.length) paints.push('base')
  return Math.min(...paints.map(p => contrastRatio(color, colors[p])))
}

// Text color and backing for one slot. shares = paintShares() under the TEXT box; colors = { primary, accent, base }.
// Candidates: the design's three colors first (a real livery letters its registration in a scheme color), then
// near-black and white. The first candidate that reaches minContrast against every paint under the text wins;
// otherwise the best one. backing "auto" becomes "panel" when even the best stays under minContrast; on a panel,
// the text is chosen against the base color alone. textColor (a "#RRGGBB") overrides the choice.
export function chooseRegistrationStyle ({ colors, shares, backing = 'auto', textColor = 'auto', minContrast = REGISTRATION_DEFAULTS.minContrast }) {
  if (!BACKINGS.includes(backing)) throw new RangeError(`backing should be one of ${BACKINGS.join(', ')}`)
  const candidates = [colors.primary, colors.accent, colors.base, '#111111', '#FFFFFF']
  const pick = against => {
    if (textColor && textColor !== 'auto') return { color: textColor.toUpperCase(), contrast: against(textColor) }
    const rated = candidates.map(color => ({ color: color.toUpperCase(), contrast: against(color) }))
    return rated.find(r => r.contrast >= minContrast) ?? [...rated].sort((a, b) => b.contrast - a.contrast)[0]
  }
  const onPaint = pick(color => worstContrast(color, colors, shares))
  const usePanel = backing === 'panel' || (backing === 'auto' && onPaint.contrast < minContrast)
  if (!usePanel) return { backing: 'none', requested: backing, textColor: onPaint.color, contrast: +onPaint.contrast.toFixed(2), panelColor: null }
  const onPanel = pick(color => contrastRatio(color, colors.base))
  return { backing: 'panel', requested: backing, textColor: onPanel.color, contrast: +onPanel.contrast.toFixed(2), panelColor: colors.base.toUpperCase() }
}
