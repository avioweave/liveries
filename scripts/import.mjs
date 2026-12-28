#!/usr/bin/env node
// Add a batch of liveries in one command:
//
//   npm run import -- path/to/new-batch.zip --batch B2 --batch-name "Second batch"
//   npm run import -- path/to/folder --batch B2 --dry-run      (check only, change nothing)
//
// It finds every design folder (a folder with livery.json) in the zip or folder, checks each one (every code is
// explained in docs/CREATING.md), and copies the good ones into liveries/: livery.json plus the SVGs. PNGs are not
// copied; `npm run build` makes them from the SVGs. Existing designs are never overwritten: a design whose ID is
// taken is rejected, or listed as "already here" when it is identical to the one in the repo.
// Nothing is dropped silently: a Markdown report lists every error, warning and note.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { execFileSync } from 'node:child_process'
import { LIVERIES, REPO, designFolders, readJson, writeJson, readBatches, writeCatalog } from './lib/catalog-file.mjs'
import { normalizeRecord, folderName, fixFamilyName } from './lib/normalize.mjs'
import { checkDesignStructure, checkPixelsInChildren } from './lib/check-design.mjs'
import { ASSETS } from '../src/types.js'

const HELP = `Usage: npm run import -- <zip-or-folder> [options]

  --batch ID            batch ID for designs that do not name one (letters, digits, dashes; e.g. B2)
  --batch-name TEXT     a short title for a new batch
  --provenance TEXT     where the batch came from (who made it, with what)
  --dry-run             check everything, change nothing
  --compare-textures    also render both palettes and compare with shipped color PNGs (slower)
  --skip-pixels         skip rendering (much faster, but mask errors go unnoticed)
  --into DIR            liveries folder to import into (default: this repo's liveries/)
  --report FILE         where to write the Markdown report (default: import-reports/<batch>-<time>.md)
`

export function findDesignFolders (root, depth = 0) {
  if (fs.existsSync(path.join(root, 'livery.json'))) return [root]
  if (depth > 3) return []
  return fs.readdirSync(root, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && !entry.name.startsWith('.') && entry.name !== '__MACOSX')
    .flatMap(entry => findDesignFolders(path.join(root, entry.name), depth + 1))
    .sort()
}

function unpack (source) {
  if (fs.statSync(source).isDirectory()) return { root: source, cleanup: () => {} }
  if (!/\.zip$/i.test(source)) throw new Error(`${source} is neither a folder nor a .zip file`)
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'livery-import-'))
  execFileSync('unzip', ['-q', '-o', source, '-d', root])
  return { root, cleanup: () => fs.rmSync(root, { recursive: true, force: true }) }
}

const svgFiles = record => Object.entries(record.assets ?? {}).filter(([name, a]) => ASSETS[name] && a.vector).map(([, a]) => a.vector)

function sameDesign (existingFolder, record, sourceFolder) {
  const current = readJson(path.join(existingFolder, 'livery.json'))
  if (JSON.stringify(current) !== JSON.stringify(record)) return false
  return svgFiles(record).every(file => {
    const a = path.join(existingFolder, file)
    const b = path.join(sourceFolder, file)
    return fs.existsSync(a) && fs.existsSync(b) && fixFamilyName(fs.readFileSync(b, 'utf8')) === fs.readFileSync(a, 'utf8')
  })
}

