// The catalog: one JSON file listing every design. Load it, search it, and read a design's palettes.
import { KEY_COLORS, DEFAULT_AIRCRAFT_TYPE, SCHEMA_VERSION, TYPE_NAMES } from './types.js'

// Fetch catalog.json and return it in the current shape: { schemaVersion, types, batches, liveries: [...] }.
// A bare array of designs (the shape of the original zips' catalog.json) is wrapped so callers see one shape.
// options.fetch lets tests or Node pass their own fetch.
export async function loadCatalog (url, { fetch: fetchFn = globalThis.fetch } = {}) {
  const response = await fetchFn(url)
  if (!response.ok) throw new Error(`Could not load the livery catalog from ${url} (HTTP ${response.status})`)
  return normalizeCatalog(await response.json())
}

export function normalizeCatalog (data) {
  const catalog = Array.isArray(data)
    ? { schemaVersion: data[0]?.version ?? 1, liveries: data }
    : { ...data }
  if (!Array.isArray(catalog.liveries)) throw new TypeError('A livery catalog needs a "liveries" array')
  if (catalog.schemaVersion > SCHEMA_VERSION) {
    throw new RangeError(`This catalog uses schemaVersion ${catalog.schemaVersion}; this library reads up to ${SCHEMA_VERSION}`)
  }
  return catalog
}

// The aircraft types a design can paint (keys of its "types"; a version 1 design paints airplanes only).
export function designTypes (entry) {
  return entry.types ? Object.keys(entry.types) : [DEFAULT_AIRCRAFT_TYPE]
}

// Search designs. text matches (case-insensitively, every word must appear) the ID, name, series, collection,
// previous motif name (sourceName), source file and batch. The other filters are exact matches; leave any out (or
// empty) to skip it. aircraftType keeps designs that can paint that type. Accepts a catalog or a plain array.
export function findLiveries (catalog, { text = '', collection = '', series = '', aircraftType = '', batch = '' } = {}) {
  const list = Array.isArray(catalog) ? catalog : catalog.liveries
  const words = String(text).toLowerCase().split(/\s+/).filter(Boolean)
  return list.filter(entry => {
    if (collection && entry.collection !== collection) return false
    if (series && entry.series !== series) return false
    if (aircraftType && !designTypes(entry).includes(aircraftType)) return false
    if (batch && entry.batch !== batch) return false
    if (!words.length) return true
    const haystack = searchText(entry)
    return words.every(word => haystack.includes(word))
  })
}

// The words a design can be found by, in lower case.
export function searchText (entry) {
  return [entry.id, entry.name, entry.series, entry.collection, entry.sourceName, entry.sourceFile, entry.batch]
    .filter(Boolean).join(' ').toLowerCase().replace(/[-_]/g, ' ')
}

// The distinct values of one field (for filter menus), in first-seen order.
export function distinctValues (catalog, field) {
  const list = Array.isArray(catalog) ? catalog : catalog.liveries
  return [...new Set(list.map(entry => entry[field]).filter(Boolean))]
}

// The palettes of a design for one aircraft type: [{ name, label, colors }], "default" (the key colors) first,
// then "colorful", then any other named palettes.
export function designPalettes (entry, aircraftType = DEFAULT_AIRCRAFT_TYPE) {
  const named = entry.aircraftPalettes?.[aircraftType] ?? { default: entry.colors ?? KEY_COLORS }
  const order = ['default', 'colorful', ...Object.keys(named).filter(n => n !== 'default' && n !== 'colorful')]
  return order.filter(name => named[name]).map(name => ({
    name,
    label: name === 'default' ? 'Key colors' : name[0].toUpperCase() + name.slice(1),
    colors: { primary: named[name].primary, accent: named[name].accent, base: named[name].base }
  }))
}

export function sameColors (a, b) {
  return ['primary', 'accent', 'base'].every(k => String(a?.[k]).toUpperCase() === String(b?.[k]).toUpperCase())
}

export const AIRCRAFT_TYPE_NAMES = TYPE_NAMES
