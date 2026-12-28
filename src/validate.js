// Validation: check that a design follows docs/FORMAT.md (format version 2). Pure functions (no file system), so
// the import script, the tests and any web tool can share them. Every finding has a stable code; errors reject a
// design, warnings are listed in the report but do not reject it. docs/CREATING.md explains each code.
import { AIRCRAFT_TYPES, ASSETS, KEY_COLORS, SCHEMA_VERSION, PALETTE_NAMES, assetFiles } from './types.js'
import { displayedEdges, mirrorKey } from './surfaces.js'

export const ID_PATTERN = /^[A-Z]{1,4}[0-9]{2,4}$/
const HEX = /^#[0-9a-fA-F]{6}$/
const KNOWN_FIELDS = new Set(['id', 'name', 'orientation', 'collection', 'series', 'sourceName', 'sourceFile', 'colors',
  'assets', 'surfaces', 'coordinates', 'mask', 'bodyID', 'registration', 'version', 'types', 'aircraftPalettes', 'layout', 'batch',
  'folder', 'description', 'revision', 'revisions'])
const KNOWN_SURFACE_FIELDS = new Set(['asset', 'flipU', 'flipV', 'rotationDegrees', 'screenEdges', 'wrapU', 'instances'])
const KNOWN_ASSET_FIELDS = new Set(['width', 'height', 'texture', 'mask', 'vector', 'colorful', 'paletteSource', 'clean'])
const isColors = c => Boolean(c) && ['primary', 'accent', 'base'].every(k => HEX.test(c[k] ?? ''))
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// Check one livery.json record. options:
//   existingIds  a Set of IDs already taken (catalog plus earlier designs of the same batch)
//   fileExists   (fileName) => boolean, for files in the design's folder; leave out to skip file checks
// Returns { errors: [{ code, message }], warnings: [...] }.
export function validateLivery (record, { existingIds = new Set(), fileExists } = {}) {
  const errors = []
  const warnings = []
  const fail = (code, message) => errors.push({ code, message })
  const warn = (code, message) => warnings.push({ code, message })

  for (const field of ['id', 'name', 'collection', 'series', 'colors', 'assets', 'surfaces', 'types', 'aircraftPalettes']) {
    if (record[field] === undefined || record[field] === null || record[field] === '') fail('E_FIELD_MISSING', `"${field}" is missing`)
  }
  for (const field of Object.keys(record)) if (!KNOWN_FIELDS.has(field)) warn('W_UNKNOWN_FIELD', `unknown field "${field}" is kept but not used`)
  if (record.version === undefined) fail('E_VERSION', `"version" is missing; this is format version ${SCHEMA_VERSION} (a design without "types" is the older version 1 format)`)
  else if (record.version !== SCHEMA_VERSION) fail('E_VERSION', `version ${record.version} is not supported; expected ${SCHEMA_VERSION}`)
  // Design revisions: revision counts changes to the art (1 = as delivered, so it may be left out); revisions lists
  // each change with the request and the pictures it touched.
  if (record.revision !== undefined && !(Number.isInteger(record.revision) && record.revision >= 1)) fail('E_REVISION', 'revision must be a whole number from 1 (1 = as delivered)')
  if (record.revisions !== undefined) {
    const list = Array.isArray(record.revisions) ? record.revisions : []
    if (!list.length) fail('E_REVISION', 'revisions must be a non-empty list')
    for (const r of list) {
      if (!Number.isInteger(r.revision) || r.revision < 2 || !r.date || !r.change || !Array.isArray(r.changed) || !r.changed.length) fail('E_REVISION', `each revision needs revision (2 or more), date, change and changed (the picture files): ${JSON.stringify(r).slice(0, 120)}`)
    }
    if (list.length && list.at(-1).revision !== record.revision) fail('E_REVISION', `revision ${record.revision} does not match the last entry in revisions (${list.at(-1).revision})`)
  } else if (record.revision > 1) fail('E_REVISION', `revision ${record.revision} needs a revisions list saying what changed`)
  if (record.id !== undefined) {
    if (!ID_PATTERN.test(String(record.id))) fail('E_ID_FORMAT', `ID "${record.id}" should be 1-4 capital letters and 2-4 digits, like C01 or O45`)
    if (existingIds.has(record.id)) fail('E_ID_DUPLICATE', `ID "${record.id}" is already used`)
  }
  if (record.colors && !isColors(record.colors)) fail('E_COLOR_FORMAT', 'colors needs primary, accent and base as #RRGGBB')
  else if (record.colors && !same(upper(record.colors), upper(KEY_COLORS))) warn('W_NOT_KEY_COLORS', `colors ${JSON.stringify(record.colors)} are not the key colors (red ${KEY_COLORS.primary}, blue ${KEY_COLORS.accent}, white ${KEY_COLORS.base})`)

  const types = record.types && typeof record.types === 'object' ? Object.keys(record.types) : []
  if (record.types && !types.length) fail('E_TYPES', '"types" lists no aircraft types')
  const usedAssets = new Set()
  for (const type of types) {
    const spec = AIRCRAFT_TYPES[type]
    if (!spec) { fail('E_AIRCRAFT_TYPE', `aircraft type "${type}" is unknown (known: ${Object.keys(AIRCRAFT_TYPES).join(', ')})`); continue }
    const listed = Array.isArray(record.types[type]) ? record.types[type] : []
    const wanted = Object.keys(spec.surfaces)
    for (const key of wanted) if (!listed.includes(key)) fail('E_TYPE_SURFACES', `types.${type} does not list surface "${key}"`)
    for (const key of listed) if (!wanted.includes(key)) warn('W_EXTRA_SURFACE', `types.${type} lists "${key}", which is not part of the ${type} surface set`)
    // Palettes for the type.
    const palettes = record.aircraftPalettes?.[type]
    if (!palettes) fail('E_PALETTE', `aircraftPalettes.${type} is missing`)
    else {
      for (const name of PALETTE_NAMES) if (!isColors(palettes[name])) fail('E_PALETTE', `aircraftPalettes.${type}.${name} needs primary, accent and base as #RRGGBB`)
      for (const [name, colors] of Object.entries(palettes)) if (!PALETTE_NAMES.includes(name) && !isColors(colors)) fail('E_PALETTE', `aircraftPalettes.${type}.${name} needs primary, accent and base as #RRGGBB`)
      if (isColors(palettes.default) && !same(upper(palettes.default), upper(KEY_COLORS))) warn('W_NOT_KEY_COLORS', `aircraftPalettes.${type}.default is not the key colors`)
      if (isColors(palettes.default) && isColors(palettes.colorful) && same(upper(palettes.default), upper(palettes.colorful))) warn('W_COLORFUL_SAME', `aircraftPalettes.${type}.colorful is the same as the default`)
    }
    // Surfaces of the type.
    for (const key of wanted) {
      const want = spec.surfaces[key]
      const surface = record.surfaces?.[key]
      if (!surface) { fail('E_SURFACE_MISSING', `surface "${key}" is missing`); continue }
      usedAssets.add(want.asset)
      for (const field of Object.keys(surface)) if (!KNOWN_SURFACE_FIELDS.has(field)) warn('W_UNKNOWN_FIELD', `surface "${key}" has unknown field "${field}"`)
      if (surface.asset !== want.asset) fail('E_SURFACE_ASSET', `surface "${key}" should use asset "${want.asset}", not "${surface.asset}"`)
      if ((surface.rotationDegrees || 0) !== want.rotationDegrees) fail('E_ROTATION', `surface "${key}" has rotationDegrees ${surface.rotationDegrees ?? 0}; the spec says ${want.rotationDegrees}`)
      if (typeof surface.flipU !== 'boolean' || typeof surface.flipV !== 'boolean') fail('E_FLIP_TYPE', `surface "${key}" needs flipU and flipV as true or false`)
      if ((surface.wrapU || 'clamp') !== want.wrapU) fail('E_WRAP', `surface "${key}" has wrapU "${surface.wrapU || 'clamp'}"; it should be "${want.wrapU}"`)
      if (!same(surface.screenEdges, want.screenEdges)) {
        fail('E_ORIENTATION', `surface "${key}": screenEdges ${JSON.stringify(surface.screenEdges)} break the viewing rules; seen from outside it shows ${JSON.stringify(want.screenEdges)}`)
      }
      const assetSpec = ASSETS[want.asset]
      if (assetSpec && Array.isArray(surface.screenEdges)) {
        const shown = displayedEdges(assetSpec.edges, surface, want.edgeNames)
        if (!same(shown, surface.screenEdges)) fail('E_FLIP_EDGES', `surface "${key}": its flips and rotation show ${JSON.stringify(shown)}, but screenEdges says ${JSON.stringify(surface.screenEdges)}`)
      }
      const other = mirrorKey(key)
      const twin = other && record.surfaces?.[other]
      if (twin && key.includes('.left') && (twin.asset !== surface.asset || twin.flipU === surface.flipU || twin.flipV !== surface.flipV || (twin.rotationDegrees || 0) !== (surface.rotationDegrees || 0))) {
        fail('E_FLIP_PAIR', `"${key}" and "${other}" should mirror each other (same asset, rotation and flipV; opposite flipU)`)
      }
    }
  }
  for (const key of Object.keys(record.surfaces ?? {})) {
    if (!types.some(type => AIRCRAFT_TYPES[type]?.surfaces[key])) warn('W_EXTRA_SURFACE', `surface "${key}" is not used by any listed type`)
  }

  // Assets used by the listed types.
  for (const name of usedAssets) {
    const spec = ASSETS[name]
    const asset = record.assets?.[name]
    if (!asset) { fail('E_ASSET_MISSING', `asset "${name}" is missing`); continue }
    for (const field of Object.keys(asset)) if (!KNOWN_ASSET_FIELDS.has(field)) warn('W_UNKNOWN_FIELD', `asset "${name}" has unknown field "${field}"`)
    if (asset.width !== spec.width || asset.height !== spec.height) fail('E_ASSET_SIZE', `asset "${name}" is ${asset.width}x${asset.height}; it must be ${spec.width}x${spec.height}`)
    if (asset.paletteSource !== spec.paletteSource) fail('E_PALETTE_SOURCE', `asset "${name}" should take its palette from "${spec.paletteSource}", not "${asset.paletteSource}"`)
    if (!asset.vector) fail('E_FIELD_MISSING', `asset "${name}" has no "vector" (SVG) file name`)
    else if (fileExists && !fileExists(asset.vector)) fail('E_FILE_MISSING', `${asset.vector} is missing`)
    const expected = assetFiles(name)
    for (const kind of Object.keys(expected)) {
      if (!asset[kind]) fail('E_FIELD_MISSING', `asset "${name}" has no "${kind}" file name (expected "${expected[kind]}")`)
      else if (asset[kind] !== expected[kind]) warn('W_FILE_NAME', `asset "${name}" ${kind} is "${asset[kind]}"; the usual name is "${expected[kind]}"`)
    }
  }
  for (const name of Object.keys(record.assets ?? {})) {
    if (!usedAssets.has(name)) warn('W_EXTRA_ASSET', `asset "${name}" is not used by any listed type`)
  }
  for (const type of Object.keys(record.aircraftPalettes ?? {})) {
    if (!types.includes(type)) warn('W_EXTRA_PALETTE', `aircraftPalettes.${type} is not used by any listed type`)
  }

  // The registration box (airplanes): both sides, inside 0..1, and mirror images of each other.
  if (types.includes('airplane')) {
    if (!record.bodyID) fail('E_BODYID', 'bodyID (the registration box) is missing')
    else {
      for (const side of ['left', 'right']) {
        const box = record.bodyID[side]
        const ok = Array.isArray(box) && box.length === 4 && box.every(n => typeof n === 'number' && n >= 0 && n <= 1) && box[0] < box[2] && box[1] < box[3]
        if (!ok) fail('E_BODYID', `bodyID.${side} should be [minU, minV, maxU, maxV] with numbers 0..1, min < max`)
      }
      const [l, r] = [record.bodyID.left, record.bodyID.right]
      if (Array.isArray(l) && Array.isArray(r)) {
        const mirrored = [1 - l[2], l[1], 1 - l[0], l[3]]
        if (mirrored.some((n, i) => Math.abs(n - r[i]) > 0.005)) warn('W_BODYID_MIRROR', `bodyID.right ${JSON.stringify(r)} is not the mirror of bodyID.left (expected ${JSON.stringify(mirrored.map(n => +n.toFixed(4)))})`)
      }
    }
  }
  if (types.includes('helicopter') && !record.layout?.cabinDoorUV) warn('W_LAYOUT', 'layout.cabinDoorUV is missing (where the door crop sits on the cabin)')
  if (types.includes('paraglider') && !record.layout?.canopy) warn('W_LAYOUT', 'layout.canopy is missing (cells, wingtip range, combined strip)')
  if (record.layout?.cabinDoorUV && !same(record.layout.cabinDoorUV, ASSETS.door.cropOf.uv)) warn('W_LAYOUT', `layout.cabinDoorUV ${JSON.stringify(record.layout.cabinDoorUV)} differs from the usual ${JSON.stringify(ASSETS.door.cropOf.uv)}`)
  return { errors, warnings }
}

