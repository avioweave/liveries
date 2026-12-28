// Reading and writing the liveries folder: one sub-folder per design (livery.json + SVGs), batches.json, and the
// generated catalog.json that lists them all. Node only.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { SCHEMA_VERSION, KEY_COLORS, AIRCRAFT_TYPES, ASSETS, PALETTE_NAMES, CANOPY_STRIP } from '../../src/types.js'

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
export const LIVERIES = path.join(REPO, 'liveries')

export const CATALOG_INFO = {
  name: 'AvioWeave Liveries',
  description: 'Paint schemes for AvioWeave aircraft (airplane, helicopter, paraglider, balloon, blimp). Each design is a set of flat pictures painted with three colors (primary, accent, base) so any color scheme can be applied.',
  provenance: 'Designs generated with ChatGPT by Lewis Moten, who asked for an unknown aircraft shape painted in base, primary and accent colors with room for the aircraft\'s identity, then had them adapted to rectangular surfaces and extended to five aircraft types. sourceName and sourceFile keep each design\'s original name and file. See batches for details per batch.',
  license: 'MIT, copyright Lewis Moten',
  keyColors: KEY_COLORS
}

// Every design folder (a sub-folder holding livery.json), sorted by name.
export function designFolders (dir = LIVERIES) {
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && fs.existsSync(path.join(dir, entry.name, 'livery.json')))
    .map(entry => entry.name)
    .sort()
}

export function readJson (file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

export function writeJson (file, value) {
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n')
}

export function readBatches (dir = LIVERIES) {
  const file = path.join(dir, 'batches.json')
  return fs.existsSync(file) ? readJson(file) : []
}

// The catalog, built from the design folders. Designs sort by batch order, then ID.
export function buildCatalog (dir = LIVERIES) {
  const batches = readBatches(dir)
  const order = new Map(batches.map((batch, i) => [batch.id, i]))
  const liveries = designFolders(dir).map(folder => ({ ...readJson(path.join(dir, folder, 'livery.json')), folder }))
  liveries.sort((a, b) => (order.get(a.batch) ?? 999) - (order.get(b.batch) ?? 999) || a.id.localeCompare(b.id))
  return {
    schemaVersion: SCHEMA_VERSION,
    ...CATALOG_INFO,
    paletteNames: PALETTE_NAMES,
    assets: ASSETS,
    types: AIRCRAFT_TYPES,
    canopyStrip: CANOPY_STRIP,
    batches: batches.map(batch => ({ ...batch, count: liveries.filter(entry => entry.batch === batch.id).length })),
    liveries
  }
}

// The catalog text: readable header, then one design per line (keeps the file small and diffs readable).
export function catalogText (dir = LIVERIES) {
  const { liveries, ...head } = buildCatalog(dir)
  const headText = JSON.stringify(head, null, 1).replace(/\n}$/, '')
  return `${headText},\n "liveries": [\n${liveries.map(entry => '  ' + JSON.stringify(entry)).join(',\n')}\n ]\n}\n`
}

export function writeCatalog (dir = LIVERIES) {
  const text = catalogText(dir)
  fs.writeFileSync(path.join(dir, 'catalog.json'), text)
  return JSON.parse(text)
}