export async function importBatch (source, options = {}) {
  const into = path.resolve(options.into ?? LIVERIES)
  const { root, cleanup } = unpack(path.resolve(source))
  const results = []
  try {
    const existing = new Map()
    for (const folder of designFolders(into)) existing.set(readJson(path.join(into, folder, 'livery.json')).id, folder)
    const taken = new Set(existing.keys())
    const topLevel = fs.readdirSync(root).filter(f => fs.statSync(path.join(root, f)).isFile())
    for (const sourceFolder of findDesignFolders(root)) {
      const label = path.relative(root, sourceFolder) || path.basename(sourceFolder)
      let raw
      try { raw = readJson(path.join(sourceFolder, 'livery.json')) } catch (error) {
        results.push({ label, status: 'rejected', errors: [{ code: 'E_JSON', message: `livery.json is not valid JSON: ${error.message}` }], warnings: [], notes: [] })
        continue
      }
      const record = normalizeRecord(raw, { batch: options.batch })
      const id = record.id
      if (existing.has(id) && sameDesign(path.join(into, existing.get(id)), record, sourceFolder)) {
        results.push({ label, id, record, status: 'already here', errors: [], warnings: [], notes: ['identical to the design already in the repository; skipped'] })
        continue
      }
      const check = checkDesignStructure(sourceFolder, record, { existingIds: taken })
      if (!record.batch) check.errors.push({ code: 'E_BATCH', message: 'no batch: pass --batch ID or put "batch" in livery.json' })
      else if (!/^[A-Za-z0-9-]+$/.test(record.batch)) check.errors.push({ code: 'E_BATCH', message: `batch "${record.batch}" should use only letters, digits and dashes` })
      const base = path.basename(sourceFolder)
      const target = base.startsWith(`${id}-`) ? fixFamilyName(base) : folderName(record)
      if (fs.existsSync(path.join(into, target))) check.errors.push({ code: 'E_FOLDER_EXISTS', message: `liveries/${target} already exists` })
      if (!check.errors.some(e => e.code === 'E_ID_DUPLICATE') && id) taken.add(id)
      results.push({ label, id, folder: target, record, sourceFolder, ...check, stats: {} })
    }
    // Pixel checks (masks add up to 1, repeats are seamless, shipped PNGs match), in child processes.
    const toRender = results.filter(r => r.sourceFolder)
    if (!options.skipPixels && toRender.length) {
      const pixels = await checkPixelsInChildren(toRender.map(r => ({ folder: r.sourceFolder, record: r.record })), { compareTextures: options.compareTextures, onProgress: options.onProgress })
      toRender.forEach((r, i) => {
        r.errors.push(...pixels[i].errors)
        r.warnings.push(...pixels[i].warnings)
        r.stats = pixels[i].stats
      })
    }
    for (const r of results) if (!r.status) r.status = r.errors.length ? 'rejected' : 'accepted'
    const accepted = results.filter(r => r.status === 'accepted')
    if (!options.dryRun && accepted.length) {
      for (const r of accepted) {
        const dest = path.join(into, r.folder)
        fs.mkdirSync(dest, { recursive: true })
        writeJson(path.join(dest, 'livery.json'), r.record)
        for (const file of svgFiles(r.record)) {
          fs.writeFileSync(path.join(dest, file), fixFamilyName(fs.readFileSync(path.join(r.sourceFolder, file), 'utf8')))
        }
      }
      const batches = readBatches(into)
      for (const batchId of new Set(accepted.map(r => r.record.batch))) {
        if (batches.some(b => b.id === batchId)) continue
        batches.push({
          id: batchId,
          name: options.batchName || `Batch ${batchId}`,
          added: new Date().toISOString().slice(0, 10),
          source: fixFamilyName(path.basename(source)),
          provenance: options.provenance || 'Not recorded yet.'
        })
      }
      writeJson(path.join(into, 'batches.json'), batches)
      // Record the plain registration overlay of each new airplane design, for its clean body.
      if (path.resolve(into) === path.resolve(LIVERIES)) {
        const { deriveOverlays } = await import('./derive-clean-bodies.mjs')
        await deriveOverlays({ ids: accepted.filter(r => r.record.bodyID).map(r => r.record.id) })
      }
      writeCatalog(into)
    }
    return { source, into, dryRun: Boolean(options.dryRun), skipPixels: Boolean(options.skipPixels), topLevel, results }
  } finally {
    cleanup()
  }
}

