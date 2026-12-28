// The preview shapes obey the README's viewing rules for every surface of every type, using the real
// screenEdges from the catalog. If a design (or the spec) had a wrong screenEdges, a face would come out facing
// inward, upside down or mirrored, and this test would say which.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { surfaceFrames, displayPoint, paintedFaces, cross } from '../demo/shapes.js'
import { AIRCRAFT_TYPES } from '../src/types.js'

const catalog = JSON.parse(fs.readFileSync(new URL('../liveries/catalog.json', import.meta.url)))
const sub = (a, b) => a.map((c, i) => c - b[i])
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const ROTOR = { y: 1.2, z: -0.45 }

// What "outward" and "screen up" mean for a key.
function rules (key) {
  const parts = key.split('.')
  const face = parts.find(p => p === 'top' || p === 'bottom')
  const side = parts.find(p => p === 'left' || p === 'right')
  if (key.startsWith('helicopter.rotorTip')) return { kind: 'rotor', face }
  if (key === 'balloon.crown') return { kind: 'plan', face: 'top' }
  if (/^balloon\.(gore|skirt|basket)/.test(key)) return { kind: 'ring' }
  if (face) return { kind: 'plan', face }
  return { kind: 'side', side }
}

function checkFace (key, surface, instance) {
  const P = displayPoint(key, surface, instance)
  const center = P(0.5, 0.5)
  const R = sub(P(0.6, 0.5), P(0.4, 0.5))   // screen right
  const D = sub(P(0.5, 0.6), P(0.5, 0.4))   // screen down
  const n = cross(D, R)                      // toward the viewer, if the face is seen from outside
  const r = rules(key)
  if (r.kind === 'side') {
    assert.ok(r.side === 'left' ? n[0] < 0 : n[0] > 0, `${key}: should face the pilot's ${r.side}`)
    assert.ok(-D[1] > 0, `${key}: the roof should be up`)
  } else if (r.kind === 'plan') {
    assert.ok(r.face === 'top' ? n[1] > 0 : n[1] < 0, `${key}: should face ${r.face === 'top' ? 'up' : 'down'}`)
    assert.ok(D[2] > 0, `${key}: the nose should be at the top of the page (screen down = aft)`)
  } else if (r.kind === 'ring') {
    assert.ok(dot(n, [center[0], 0, center[2]]) > 0, `${key}#${instance}: should face outward`)
    assert.ok(-D[1] > 0, `${key}#${instance}: up should be up`)
  } else if (r.kind === 'rotor') {
    assert.ok(r.face === 'top' ? n[1] > 0 : n[1] < 0, `${key}#${instance}: should face ${r.face === 'top' ? 'up' : 'down'}`)
    const radial = [center[0], 0, center[2] - ROTOR.z]
    assert.ok(dot(R, radial) > 0, `${key}#${instance}: U should point outboard`)
  }
}

// The named ends of each frame mean what they say.
function checkFrame (key, frame) {
  const P = frame.point
  const along = (a, b) => sub(P(...b), P(...a))
  const ends = { s: [[0, 0.5], [1, 0.5]], t: [[0.5, 0], [0.5, 1]] }
  for (const axis of ['s', 't']) {
    const [first] = frame[`${axis}Edges`]
    const [a, b] = ends[axis]
    const d = along(a, b)
    const p0 = P(...a)
    const p1 = P(...b)
    const radius = p => key.startsWith('helicopter.rotorTip') ? Math.hypot(p[0], p[2] - ROTOR.z) : Math.abs(p[0])
    const msg = `${key}: ${axis} should run from ${frame[`${axis}Edges`].join(' to ')}`
    switch (first) {
      case 'forward': assert.ok(d[2] > 0, msg); break
      case 'upper': assert.ok(d[1] < 0, msg); break
      case 'root': case 'inboard': assert.ok(radius(p1) > radius(p0), msg); break
      case 'left': assert.ok(d[0] > 0, msg); break
      case 'leading':
        if (key.startsWith('helicopter.rotorTip')) {
          const c = P(0.5, 0.5)
          const velocity = [c[2] - ROTOR.z, 0, -c[0]]   // counterclockwise seen from above
          assert.ok(dot(d, velocity) < 0, msg)
        } else assert.ok(d[2] > 0, msg)
        break
      case 'start': break // covered by the outward test (start -> end is the viewer's left to right)
      default: assert.fail(`${key}: no rule for edge ${first}`)
    }
  }
}

for (const type of Object.keys(AIRCRAFT_TYPES)) {
  test(`${type}: every preview face is seen from outside with the README's orientation`, () => {
    for (const entry of [catalog.liveries[0], catalog.liveries.find(e => e.id === 'O45'), catalog.liveries.find(e => e.id === 'UV01')]) {
      for (const key of entry.types[type]) {
        const frames = surfaceFrames(key)
        frames.forEach((frame, i) => { checkFrame(key, frame); checkFace(key, entry.surfaces[key], i) })
      }
    }
  })
}

test('every surface of every type has a preview mesh with full UVs', () => {
  const entry = catalog.liveries[0]
  for (const type of Object.keys(AIRCRAFT_TYPES)) {
    const faces = paintedFaces(entry, type)
    assert.equal(faces.length, Object.keys(AIRCRAFT_TYPES[type].surfaces).length)
    for (const f of faces) {
      for (const mesh of f.meshes) {
        assert.ok(mesh.positions.every(Number.isFinite), `${f.key}: finite positions`)
        const us = mesh.uvs.filter((_, i) => i % 2 === 0)
        assert.ok(Math.min(...us) >= 0 && Math.max(...us) <= 1, `${f.key}: UVs inside 0..1`)
      }
    }
  }
})

test('painted lofts wrap to the top and bottom center lines: no plain strip along a painted body', async () => {
  const { surfaceFrames } = await import('../demo/shapes.js')
  for (const [left, right] of [['blimp.envelope.left', 'blimp.envelope.right'], ['blimp.gondola.left', 'blimp.gondola.right'], ['body.left', 'body.right'], ['nose.left', 'nose.right'], ['helicopter.door.left', 'helicopter.door.right'], ['helicopter.boom.left', 'helicopter.boom.right']]) {
    const [l] = surfaceFrames(left)
    const [r] = surfaceFrames(right)
    for (const s of [0.1, 0.5, 0.9]) {
      for (const t of [0, 1]) {
        // The two sides meet: the same point at the top (t = 0) and bottom (t = 1) center lines.
        const a = l.point(s, t)
        const b = r.point(s, t)
        assert.ok(a.every((c, i) => Math.abs(c - b[i]) < 1e-9), `${left} and ${right} meet at s=${s} t=${t}`)
        assert.ok(Math.abs(a[0]) < 1e-6, `${left} reaches the center line (x=${a[0]})`)
      }
    }
  }
})
