// Surfaces: how one flat source picture lands on one face of an aircraft.
//
// Every face is described in "display UV": look at the face from OUTSIDE, with the nose toward the top of the page
// for views from above or below, and the roof up for side views. u runs 0 -> 1 left to right, v runs 0 -> 1 top to
// bottom. To find the source pixel for a display point, undo the surface's steps in reverse order:
//   1. flips (display mirroring):  flipU -> u = 1 - u,  flipV -> v = 1 - v
//   2. rotation (the picture was turned clockwise by rotationDegrees before display): 90 -> source = (v, 1 - u)
// screenEdges names the physical edge at screen left, right, top and bottom.

const SIDES = ['left', 'right', 'top', 'bottom']

// Display (u, v) -> source (u, v) for one surface record (from livery.json "surfaces").
export function displayToSource (surface, u, v) {
  if (surface.flipU) u = 1 - u
  if (surface.flipV) v = 1 - v
  switch (surface.rotationDegrees || 0) {
    case 0: return [u, v]
    case 90: return [v, 1 - u]
    case 180: return [1 - u, 1 - v]
    case 270: return [1 - v, u]
    default: throw new RangeError(`rotationDegrees must be 0, 90, 180 or 270, not ${surface.rotationDegrees}`)
  }
}

// The same mapping as a 2 x 3 matrix: source = [row0 . [u, v, 1], row1 . [u, v, 1]] (top-left UVs).
export function surfaceMatrix (surface) {
  const o = displayToSource(surface, 0, 0)
  const x = displayToSource(surface, 1, 0)
  const y = displayToSource(surface, 0, 1)
  return [[x[0] - o[0], y[0] - o[0], o[0]], [x[1] - o[1], y[1] - o[1], o[1]]]
}

// The matrix for three.js textures, whose UVs start at the BOTTOM left (v up) and whose images load with flipY.
// Returns 9 numbers, row by row, for texture.matrix.set(...); also set texture.matrixAutoUpdate = false.
export function threeTextureMatrix (surface) {
  const [[a, b, c], [d, e, f]] = surfaceMatrix(surface)
  // Convert in and out of bottom-left UVs: y = 1 - v on both sides.
  return [a, -b, b + c, -d, e, 1 - e - f, 0, 0, 1]
}

// The physical edge ("root", "tip", "forward" ...) at a screen side of a face ("left", "right", "top", "bottom").
export function edgeAt (surface, screenSide) {
  const i = SIDES.indexOf(screenSide)
  if (i < 0) throw new RangeError(`Unknown screen side: ${screenSide} (use left, right, top or bottom)`)
  return surface.screenEdges[i]
}

// Which edges a surface shows, worked out from its asset's stored edges, rotation and flips.
// edgeNames renames edges after turning (the blimp's turned fin calls its upper edge "tip").
export function displayedEdges (assetEdges, { rotationDegrees = 0, flipU = false, flipV = false }, edgeNames = {}) {
  let [l, r, t, b] = assetEdges
  for (let turn = 0; turn < ((rotationDegrees || 0) / 90) % 4; turn++) [l, r, t, b] = [b, t, l, r]
  if (flipU) [l, r] = [r, l]
  if (flipV) [t, b] = [b, t]
  return [l, r, t, b].map(edge => edgeNames[edge] ?? edge)
}

// The surface on the other side of the aircraft ("wing.left.top" <-> "wing.right.top"); null if it has no sides.
export function mirrorKey (key) {
  if (!/\.(left|right)(\.|$)/.test(key)) return null
  return key.replace(/\.(left|right)(\.|$)/, (m, s, end) => `.${s === 'left' ? 'right' : 'left'}${end}`)
}

// Everything a renderer needs for one surface of one design.
//   entry    a catalog record (with "folder") or a livery.json record
//   key      a surface key, like 'wing.left.top' or 'helicopter.boom.right'
//   baseURL  the URL of catalog.json (or of livery.json for a standalone record)
//   palette  'default', 'colorful' or any other name in aircraftPalettes
export function resolveSurface (entry, key, baseURL, palette = 'default') {
  const surface = entry.surfaces?.[key]
  if (!surface) throw new RangeError(`Design ${entry.id} has no surface "${key}"`)
  const asset = entry.assets?.[surface.asset]
  if (!asset) throw new RangeError(`Design ${entry.id}: surface "${key}" uses missing asset "${surface.asset}"`)
  const palettes = entry.aircraftPalettes?.[asset.paletteSource]
  const colors = palettes?.[palette] ?? (palette === 'default' ? entry.colors : null)
  if (!colors) throw new RangeError(`Design ${entry.id} has no "${palette}" palette for ${asset.paletteSource}`)
  const fileURL = file => file && new URL(`${entry.folder ? entry.folder + '/' : ''}${file}`, baseURL).href
  const rotated = Boolean(surface.rotationDegrees)
  return {
    key,
    asset: surface.asset,
    width: asset.width,
    height: asset.height,
    vector: fileURL(asset.vector),
    // The published site ships no colorful PNGs (asset.colorful is absent): texture is then null; paint the mask with
    // `colors` instead (createLiveryMaterial does).
    texture: palette === 'default' ? fileURL(asset.texture) : fileURL(palette === 'colorful' ? asset.colorful : null) ?? null,
    mask: fileURL(asset.mask),
    palette,
    colors: { ...colors },
    wrapU: surface.wrapU || 'clamp',
    flipU: Boolean(surface.flipU),
    flipV: Boolean(surface.flipV),
    rotationDegrees: surface.rotationDegrees || 0,
    screenEdges: [...surface.screenEdges],
    sourceUV: (u, v) => displayToSource(surface, u, v),
    matrix: surfaceMatrix(surface),
    offset: displayToSource(surface, 0, 0),
    // Plain flips fit texture repeat/offset; a rotation needs the matrix (scale is then null).
    scale: rotated ? null : [surface.flipU ? -1 : 1, surface.flipV ? -1 : 1]
  }
}
