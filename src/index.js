// AvioWeave Liveries: paint schemes for AvioWeave aircraft (airplane, helicopter, paraglider, balloon, blimp),
// plus the tools to load, search and render them. Plain ES modules, no dependencies; the three.js helpers take
// THREE as an argument. Start with README.md; the format is specified in docs/FORMAT.md.

export const VERSION = '0.1.8'

export {
  SCHEMA_VERSION, KEY_COLORS, MASK_COLORS, PAINTS, PALETTE_NAMES, ASSETS, AIRCRAFT_TYPES, TYPE_NAMES,
  DEFAULT_AIRCRAFT_TYPE, CANOPY_STRIP, typeSurfaceKeys, typeAssets, assetFiles
} from './types.js'
export { loadCatalog, normalizeCatalog, designTypes, findLiveries, searchText, distinctValues, designPalettes, sameColors } from './catalog.js'
export { resolveSurface, displayToSource, surfaceMatrix, threeTextureMatrix, displayedEdges, edgeAt, mirrorKey } from './surfaces.js'
export { createLiveryMaterial, setLiveryColors, prepareMaskTexture, LIVERY_FINISH } from './material.js'
export { bodyIDRect, registrationPlacement, registrationSlots, registrationFromBodyID, layoutRegistration, paintShares, worstContrast, chooseRegistrationStyle, REGISTRATION_VERSION, REGISTRATION_DEFAULTS, BACKINGS } from './registration.js'
export { recolorSvg, maskSvg, svgPaintReport, svgToCanvas, loadMaskCanvas } from './svg.js'
export {
  hexToRgb, rgbToHex, srgbToLinear, linearToSrgb, hexToLinear, mixPaint, paintMaskPixels, luminance, contrastRatio, readableOn,
  bestTextColor, hslToHex, shuffleColors, seededRandom
} from './colors.js'
export { validateLivery, checkMaskSum, checkWrapColumns, ID_PATTERN } from './validate.js'
export { SELECTION_CHANNEL, SELECTION_KEY, makeSelection, sendSelection, readSelection, onSelection } from './selection.js'