export function reportMarkdown ({ source, dryRun, skipPixels, topLevel = [], results }) {
  const count = status => results.filter(r => r.status === status).length
  const lines = [
    '# Livery import report',
    '',
    `- Source: ${path.basename(source)}`,
    `- When: ${new Date().toISOString()}`,
    `- Mode: ${dryRun ? 'dry run (nothing changed)' : 'import'}${skipPixels ? ', pixel checks skipped' : ''}`,
    `- Designs found: ${results.length}; accepted: ${count('accepted')}; rejected: ${count('rejected')}; already here: ${count('already here')}`,
    `- Files beside the design folders (not imported): ${topLevel.length ? topLevel.join(', ') : 'none'}`,
    '',
    'Every code is explained in docs/CREATING.md ("What the checks mean"). Errors reject a design; warnings and notes',
    'do not, but are listed so nothing odd goes unnoticed.',
    ''
  ]
  const codes = {}
  for (const r of results) for (const item of [...r.errors, ...r.warnings]) codes[item.code] = (codes[item.code] ?? 0) + 1
  lines.push('## Findings by code', '')
  lines.push(Object.keys(codes).length ? Object.entries(codes).sort().map(([code, n]) => `- ${code}: ${n}`).join('\n') : '- none', '')
  const compared = results.flatMap(r => Object.entries(r.stats ?? {}).flatMap(([asset, s]) =>
    ['mask', 'default', 'colorful'].filter(k => s?.[k]?.meanLevels !== undefined).map(kind => ({ id: r.id, asset, kind, ...s[kind] }))))
  if (compared.length) {
    lines.push('## Shipped PNGs vs PNGs rendered from the SVGs', '', '| kind | pictures | mean difference, levels of 255 (avg / worst) | pixels visibly different (avg / worst) | largest pixel difference |', '| --- | --- | --- | --- | --- |')
    for (const kind of ['mask', 'default', 'colorful']) {
      const rows = compared.filter(c => c.kind === kind)
      if (!rows.length) continue
      const worst = key => rows.reduce((a, b) => (b[key] > a[key] ? b : a))
      const avg = key => rows.reduce((sum, c) => sum + c[key], 0) / rows.length
      lines.push(`| ${kind} | ${rows.length} | ${avg('meanLevels').toFixed(3)} / ${worst('meanLevels').meanLevels.toFixed(3)} (${worst('meanLevels').id} ${worst('meanLevels').asset}) | ${avg('visiblePercent').toFixed(3)}% / ${worst('visiblePercent').visiblePercent.toFixed(3)}% (${worst('visiblePercent').id} ${worst('visiblePercent').asset}) | ${worst('maxLevels').maxLevels} (${worst('maxLevels').id} ${worst('maxLevels').asset}) |`)
    }
    lines.push('', 'Differences sit on anti-aliased edges (a pixel shared by two paints).', '')
  }
  lines.push('## Designs', '')
  for (const r of results) {
    const head = `### ${r.id ?? '?'} ${r.record?.name ?? ''} (${r.label}): ${r.status}`
    if (r.status === 'accepted' && !r.warnings.length && !(r.notes ?? []).length) { lines.push(`${head}, nothing to report`, ''); continue }
    lines.push(head, '')
    for (const e of r.errors) lines.push(`- ERROR ${e.code}: ${e.message}`)
    for (const w of r.warnings) lines.push(`- warning ${w.code}: ${w.message}`)
    for (const n of r.notes ?? []) lines.push(`- note: ${n}`)
    lines.push('')
  }
  return lines.join('\n')
}

async function main () {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      batch: { type: 'string' }, 'batch-name': { type: 'string' }, provenance: { type: 'string' },
      'dry-run': { type: 'boolean' }, 'skip-pixels': { type: 'boolean' }, 'compare-textures': { type: 'boolean' },
      into: { type: 'string' }, report: { type: 'string' }, help: { type: 'boolean' }
    }
  })
  if (values.help || positionals.length !== 1) { console.log(HELP); process.exit(values.help ? 0 : 2) }
  const outcome = await importBatch(positionals[0], {
    batch: values.batch, batchName: values['batch-name'], provenance: values.provenance,
    dryRun: values['dry-run'], skipPixels: values['skip-pixels'], compareTextures: values['compare-textures'], into: values.into,
    onProgress: (done, total) => process.stderr.write(`\rrendering: ${done}/${total} designs`)
  })
  process.stderr.write('\n')
  const report = reportMarkdown(outcome)
  const reportFile = values.report ?? path.join(REPO, 'import-reports', `${values.batch ?? 'batch'}-${new Date().toISOString().replace(/[:.]/g, '-')}.md`)
  fs.mkdirSync(path.dirname(reportFile), { recursive: true })
  fs.writeFileSync(reportFile, report)
  const rejected = outcome.results.filter(r => r.status === 'rejected')
  console.log(report.split('\n').slice(2, 8).join('\n'))
  for (const r of rejected) console.log(`  rejected ${r.id ?? r.label}: ${r.errors.map(e => e.code).join(', ')}`)
  console.log(`Report: ${reportFile}`)
  if (!outcome.results.length) console.log('No design folders found (a design folder holds livery.json).')
  process.exit(rejected.length || !outcome.results.length ? 1 : 0)
}

if (import.meta.url === `file://${process.argv[1]}`) main()
