// The import script on a small made-up batch: good designs go in, broken ones are rejected with clear codes, existing
// IDs are never overwritten, an identical re-import is "already here", and zips work like folders.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { importBatch, reportMarkdown } from '../scripts/import.mjs'
import { LIVERIES } from '../scripts/lib/catalog-file.mjs'

function copyDesign (from, to, edit = r => r) {
  fs.mkdirSync(to, { recursive: true })
  for (const f of fs.readdirSync(from)) fs.copyFileSync(path.join(from, f), path.join(to, f))
  const file = path.join(to, 'livery.json')
  const record = JSON.parse(fs.readFileSync(file, 'utf8'))
  delete record.batch
  fs.writeFileSync(file, JSON.stringify(edit(record), null, 2))
}

function setup () {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'livery-import-test-'))
  const repo = path.join(root, 'liveries')
  fs.mkdirSync(repo)
  fs.writeFileSync(path.join(repo, 'batches.json'), '[]\n')
  copyDesign(path.join(LIVERIES, 'C01-Running-Stitch'), path.join(repo, 'C01-Running-Stitch'), r => ({ ...r, batch: 'B1' }))
  const batch = path.join(root, 'AeroWeave-Next')
  // Good: a new ID.
  copyDesign(path.join(LIVERIES, 'C02-Spearpoint'), path.join(batch, 'N01-Good-One'), r => ({ ...r, id: 'N01', name: 'Good One' }))
  // Bad: an ID that is already taken.
  copyDesign(path.join(LIVERIES, 'C03-Stair-Stitch'), path.join(batch, 'C01-Taken'), r => ({ ...r, id: 'C01', name: 'Taken' }))
  // Bad: a wrong flip on the left wing top, and an unknown field.
  copyDesign(path.join(LIVERIES, 'C04-French-Cuff'), path.join(batch, 'N02-Wrong-Flip'), r => {
    r.id = 'N02'
    r.surfaces['wing.left.top'].flipU = false
    r.extraThing = true
    return r
  })
  // Bad: a missing SVG and a shape with a fixed color.
  copyDesign(path.join(LIVERIES, 'C05-Bias-Cut'), path.join(batch, 'N03-Broken-Files'), r => ({ ...r, id: 'N03' }))
  fs.rmSync(path.join(batch, 'N03-Broken-Files', 'gore.svg'))
  const wing = path.join(batch, 'N03-Broken-Files', 'wing.svg')
  fs.writeFileSync(wing, fs.readFileSync(wing, 'utf8').replace('</svg>', '<rect x="0" y="0" width="5" height="5" fill="#00FF88"/></svg>'))
  // Odd but fine: an extra file is reported as a warning.
  fs.writeFileSync(path.join(batch, 'N01-Good-One', 'notes.txt'), 'hello')
  return { root, repo, batch }
}

test('import: accepts good designs, rejects bad ones with codes, never overwrites, reports everything', async () => {
  const { root, repo, batch } = setup()
  try {
    const outcome = await importBatch(batch, { into: repo, batch: 'B2', batchName: 'Test batch', provenance: 'Made up for a test' })
    const by = Object.fromEntries(outcome.results.map(r => [r.id, r]))
    if (process.env.DEBUG) console.error(outcome.results.map(r => [r.id, r.label, r.status, r.errors.map(e => e.code + " " + e.message).join("; ")]))
    assert.equal(by.N01.status, 'accepted')
    assert.ok(by.N01.warnings.some(w => w.code === 'W_EXTRA_FILE'))
    assert.equal(by.C01.status, 'rejected')
    assert.ok(by.C01.errors.some(e => e.code === 'E_ID_DUPLICATE'))
    assert.equal(by.N02.status, 'rejected')
    assert.ok(by.N02.errors.some(e => e.code === 'E_FLIP_EDGES' || e.code === 'E_FLIP_PAIR'))
    assert.ok(by.N02.warnings.some(w => w.code === 'W_UNKNOWN_FIELD'))
    assert.equal(by.N03.status, 'rejected')
    assert.ok(by.N03.errors.some(e => e.code === 'E_FILE_MISSING'))
    assert.ok(by.N03.errors.some(e => e.code === 'E_SVG_FIXED_COLOR'))
    // Only the good one landed; the existing C01 is untouched.
    assert.ok(fs.existsSync(path.join(repo, 'N01-Good-One', 'livery.json')))
    assert.ok(!fs.existsSync(path.join(repo, 'N01-Good-One', 'notes.txt')))
    assert.ok(!fs.existsSync(path.join(repo, 'N02-Wrong-Flip')))
    assert.equal(JSON.parse(fs.readFileSync(path.join(repo, 'C01-Running-Stitch', 'livery.json'))).name, 'Running Stitch')
    const imported = JSON.parse(fs.readFileSync(path.join(repo, 'N01-Good-One', 'livery.json')))
    assert.equal(imported.batch, 'B2')
    const catalog = JSON.parse(fs.readFileSync(path.join(repo, 'catalog.json')))
    assert.deepEqual(catalog.liveries.map(e => e.id).sort(), ['C01', 'N01'])
    assert.equal(catalog.batches.find(b => b.id === 'B2').name, 'Test batch')
    assert.equal(catalog.batches.find(b => b.id === 'B2').source, 'AvioWeave-Next', 'the family name is fixed')
    const report = reportMarkdown(outcome)
    for (const code of ['E_ID_DUPLICATE', 'E_FILE_MISSING', 'E_SVG_FIXED_COLOR', 'W_EXTRA_FILE', 'W_UNKNOWN_FIELD']) assert.match(report, new RegExp(code))
    // Importing the same folder again: N01 is "already here", nothing changes.
    const again = await importBatch(batch, { into: repo, batch: 'B2', skipPixels: true })
    assert.equal(again.results.find(r => r.id === 'N01').status, 'already here')
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('import: a zip works like a folder, and a dry run changes nothing', async () => {
  const { root, repo, batch } = setup()
  try {
    const zip = path.join(root, 'next.zip')
    execFileSync('zip', ['-qr', zip, path.basename(batch)], { cwd: root })
    const before = fs.readdirSync(repo).sort()
    const outcome = await importBatch(zip, { into: repo, batch: 'B2', dryRun: true, skipPixels: true })
    assert.equal(outcome.results.length, 4)
    assert.equal(outcome.results.filter(r => r.status === 'accepted').length, 1)
    assert.deepEqual(fs.readdirSync(repo).sort(), before)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})
