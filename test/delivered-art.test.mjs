// Delivered art stays byte-identical. Every design's SVGs must match the fingerprints in liveries/delivered-svgs.json
// (taken when the design arrived), so nothing changes the art by accident. The ONE way to change a design is a
// revision: raise "revision" in its livery.json and list the changed pictures in "revisions"; only those pictures
// are exempt, and they must really differ from the delivered ones.
//
// Explicit exemption: O32 Sweetheart revision 2 (Lewis Moten asked to "remove the middle hump from all hearts in this
// case") changed basket.svg, body.svg, canopy.svg, gore.svg, skirt.svg and underside.svg. Its other 15 pictures are
// still checked one by one.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { LIVERIES, designFolders } from '../scripts/lib/catalog-file.mjs'
import { findMergedHearts } from '../scripts/unmerge-seam-hearts.mjs'

const manifest = JSON.parse(fs.readFileSync(path.join(LIVERIES, 'delivered-svgs.json'), 'utf8')).designs
const sha = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const svgsOf = folder => fs.readdirSync(path.join(LIVERIES, folder)).filter(f => f.endsWith('.svg') && f !== 'body.clean-fix.svg').sort()
const recordOf = folder => JSON.parse(fs.readFileSync(path.join(LIVERIES, folder, 'livery.json'), 'utf8'))
const EXPECTED_REVISIONS = { O32: { revision: 2, changed: ['basket.svg', 'body.svg', 'canopy.svg', 'gore.svg', 'skirt.svg', 'underside.svg'] } }

test('every design has delivered fingerprints', () => {
  assert.deepEqual(Object.keys(manifest).sort(), designFolders().sort())
})

test('delivered SVGs are byte-identical, except the pictures a revision names', () => {
  for (const folder of designFolders()) {
    const record = recordOf(folder)
    const entry = manifest[folder]
    const changed = new Set((record.revisions ?? []).flatMap(r => r.changed))
    if (!changed.size) {
      const all = crypto.createHash('sha256').update(svgsOf(folder).map(f => `${f}:${sha(path.join(LIVERIES, folder, f))}\n`).join('')).digest('hex')
      assert.equal(all, entry.all, `${folder}: an SVG differs from the delivered art; raise "revision" and list it in "revisions" if that is intended`)
      continue
    }
    assert.ok(entry.files, `${folder}: a revised design keeps per-picture fingerprints`)
    for (const f of svgsOf(folder)) {
      const now = sha(path.join(LIVERIES, folder, f))
      if (changed.has(f)) assert.notEqual(now, entry.files[f], `${folder}/${f} is listed as changed but equals the delivered picture`)
      else assert.equal(now, entry.files[f], `${folder}/${f} is not listed in revisions but differs from the delivered picture`)
    }
  }
})

test('the revisions on record are exactly the expected ones (O32 revision 2)', () => {
  const found = {}
  for (const folder of designFolders()) {
    const r = recordOf(folder)
    if (r.revision > 1 || r.revisions) found[r.id] = { revision: r.revision, changed: r.revisions.flatMap(x => x.changed).sort() }
  }
  assert.deepEqual(found, EXPECTED_REVISIONS)
  const o32 = recordOf(designFolders().find(f => f.startsWith('O32-')))
  assert.match(o32.revisions[0].request, /remove the middle hump from all hearts/)
  assert.equal(o32.version, 2, 'version stays the format version')
})

test('O32: no heart merges with its mirror image on any picture any more', () => {
  const folder = designFolders().find(f => f.startsWith('O32-'))
  for (const f of svgsOf(folder)) {
    const { merged } = findMergedHearts(fs.readFileSync(path.join(LIVERIES, folder, f), 'utf8'), f)
    assert.equal(merged.length, 0, `${f}: ${merged.length} merged heart(s)`)
  }
})
