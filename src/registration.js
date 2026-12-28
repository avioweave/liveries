// The registration box ("bodyID"): an area on each body side the paint leaves plain so the aircraft's identity
// (its registration, like N123AW) can be written there. Draw the letters separately, AFTER the livery's mirroring,
// so they read left to right on BOTH sides (paint is mirrored; text must not be).

// The box on one side ('left' or 'right') in display UV of the body surface (seen from outside, origin top left).
export function bodyIDRect (entry, side) {
  const box = entry.bodyID?.[side]
  if (!box) throw new RangeError(`Design ${entry.id} has no bodyID box for side "${side}"`)
  const [minU, minV, maxU, maxV] = box
  const surface = entry.surfaces?.[`body.${side}`]
  // The same box in source-picture UV (flips applied), handy for drawing into the texture itself.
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
  const box = {
    x: rect.minU * faceWidth,
    y: rect.minV * faceHeight,
    width: rect.width * faceWidth,
    height: rect.height * faceHeight
  }
  const usableW = box.width * (1 - 2 * margin)
  const usableH = box.height * (1 - 2 * margin)
  const letterHeight = Math.min(usableH, usableW / Math.max(1, String(text).length * charAspect))
  return { ...box, centerX: box.x + box.width / 2, centerY: box.y + box.height / 2, letterHeight, rect }
}
