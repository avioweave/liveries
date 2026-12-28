// The preview shapes are closed solids: every solid's triangles, welded by position, share each edge with exactly
// one other triangle that runs it the other way (watertight and consistently wound), and the enclosed volume is
// positive (the winding faces outward). Tri counts stay moderate for a gallery.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { buildAircraft, weldKey } from '../demo/shapes.js'
import { AIRCRAFT_TYPES } from '../src/types.js'

const catalog = JSON.parse(fs.readFileSync(new URL('../liveries/catalog.json', import.meta.url)))
const entry = catalog.liveries.find(e => e.id === 'O37')

function checkSolid (name, meshes) {
  const ids = new Map()
  const tris = []
  const pos = []
  for (const m of meshes) {
    const local = []
    for (let i = 0; i < m.positions.length; i += 3) {
      const key = weldKey(m.positions, i)
      if (!ids.has(key)) { ids.set(key, ids.size); pos.push(m.positions.slice(i, i + 3)) }
      local.push(ids.get(key))
    }
    for (let k = 0; k < m.indices.length; k += 3) {
      const t = [local[m.indices[k]], local[m.indices[k + 1]], local[m.indices[k + 2]]]
      if (t[0] !== t[1] && t[1] !== t[2] && t[0] !== t[2]) tris.push(t)   // drop the zero-area triangles at poles
    }
  }
  const directed = new Map()
  for (const [a, b, c] of tris) for (const [p, q] of [[a, b], [b, c], [c, a]]) directed.set(`${p}>${q}`, (directed.get(`${p}>${q}`) ?? 0) + 1)
  const open = []
  for (const [edge, count] of directed) {
    const [p, q] = edge.split('>')
    if (count !== 1 || directed.get(`${q}>${p}`) !== 1) open.push(`${edge}×${count}/${directed.get(`${q}>${p}`) ?? 0} at ${pos[+p].map(n => n.toFixed(3))}`)
  }
  assert.equal(open.length, 0, `${name}: ${open.length} open or doubled edges, e.g. ${open.slice(0, 3).join('; ')}`)
  let volume = 0
  for (const [a, b, c] of tris) {
    const [p, q, r] = [pos[a], pos[b], pos[c]]
    volume += (p[0] * (q[1] * r[2] - q[2] * r[1]) - p[1] * (q[0] * r[2] - q[2] * r[0]) + p[2] * (q[0] * r[1] - q[1] * r[0])) / 6
  }
  assert.ok(volume > 0, `${name}: triangles face inward (volume ${volume})`)
  return tris.length
}

for (const type of Object.keys(AIRCRAFT_TYPES)) {
  for (const basket of type === 'balloon' ? [true, false] : [true]) {
    test(`${type}${type === 'balloon' ? (basket ? ' with basket' : ' without basket') : ''}: every solid is closed and faces outward`, () => {
      const built = buildAircraft(entry, type, { basket })
      let triangles = 0
      for (const [name, meshes] of built.solids) triangles += checkSolid(`${type} ${name}`, meshes)
      assert.ok(triangles < 40000, `${type}: ${triangles} triangles`)
      for (const meshes of built.solids.values()) for (const m of meshes) assert.equal(m.normals.length, m.positions.length)
      if (type === 'balloon') assert.equal(built.faces.some(f => f.key === 'balloon.basket'), basket)
    })
  }
}

test('smooth normals point outward on the fuselage sides', () => {
  const { faces } = buildAircraft(entry, 'airplane')
  for (const side of ['left', 'right']) {
    const m = faces.find(f => f.key === `body.${side}`).meshes[0]
    const mid = Math.floor(m.positions.length / 6) * 3
    assert.ok(Math.sign(m.normals[mid]) === (side === 'left' ? -1 : 1), `body.${side} normal x`)
  }
})