function upper (colors) {
  return Object.fromEntries(['primary', 'accent', 'base'].map(k => [k, String(colors[k]).toUpperCase()]))
}

// Check mask pixels: every pixel's R + G + B should be 255 (the three paints add up to 100%).
// data: RGBA or RGB bytes; channels: 4 or 3. tolerance in 0..255 levels. Returns counts and the worst deviation.
export function checkMaskSum (data, width, height, { channels = 4, tolerance = 2 } = {}) {
  let bad = 0
  let worst = 0
  let firstBad = null
  for (let i = 0, n = width * height; i < n; i++) {
    const o = i * channels
    const deviation = Math.abs(data[o] + data[o + 1] + data[o + 2] - 255)
    if (deviation > worst) worst = deviation
    if (deviation > tolerance) {
      bad++
      if (!firstBad) firstBad = { x: i % width, y: Math.floor(i / width), rgb: [data[o], data[o + 1], data[o + 2]] }
    }
  }
  return { ok: bad === 0, badPixels: bad, worstDeviation: worst, firstBad }
}

// For assets that repeat in U: the first and last pixel columns should match so the seam disappears.
export function checkWrapColumns (data, width, height, { channels = 4, tolerance = 2 } = {}) {
  let worst = 0
  for (let y = 0; y < height; y++) {
    for (let c = 0; c < 3; c++) {
      const d = Math.abs(data[(y * width) * channels + c] - data[(y * width + width - 1) * channels + c])
      if (d > worst) worst = d
    }
  }
  return { ok: worst <= tolerance, worstDeviation: worst }
}
