#!/usr/bin/env node
// npm run derive: find each design's registration overlay (the plain base shape drawn over the pattern where the
// registration goes) and record it in liveries/registration-overlays.json. The build omits that shape to make the
// clean body pictures (body-clean.svg, body-clean-mask.png, body-clean.png); the design folders are not touched.
//
//   npm run derive               every design that has a bodyID and no recorded overlay yet
//   npm run derive -- --all      look again at every design
//   npm run derive -- C01 O37    only these
import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { LIVERIES, designFolders, readJson } from './lib/catalog-file.mjs'
import { findOverlay } from './lib/clean-body.mjs'

export const OVERLAYS_FILE = path.join(LIVERIES, 'registration-overlays.json')
export const readOverlays = () => (fs.existsSync(OVERLAYS_FILE) ? readJson(OVERLAYS_FILE) : {})

// The bodyID box in the body picture's own (source) UV: body.left is stored as seen, so its display box is the
// source box; body.right is mirrored.
export function sourceBox (record) {
  const box = record.bodyID?.left
  if (box && !record.surfaces?.['body.left']?.flipU) return box
  const r = record.bodyID?.right
  return r ? [1 - r[2], r[1], 1 - r[0], r[3]] : null
}

export async function deriveOverlays ({ ids = [], all = false, onProgress = () => {} } = {}) {
  const overlays = readOverlays()
  const missing = []
  const folders = designFolders().filter(folder => !ids.length || ids.includes(folder.split('-')[0]))
  let done = 0
  for (const folder of folders) {
    const record = readJson(path.join(LIVERIES, folder, 'livery.json'))
    const box = sourceBox(record)
    onProgress(++done, folders.length)
    if (!box || !record.assets?.body) continue
    if (record.id in overlays && !all && !ids.length) continue
    const svg = fs.readFileSync(path.join(LIVERIES, folder, record.assets.body.vector), 'utf8')
    const found = await findOverlay(svg, box)
    if (found) overlays[record.id] = { element: found.element, uncovers: +found.share.toFixed(3) }
    else { overlays[record.id] = null; missing.push(record.id) }   // null = checked: no plain area, nothing to clean
  }
  const sorted = Object.fromEntries(Object.keys(overlays).sort().map(id => [id, overlays[id]]))
  fs.writeFileSync(OVERLAYS_FILE, JSON.stringify(sorted, null, 1) + '\n')
  return { count: Object.keys(sorted).length, missing }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { all: { type: 'boolean' } } })
  const result = await deriveOverlays({ ids: positionals.map(id => id.toUpperCase()), all: values.all, onProgress: (d, t) => process.stderr.write(`\r${d}/${t}`) })
  console.log(`\n${result.count} designs checked.${result.missing.length ? ` No overlay found (their box is part of the pattern; no clean body): ${result.missing.join(', ')}` : ''}`)
}
