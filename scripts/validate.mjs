#!/usr/bin/env node
// npm run validate: check designs against docs/FORMAT.md.
//
//   npm run validate                    every design in liveries/ (and that catalog.json is up to date)
//   npm run validate -- C01 UV01        only these IDs
//   npm run validate -- path/to/batch   a new zip or folder, without importing it (same as import --dry-run)
//   add --skip-pixels to skip rendering masks (much faster, but mask errors go unnoticed)
//
// Every code is explained in docs/CREATING.md. Exit code 0 = no errors, 1 = something failed.
import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { LIVERIES, designFolders, readJson, catalogText } from './lib/catalog-file.mjs'
import { checkDesignStructure, checkPixelsInChildren } from './lib/check-design.mjs'
import { importBatch, reportMarkdown } from './import.mjs'

const { values, positionals } = parseArgs({ allowPositionals: true, options: { 'skip-pixels': { type: 'boolean' }, batch: { type: 'string' }, 'compare-textures': { type: 'boolean' } } })

const external = positionals.find(p => /[/.]/.test(p) && fs.existsSync(p))
if (external) {
  const outcome = await importBatch(external, { dryRun: true, skipPixels: values['skip-pixels'], compareTextures: values['compare-textures'], batch: values.batch ?? 'NEW', onProgress: (d, t) => process.stderr.write(`\rrendering: ${d}/${t} designs`) })
  process.stderr.write('\n')
  console.log(reportMarkdown(outcome))
  process.exit(outcome.results.some(r => r.status === 'rejected') || !outcome.results.length ? 1 : 0)
}

const wanted = new Set(positionals.map(id => id.toUpperCase()))
const seen = new Set()
const checked = []
for (const folder of designFolders()) {
  const record = readJson(path.join(LIVERIES, folder, 'livery.json'))
  if (!wanted.size || wanted.has(record.id)) {
    checked.push({ folder: path.join(LIVERIES, folder), record, ...checkDesignStructure(path.join(LIVERIES, folder), record, { existingIds: seen }) })
  }
  seen.add(record.id)
}
if (!values['skip-pixels']) {
  const pixels = await checkPixelsInChildren(checked.map(({ folder, record }) => ({ folder, record })), {
    onProgress: (done, total) => process.stderr.write(`\rrendering masks: ${done}/${total} designs`)
  })
  process.stderr.write('\n')
  checked.forEach((c, i) => { c.errors.push(...pixels[i].errors); c.warnings.push(...pixels[i].warnings) })
}
let failed = 0
for (const { record, errors, warnings } of checked) {
  for (const w of warnings) console.log(`${record.id} warning ${w.code}: ${w.message}`)
  for (const e of errors) console.log(`${record.id} ERROR ${e.code}: ${e.message}`)
  if (errors.length) failed++
}
// Clean bodies: every airplane design needs its overlay recorded (npm run derive), and it must still be in body.svg.
const { readOverlays } = await import('./derive-clean-bodies.mjs')
const overlays = readOverlays()
for (const { folder, record } of checked) {
  if (!record.bodyID || !record.assets?.body) continue
  const o = overlays[record.id]
  if (o === null) continue   // checked: the body has no plain registration area (the current rule)
  if (!o) { console.log(`${record.id} warning W_NO_CLEAN_BODY: no registration overlay recorded; run npm run derive (or draw the body without a plain registration area)`); continue }
  const svg = fs.readFileSync(path.join(folder, record.assets.body.vector), 'utf8')
  if (svg.split(o.element).length !== 2) { console.log(`${record.id} ERROR E_CLEAN_BODY: the recorded overlay is not exactly once in body.svg; run npm run derive -- ${record.id}`); failed++ }
}
const catalogFile = path.join(LIVERIES, 'catalog.json')
if (!wanted.size && (!fs.existsSync(catalogFile) || fs.readFileSync(catalogFile, 'utf8') !== catalogText())) {
  console.log('ERROR E_CATALOG_STALE: liveries/catalog.json is out of date; run npm run catalog')
  failed++
}
console.log(`${checked.length} designs checked, ${failed} with errors.`)
process.exit(failed ? 1 : 0)
