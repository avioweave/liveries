// Preview shapes for all five aircraft types: smooth, closed solids made of lofted cross-sections.
// The gallery uses them when AvioWeave Hangar's real models are not available (or have no livery support yet).
//
// The geometry is plain data (positions, UVs, normals, triangle indices; no three.js), so the tests check it in
// Node: every solid is watertight (each edge is shared by exactly two triangles), its triangles face outward, and
// every painted face obeys the README's viewing rules.
//
// Axes: x = the pilot's right, y = up, z = backward (the nose points toward -z). Units are roughly meters.
//
// How a shape is built
//   * A body (fuselage, cabin, boom, envelope, gondola, harness) is a LOFT: a cross-section(z) swept along z.
//     A point is P(z, phi), where phi is the angle around the body: 0 at the top, pi/2 at the pilot's right.
//     Each body is cut into segments along z and four bands around (top, right, bottom, left). A side band of a
//     segment can carry a painted surface (body.left, nose.right, ...); every other cell is plain.
//   * Wings, stabilizers, fins and rotor blades are airfoil sections (thin at the leading and trailing edges)
//     swept along their span, with rounded or closed tips.
//   * Small parts (canopy, wheels, hub, propeller, pilot) are ellipsoids and tubes.
//   Painted cells and plain cells share their edge vertices exactly, so each solid closes with no gaps.
//
// Painted faces
//   Every painted face is a function P(s, t) of two physical coordinates with named ends, e.g. a wing:
//   s = root -> tip, t = leading -> trailing edge. The face's display UV (seen from outside, u to the right, v down)
//   is tied to s and t by the surface's own screenEdges from livery.json: if screenEdges[0] (the edge at screen left)
//   is the frame's first s edge, s = u, otherwise s = 1 - u; the same for v with screenEdges[2]. test/shapes.test.mjs
//   checks with 3D vectors that the result obeys the viewing rules (outside view, nose up from above and below, roof
//   up from the side, pilot's left and right), so a wrong screenEdges in a design shows up as a failed test.

import { registrationSlots } from '../src/registration.js'

const TAU = 2 * Math.PI
const lerp = (a, b, t) => a + (b - a) * t
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
const clamp01 = x => Math.max(0, Math.min(1, x))
const smooth = x => { const k = clamp01(x); return k * k * (3 - 2 * k) }
const sgnPow = (x, p) => Math.sign(x) * Math.abs(x) ** p
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const rotY = (p, angle) => [p[0] * Math.cos(angle) + p[2] * Math.sin(angle), p[1], -p[0] * Math.sin(angle) + p[2] * Math.cos(angle)]

// Sample spacings on 0..1. cosine and uniform are symmetric (the same samples read backward), which painted faces
// need because a face may be mirrored; the one-sided ones are only used on plain cells.
export const cosineSpacing = x => (1 - Math.cos(Math.PI * x)) / 2
const denseAtStart = x => 1 - Math.cos((Math.PI / 2) * x)
const denseAtEnd = x => Math.sin((Math.PI / 2) * x)

// Half-thickness of a NACA 4-digit airfoil with a closed trailing edge, as a fraction of the chord: 0 at t = 0 and 1.
const naca = (t, tau) => {
  const x = clamp01(t)
  return Math.max(0, 5 * tau * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4))
}

// 1 in the middle, falling to 0 at z0 and z1 along quarter circles of lengths l0 and l1: rounded noses and tails.
function roundEnds (z, z0, z1, l0, l1) {
  let f = 1
  if (l0 && z < z0 + l0) f *= Math.sqrt(Math.max(0, 1 - ((z0 + l0 - z) / l0) ** 2))
  if (l1 && z > z1 - l1) f *= Math.sqrt(Math.max(0, 1 - ((z - (z1 - l1)) / l1) ** 2))
  return f
}

// A teardrop profile on a = 0..1 (nose to tail), 1 at its widest: round at the nose (p) and a softer tail (q).
const teardrop = (a, p, q) => {
  const peak = p / (p + q)
  const f = x => clamp01(x) ** p * (1 - clamp01(x)) ** q
  return f(a) / f(peak)
}

// A point on a lofted body. section(z) = { cx, cy, hw, ht, hb, n }: center, half width, half heights above and
// below the center, and the superellipse exponent (2 = ellipse, larger = squarer).
const loftPoint = section => (z, phi) => {
  const s = section(z)
  const e = 2 / (s.n ?? 2)
  const c = Math.cos(phi)
  return [(s.cx ?? 0) + s.hw * sgnPow(Math.sin(phi), e), s.cy + (c >= 0 ? s.ht : s.hb) * sgnPow(c, e), z]
}

// ------------------------------------------------------------------------------------------------ meshes
// A grid mesh: positions, UVs (three.js style: v up, uv = (u, 1 - v)) and triangle indices, wound so the front
// faces the viewer when u runs right and v runs down. `hint` (a vector or p => vector) makes a plain patch face
// that way: when the grid faces the other way its columns are reversed (the same vertices, the other winding).
export function faceMesh (point, { columns = 24, rows = 6, uSpacing, vSpacing, uRange = [0, 1], offset = 0, uv = null, hint = null } = {}) {
  const us = Array.from({ length: columns + 1 }, (_, i) => (uSpacing ? uSpacing(i / columns) : i / columns))
  const vs = Array.from({ length: rows + 1 }, (_, j) => (vSpacing ? vSpacing(j / rows) : j / rows))
  const normalAt = (u, v) => {
    const e = 1e-4
    const uu = Math.min(Math.max(u, e), 1 - e)
    const vv = Math.min(Math.max(v, e), 1 - e)
    const du = sub(point(uu + e, vv), point(uu - e, vv))
    const dv = sub(point(uu, vv + e), point(uu, vv - e))
    return norm(cross(dv, du))
  }
  let flip = false
  if (hint) {
    const c = point(0.5, 0.5)
    const h = typeof hint === 'function' ? hint(c) : hint
    flip = dot(normalAt(0.5, 0.5), h) < 0
  }
  const positions = []
  const uvs = []
  for (const v of vs) {
    for (let i = 0; i <= columns; i++) {
      const u = us[flip ? columns - i : i]
      let p = point(u, v)
      if (offset) { const n = normalAt(u, v); p = p.map((c, k) => c + n[k] * offset) }
      positions.push(...p)
      uvs.push(...(uv ? uv(p, u, v) : [lerp(uRange[0], uRange[1], u), 1 - v]))
    }
  }
  const indices = []
  const w = columns + 1
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const a = j * w + i
      indices.push(a, a + w, a + 1, a + 1, a + w, a + w + 1)
    }
  }
  return { positions, uvs, indices }
}

// Vertices at the same place (within 1e-6) share one key: used to weld solids for normals and the tests.
export const weldKey = (p, i) => `${Math.round(p[i] * 1e6)},${Math.round(p[i + 1] * 1e6)},${Math.round(p[i + 2] * 1e6)}`

// Smooth normals over a whole solid, across its separate meshes; creases sharper than ~80 degrees stay sharp
// (trailing edges, the basket's corners).
export function smoothNormals (meshes, creaseCos = Math.cos((80 * Math.PI) / 180)) {
  const byKey = new Map()
  const tri = []
  for (const m of meshes) {
    const keys = []
    for (let i = 0; i < m.positions.length; i += 3) keys.push(weldKey(m.positions, i))
    m._keys = keys
    m._tri = []
    for (let k = 0; k < m.indices.length; k += 3) {
      const [a, b, c] = [m.indices[k], m.indices[k + 1], m.indices[k + 2]]
      const pa = m.positions.slice(a * 3, a * 3 + 3)
      const n = cross(sub(m.positions.slice(b * 3, b * 3 + 3), pa), sub(m.positions.slice(c * 3, c * 3 + 3), pa))
      const area = Math.hypot(...n)
      const entry = { n, unit: area > 1e-14 ? n.map(x => x / area) : null }
      m._tri.push(entry)
      tri.push(entry)
      for (const v of [a, b, c]) { const key = keys[v]; if (!byKey.has(key)) byKey.set(key, []); byKey.get(key).push(entry) }
    }
  }
  for (const m of meshes) {
    const own = Array.from({ length: m.positions.length / 3 }, () => [0, 0, 0])
    m._tri.forEach((t, k) => { for (let c = 0; c < 3; c++) { const o = own[m.indices[k * 3 + c]]; o[0] += t.n[0]; o[1] += t.n[1]; o[2] += t.n[2] } })
    m.normals = []
    own.forEach((o, v) => {
      const n0 = norm(o)
      const sum = [0, 0, 0]
      for (const t of byKey.get(m._keys[v]) ?? []) {
        if (t.unit && dot(t.unit, n0) > creaseCos) { sum[0] += t.n[0]; sum[1] += t.n[1]; sum[2] += t.n[2] }
      }
      m.normals.push(...(Math.hypot(...sum) > 1e-14 ? norm(sum) : n0))
    })
    delete m._keys
    delete m._tri
  }
}

// ------------------------------------------------------------------------------------------------ building blocks
// A model collects painted frames (key -> [frame]), plain parts and lines. Every mesh names its solid.
function newModel () {
  const m = { frames: {}, parts: [], lines: [] }
  m.frame = (key, frame) => { (m.frames[key] ??= []).push(frame) }
  m.plain = (solid, kind, point, columns, rows, hint, opts = {}) => m.parts.push({ solid, kind, mesh: faceMesh(point, { columns, rows, hint, ...opts }) })
  return m
}

const SIDE = { sEdges: ['forward', 'aft'], tEdges: ['upper', 'lower'] }
const SPAN = { sEdges: ['root', 'tip'], tEdges: ['leading', 'trailing'] }

// A lofted body: segments along z, four bands around. seg = { z0, z1, n, spacing, top, bottom, side } where top,
// bottom and side are a plain kind ('base', 'dark', 'glass') or, for side, { left, right, frame } painted keys.
// wrap: a painted side runs all the way to the top and bottom center lines (the segment's own top and bottom cells
// are left out), so the left and right pictures meet in a mirrored seam there, the way the balloon gores meet, and
// no plain strip shows. Its rows still land on the band edges, so it closes with the plain segments around it.
// Picture v is proportional to the angle around the body. top.n and bottom.n must be even.
function addLoft (m, solid, section, { segments, bands, wrap = false }) {
  const P = loftPoint(section)
  const { top, side, bottom } = bands
  const ranges = {
    top: [-top.half, top.half, top.n],
    right: [top.half, Math.PI - bottom.half, side.n],
    bottom: [Math.PI - bottom.half, Math.PI + bottom.half, bottom.n],
    left: [Math.PI + bottom.half, TAU - top.half, side.n]
  }
  // Wrapped sides: rows = half the top band, the side band, half the bottom band; x = row / rows -> angle / pi.
  const [a, b] = [top.n / 2, bottom.n / 2]
  const wrapRows = a + side.n + b
  const wrapSpacing = x => {
    const k = x * wrapRows
    const phi = k <= a ? top.half * (k / a)
      : k <= a + side.n ? top.half + (Math.PI - top.half - bottom.half) * ((k - a) / side.n)
        : Math.PI - bottom.half + bottom.half * ((k - a - side.n) / b)
    return phi / Math.PI
  }
  const radial = p => { const s = section(p[2]); return [p[0] - (s.cx ?? 0), p[1] - s.cy, 0] }
  for (const seg of segments) {
    const zAt = v => lerp(seg.z0, seg.z1, seg.spacing ? seg.spacing(v) : v)
    const wrapped = wrap && typeof seg.side !== 'string'
    for (const band of ['top', 'right', 'bottom', 'left']) {
      const what = band === 'right' || band === 'left' ? seg.side : seg[band]
      const [p0, p1, n] = ranges[band]
      if (wrapped && (band === 'top' || band === 'bottom')) continue
      if (typeof what === 'string') {
        m.plain(solid, what, (u, v) => P(zAt(v), lerp(p0, p1, u)), n, seg.n, radial)
        continue
      }
      // A painted side: s forward -> aft, t upper -> lower.
      if (wrapped) {
        m.frame(what[band], {
          ...SIDE, solid, columns: seg.n, rows: wrapRows, tSpacing: wrapSpacing, ...(what.frame ?? {}),
          point: (s, t) => P(lerp(seg.z0, seg.z1, s), band === 'right' ? Math.PI * t : TAU - Math.PI * t)
        })
        continue
      }
      m.frame(what[band], {
        ...SIDE, solid, columns: seg.n, rows: n, ...(what.frame ?? {}),
        point: (s, t) => P(lerp(seg.z0, seg.z1, s), band === 'right' ? lerp(p0, p1, t) : lerp(p1, p0, t))
      })
    }
  }
  return P
}

// A closed ellipsoid: center c, radii r.
function addEllipsoid (m, solid, kind, c, r, { around = 20, along = 12 } = {}) {
  const section = z => { const f = Math.sqrt(Math.max(0, 1 - ((z - c[2]) / r[2]) ** 2)); return { cx: c[0], cy: c[1], hw: r[0] * f, ht: r[1] * f, hb: r[1] * f } }
  const P = loftPoint(section)
  m.plain(solid, kind, (u, v) => P(lerp(c[2] - r[2], c[2] + r[2], cosineSpacing(v)), u * TAU), around, along, p => sub(p, c))
}

// A closed tube along a path of points (flat end caps).
function addTube (m, solid, kind, path, radius, { sides = 10 } = {}) {
  const K = path.length - 1
  const frames = path.map((p, k) => {
    const T = norm(sub(path[Math.min(K, k + 1)], path[Math.max(0, k - 1)]))
    const ref = Math.abs(T[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]
    const N = norm(cross(T, ref))
    return { p, N, B: cross(T, N) }
  })
  // Rows: the start cap's center, the path's rings, the end cap's center.
  const rows = K + 2
  const ring = j => (j <= 0 ? { ...frames[0], r: 0 } : j >= rows ? { ...frames[K], r: 0 } : { ...frames[j - 1], r: radius })
  const point = (u, v) => {
    const f = ring(Math.round(v * rows))
    const a = -u * TAU   // this direction winds the rings outward (cross(T, -B) = N)
    return f.p.map((c, i) => c + f.r * (Math.cos(a) * f.N[i] + Math.sin(a) * f.B[i]))
  }
  m.plain(solid, kind, point, sides, rows, null)
}

// An airfoil panel (wing, stabilizer, horizontal fin): s root -> tip, t leading -> trailing; k = 0 -> 1 runs around
// the rounded tip beyond s = 1, where the chord shrinks to a point.
function airfoilPoint (spec, side, face, s, t, k = 0) {
  const chord0 = lerp(spec.rootChord, spec.tipChord, s)
  const lead0 = spec.rootFront + spec.sweep * s
  const q = Math.cos((k * Math.PI) / 2)
  const chord = chord0 * q
  const z = lead0 + chord0 * 0.3 * (1 - q) + chord * t
  const half = chord * naca(t, lerp(spec.tau[0], spec.tau[1], s))
  const camber = chord * (spec.camber ?? 0) * Math.sin(Math.PI * t)
  const rootX = typeof spec.rootX === 'function' ? spec.rootX(z) : spec.rootX
  const x = k > 0 ? spec.tipX + spec.tipRound * Math.sin((k * Math.PI) / 2) : lerp(rootX, spec.tipX, s)
  const y = spec.y + (spec.dihedral ?? 0) * x / (spec.tipX + spec.tipRound)
  return [side * x, y + camber + (face === 'top' ? half : -half), z]
}

// The painted top and bottom of a panel plus its plain rounded tip and root rib.
function addPanel (m, solid, spec, side, keys, { columns = 20, rows = 12 } = {}) {
  for (const face of ['top', 'bottom']) {
    m.frame(keys[face], { ...SPAN, solid, columns, rows, tSpacing: cosineSpacing, point: (s, t) => airfoilPoint(spec, side, face, s, t) })
    m.plain(solid, 'base', (u, v) => airfoilPoint(spec, side, face, 1, v, u), 6, rows, [0, face === 'top' ? 1 : -1, 0], { vSpacing: cosineSpacing })
  }
  m.plain(solid, 'base', (u, v) => mix3(airfoilPoint(spec, side, 'top', 0, u), airfoilPoint(spec, side, 'bottom', 0, u), v), rows, 1, [-side, 0, 0], { uSpacing: cosineSpacing })
}

// A vertical fin: s forward -> aft (the chord), t upper (tip) -> lower (root, buried in the body at rootY(z)).
const finPoint = (f, side, rootY) => (s, t) => {
  const z = lerp(lerp(f.tipBack - f.tipChord, f.tipBack, s), lerp(f.rootFront, f.rootFront + f.rootChord, s), t)
  const chord = lerp(f.tipChord, f.rootChord, t)
  return [side * chord * naca(s, f.tau), lerp(f.tipY, rootY(z), t), z]
}
function addFin (m, solid, f, rootY, keys) {
  const L = finPoint(f, -1, rootY)
  const R = finPoint(f, 1, rootY)
  m.frame(keys.left, { ...SIDE, solid, columns: 14, rows: 10, sSpacing: cosineSpacing, point: L })
  m.frame(keys.right, { ...SIDE, solid, columns: 14, rows: 10, sSpacing: cosineSpacing, point: R })
  m.plain(solid, 'base', (u, v) => mix3(L(v, 0), R(v, 0), u), 1, 14, [0, 1, 0], { vSpacing: cosineSpacing })
  m.plain(solid, 'base', (u, v) => mix3(L(v, 1), R(v, 1), u), 1, 14, [0, -1, 0], { vSpacing: cosineSpacing })
}

// ------------------------------------------------------------------------------------------------ airplane
const PLANE = {
  z0: -2.45, spinnerBack: -2.2, noseBack: -0.6, bodyBack: 3.55, z1: 3.8,
  wing: { rootFront: -0.5, rootChord: 1.5, tipChord: 0.8, sweep: 0.2, rootX: 0.3, tipX: 4.4, tipRound: 0.3, y: -0.22, dihedral: 0.25, tau: [0.14, 0.1], camber: 0.025 },
  stab: { rootFront: 2.86, rootChord: 0.62, tipChord: 0.4, sweep: 0.12, rootX: z => planeSection(z).hw * 0.5, tipX: 1.5, tipRound: 0.14, y: 0.25, tau: [0.1, 0.09] },
  fin: { rootFront: 2.4, rootChord: 1.15, tipChord: 0.55, tipBack: 3.78, tipY: 1.55, tau: 0.11 }
}
export function planeSection (z) {
  const P = PLANE
  let hw = 0.46
  let ht = 0.46
  let hb = 0.44
  let cy = 0
  if (z < -1.0) {
    const e = Math.sin((clamp01((z - P.spinnerBack) / (-1.0 - P.spinnerBack)) * Math.PI) / 2)
    hw = lerp(0.23, 0.46, e); ht = lerp(0.23, 0.46, e); hb = lerp(0.23, 0.44, e)
  } else if (z > 1.4) {
    const k = smooth((z - 1.4) / (P.bodyBack - 1.4))
    hw = lerp(0.46, 0.1, k); ht = lerp(0.46, 0.1, k); hb = lerp(0.44, 0.1, k); cy = lerp(0, 0.27, k)
  }
  const f = roundEnds(z, P.z0, P.z1, P.spinnerBack - P.z0, P.z1 - P.bodyBack)
  return { cy, hw: hw * f, ht: ht * f, hb: hb * f, n: 2.4 }
}

function buildAirplane () {
  const m = newModel()
  const P = PLANE
  addLoft(m, 'fuselage', planeSection, {
    wrap: true,
    bands: { top: { half: 0.16 * Math.PI, n: 6 }, side: { n: 16 }, bottom: { half: 0.16 * Math.PI, n: 6 } },
    segments: [
      { z0: P.z0, z1: P.spinnerBack, n: 6, spacing: denseAtStart, top: 'dark', bottom: 'dark', side: 'dark' },
      { z0: P.spinnerBack, z1: P.noseBack, n: 12, top: 'base', bottom: 'base', side: { left: 'nose.left', right: 'nose.right' } },
      { z0: P.noseBack, z1: P.bodyBack, n: 32, top: 'base', bottom: 'base', side: { left: 'body.left', right: 'body.right' } },
      { z0: P.bodyBack, z1: P.z1, n: 5, spacing: denseAtEnd, top: 'base', bottom: 'base', side: 'base' }
    ]
  })
  for (const [side, name] of [[-1, 'left'], [1, 'right']]) {
    addPanel(m, `wing.${name}`, P.wing, side, { top: `wing.${name}.top`, bottom: `wing.${name}.bottom` })
    addPanel(m, `stab.${name}`, P.stab, side, { top: `horizontalStabilizer.${name}.top`, bottom: `horizontalStabilizer.${name}.bottom` }, { columns: 10, rows: 10 })
  }
  addFin(m, 'fin', P.fin, z => { const s = planeSection(z); return s.cy + s.ht * 0.4 }, { left: 'fin.left', right: 'fin.right' })
  addEllipsoid(m, 'canopy', 'glass', [0, 0.36, -0.75], [0.34, 0.3, 0.8])
  addEllipsoid(m, 'propeller', 'dark', [0, 0, -2.48], [0.08, 1.05, 0.03], { around: 12, along: 6 })
  // Fixed landing gear: two main wheels under the wings and a nose wheel.
  for (const side of [-1, 1]) {
    addTube(m, `gear.${side}`, 'dark', [[side * 0.95, -0.2, 0.1], [side * 1.05, -0.8, 0.1]], 0.04, { sides: 8 })
    addEllipsoid(m, `wheel.${side}`, 'dark', [side * 1.05, -0.85, 0.1], [0.07, 0.19, 0.19], { around: 16, along: 8 })
  }
  addTube(m, 'gear.nose', 'dark', [[0, -0.3, -1.8], [0, -0.8, -1.85]], 0.035, { sides: 8 })
  addEllipsoid(m, 'wheel.nose', 'dark', [0, -0.85, -1.85], [0.06, 0.15, 0.15], { around: 16, along: 8 })
  return m
}

// ------------------------------------------------------------------------------------------------ helicopter
const HELI = {
  cabin: { z0: -1.9, z1: 1.0, hw: 0.74, cy: 0.135, h: 0.685, glassBack: -1.25, paintBack: 0.6 },
  boom: { z0: 0.25, z1: 4.35, paintFront: 0.6, paintBack: 4.12 },
  fin: { rootFront: 3.55, rootChord: 0.75, tipChord: 0.45, tipBack: 4.35, tipY: 1.55, tau: 0.12 },
  rotor: { y: 1.2, z: -0.45, hub: 0.18, tipStart: 2.45, tip: 3.65, chord: 0.3, blades: 3 }
}
export function heliCabinSection (z) {
  const c = HELI.cabin
  const a = (z - c.z0) / (c.z1 - c.z0)
  const f = teardrop(a, 0.5, 0.8)
  return { cy: c.cy - 0.18 * (1 - clamp01(a)) ** 4, hw: c.hw * f, ht: c.h * f, hb: c.h * 0.92 * f, n: 2.3 }
}
export function heliBoomSection (z) {
  const b = HELI.boom
  const k = clamp01((z - b.z0) / (b.z1 - b.z0))
  const f = roundEnds(z, b.z0, b.z1, 0.15, 0.22)
  return { cy: lerp(0.3, 0.55, k), hw: lerp(0.22, 0.08, k) * f, ht: lerp(0.2, 0.085, k) * f, hb: lerp(0.2, 0.085, k) * f, n: 2.2 }
}
// A rotor blade point: blade i, radius r, t leading -> trailing. The rotor turns counterclockwise seen from above,
// so a blade pointing at +x moves toward -z: its leading edge is on the -z side.
function bladePoint (i, face, r, t) {
  const R = HELI.rotor
  const half = R.chord * naca(t, 0.12) * (face === 'top' ? 1 : -1)
  const p = rotY([r, 0, lerp(-R.chord / 2, R.chord / 2, t)], (TAU * i) / R.blades + 0.35)
  return [p[0], R.y + half, R.z + p[2]]
}

function buildHelicopter () {
  const m = newModel()
  const c = HELI.cabin
  // The cabin's painted length is split where the door goes (U 0.28 to 0.78 of the cabin picture).
  const zAt = s => lerp(c.glassBack, c.paintBack, s)
  const cabin = (s0, s1) => ({ left: 'helicopter.cabin.left', right: 'helicopter.cabin.right', frame: { sRange: [s0, s1] } })
  addLoft(m, 'cabin', heliCabinSection, {
    wrap: true,
    bands: { top: { half: 0.14 * Math.PI, n: 6 }, side: { n: 16 }, bottom: { half: 0.2 * Math.PI, n: 6 } },
    segments: [
      { z0: c.z0, z1: c.glassBack, n: 8, spacing: denseAtStart, top: 'glass', bottom: 'base', side: 'glass' },
      { z0: zAt(0), z1: zAt(0.28), n: 6, top: 'base', bottom: 'base', side: cabin(0, 0.28) },
      { z0: zAt(0.28), z1: zAt(0.78), n: 12, top: 'base', bottom: 'base', side: { left: 'helicopter.door.left', right: 'helicopter.door.right' } },
      { z0: zAt(0.78), z1: zAt(1), n: 6, top: 'base', bottom: 'base', side: cabin(0.78, 1) },
      { z0: c.paintBack, z1: c.z1, n: 6, spacing: denseAtEnd, top: 'base', bottom: 'base', side: 'base' }
    ]
  })
  const b = HELI.boom
  addLoft(m, 'boom', heliBoomSection, {
    wrap: true,
    bands: { top: { half: 0.12 * Math.PI, n: 4 }, side: { n: 10 }, bottom: { half: 0.12 * Math.PI, n: 4 } },
    segments: [
      { z0: b.z0, z1: b.paintFront, n: 4, spacing: denseAtStart, top: 'base', bottom: 'base', side: 'base' },
      { z0: b.paintFront, z1: b.paintBack, n: 28, top: 'base', bottom: 'base', side: { left: 'helicopter.boom.left', right: 'helicopter.boom.right' } },
      { z0: b.paintBack, z1: b.z1, n: 5, spacing: denseAtEnd, top: 'base', bottom: 'base', side: 'base' }
    ]
  })
  addFin(m, 'fin', HELI.fin, z => heliBoomSection(z).cy, { left: 'helicopter.fin.left', right: 'helicopter.fin.right' })
  // Rotor: hub, mast, and blades; each blade's outer band carries the rotorTip picture.
  const R = HELI.rotor
  addTube(m, 'mast', 'dark', [[0, 0.6, R.z], [0, R.y, R.z]], 0.06)
  addEllipsoid(m, 'hub', 'dark', [0, R.y, R.z], [0.22, 0.09, 0.22], { around: 16, along: 8 })
  for (let i = 0; i < R.blades; i++) {
    const solid = `blade.${i}`
    const radial = p => [p[0], 0, p[2] - R.z]
    for (const face of ['top', 'bottom']) {
      m.frame(`helicopter.rotorTip.${face}`, { sEdges: ['inboard', 'tip'], tEdges: ['leading', 'trailing'], solid, columns: 8, rows: 10, tSpacing: cosineSpacing, point: (s, t) => bladePoint(i, face, lerp(R.tipStart, R.tip, s), t) })
      m.plain(solid, 'dark', (u, v) => bladePoint(i, face, lerp(R.hub, R.tipStart, u), v), 8, 10, [0, face === 'top' ? 1 : -1, 0], { vSpacing: cosineSpacing })
    }
    m.plain(solid, 'base', (u, v) => mix3(bladePoint(i, 'top', R.tip, u), bladePoint(i, 'bottom', R.tip, u), v), 10, 1, radial, { uSpacing: cosineSpacing })
    m.plain(solid, 'dark', (u, v) => mix3(bladePoint(i, 'top', R.hub, u), bladePoint(i, 'bottom', R.hub, u), v), 10, 1, p => radial(p).map(x => -x), { uSpacing: cosineSpacing })
  }
  // Skids and their struts.
  for (const side of [-1, 1]) {
    const skid = Array.from({ length: 13 }, (_, k) => { const a = k / 12; return [side * 0.7, -0.98 + (a < 0.15 ? 0.22 * ((0.15 - a) / 0.15) ** 2 : 0), lerp(-1.45, 0.75, a)] })
    addTube(m, `skid.${side}`, 'dark', skid, 0.045)
    for (const z of [-0.85, 0.25]) addTube(m, `strut.${side}.${z}`, 'dark', [[side * 0.7, -0.98, z], [side * 0.36, -0.42, z]], 0.035, { sides: 8 })
  }
  // Tail rotor on the right of the fin.
  const tail = [0.16, 0.95, 4.12]
  addEllipsoid(m, 'tailRotor.a', 'dark', tail, [0.02, 0.48, 0.05], { around: 10, along: 6 })
  addEllipsoid(m, 'tailRotor.b', 'dark', tail, [0.02, 0.05, 0.48], { around: 10, along: 8 })
  return m
}

// ------------------------------------------------------------------------------------------------ paraglider
const PARA = { radius: 4.2, sweepAngle: 1.1, top: 7.0, rootChord: 2.1, tipChord: 0.9, tau: 0.09, cells: 32 }
// The canopy: a = 0 -> 1 from the pilot's left tip to the right tip along an arc whose tips curl down; t leading ->
// trailing; the cells bulge between their ribs. Thickness falls to 0 at the tips, so the canopy closes there.
function canopyPoint (a, t, face) {
  const k = 2 * a - 1
  const angle = k * PARA.sweepAngle
  const center = [PARA.radius * Math.sin(angle), PARA.top - PARA.radius * (1 - Math.cos(angle)), 0]
  const out = [Math.sin(angle), Math.cos(angle), 0]
  const chord = lerp(PARA.rootChord, PARA.tipChord, Math.abs(k) ** 1.6)
  const z = lerp(-chord * 0.45, chord * 0.55, t) + 0.35 * k * k
  const cell = 0.8 + 0.2 * Math.abs(Math.sin(Math.PI * PARA.cells * a)) ** 0.5
  const half = chord * naca(t, PARA.tau) * (1 - k ** 6) * cell
  const camber = chord * 0.04 * Math.sin(Math.PI * t)
  const d = camber + (face === 'top' ? half : -half)
  return [center[0] + out[0] * d, center[1] + out[1] * d, z]
}
const HARNESS = { z0: -0.4, z1: 0.5, paint0: -0.3, paint1: 0.42, hw: 0.27, bottom: -0.15 }
function harnessSection (z) {
  const h = HARNESS
  const top = lerp(0.12, 0.8, smooth((z - h.z0) / (h.z1 - h.z0)))
  const f = roundEnds(z, h.z0, h.z1, 0.1, 0.08)
  return { cy: (top + h.bottom) / 2, hw: h.hw * f, ht: ((top - h.bottom) / 2) * f, hb: ((top - h.bottom) / 2) * f, n: 2.6 }
}

function buildParaglider () {
  const m = newModel()
  for (const face of ['top', 'bottom']) {
    const key = face === 'top' ? 'canopy' : 'canopy'
    m.frame(`paraglider.${key}.${face}`, { sEdges: ['left', 'right'], tEdges: ['leading', 'trailing'], solid: 'canopy', columns: 64, rows: 12, tSpacing: cosineSpacing, sRange: [0.25, 0.75], point: (s, t) => canopyPoint(lerp(0.25, 0.75, s), t, face) })
    for (const [side, name] of [[-1, 'left'], [1, 'right']]) {
      m.frame(`paraglider.wingtip.${name}.${face}`, { sEdges: ['inboard', 'tip'], tEdges: ['leading', 'trailing'], solid: 'canopy', columns: 32, rows: 12, tSpacing: cosineSpacing, point: (s, t) => canopyPoint(side > 0 ? lerp(0.75, 1, s) : lerp(0.25, 0, s), t, face) })
    }
  }
  // The harness (painted sides) and a seated pilot.
  const h = HARNESS
  addLoft(m, 'harness', harnessSection, {
    bands: { top: { half: 0.18 * Math.PI, n: 4 }, side: { n: 12 }, bottom: { half: 0.18 * Math.PI, n: 4 } },
    segments: [
      { z0: h.z0, z1: h.paint0, n: 4, spacing: denseAtStart, top: 'dark', bottom: 'dark', side: 'dark' },
      { z0: h.paint0, z1: h.paint1, n: 10, top: 'dark', bottom: 'dark', side: { left: 'paraglider.harness.left', right: 'paraglider.harness.right' } },
      { z0: h.paint1, z1: h.z1, n: 4, spacing: denseAtEnd, top: 'dark', bottom: 'dark', side: 'dark' }
    ]
  })
  addEllipsoid(m, 'torso', 'dark', [0, 0.85, 0.12], [0.22, 0.42, 0.16], { around: 16, along: 10 })
  addEllipsoid(m, 'helmet', 'base', [0, 1.42, 0.08], [0.15, 0.16, 0.17], { around: 16, along: 10 })
  for (const side of [-1, 1]) {
    addTube(m, `leg.${side}`, 'dark', [[side * 0.12, 0.12, -0.15], [side * 0.14, 0.14, -0.62], [side * 0.14, -0.3, -0.72]], 0.075, { sides: 10 })
    addTube(m, `arm.${side}`, 'dark', [[side * 0.22, 1.12, 0.12], [side * 0.3, 1.25, 0.02], [side * 0.32, 1.62, 0.05]], 0.05, { sides: 8 })
  }
  // Lines: from the two carabiners at the pilot's shoulders up to the canopy's lower surface.
  for (const side of [-1, 1]) {
    const carabiner = [side * 0.3, 1.2, 0.08]
    for (let i = 0; i <= 8; i++) {
      const a = side < 0 ? i / 16 : 1 - i / 16
      for (const t of [0.12, 0.45, 0.8]) m.lines.push([carabiner, canopyPoint(a, t, 'bottom')])
    }
  }
  return m
}

// ------------------------------------------------------------------------------------------------ balloon
const BALLOON = { gores: 12, goreColumns: 6, crownY: 7.2, mouthY: 1.9, crownRadius: 0.55, maxRadius: 2.7, mouthRadius: 0.62, skirtBottom: 1.25, skirtRadius: 0.5, wall: 0.03, basket: { top: 0.75, bottom: 0, half: 0.48, wall: 0.05, floor: 0.12 } }
export function envelopeRadius (a) {
  // a = 0 at the crown, 1 at the mouth.
  const B = BALLOON
  const bulge = Math.sin(Math.PI * Math.min(1, 0.08 + 0.92 * a) ** 0.85)
  return lerp(lerp(B.crownRadius, B.mouthRadius, a), B.maxRadius, bulge)
}
const angleXZ = (r, angle, y) => [r * Math.sin(angle), y, r * Math.cos(angle)]
// Gore i: s start -> end (to the viewer's right from outside), t upper (crown) -> lower (mouth).
const gore = i => (s, t) => {
  const angle = ((i + s) / BALLOON.gores) * TAU
  const r = t < 0.05 ? lerp(BALLOON.crownRadius, envelopeRadius(0.05), t / 0.05) : envelopeRadius(t)
  return angleXZ(r, angle, lerp(BALLOON.crownY, BALLOON.mouthY, t))
}
const skirt = () => (s, t) => angleXZ(lerp(BALLOON.mouthRadius, BALLOON.skirtRadius, t), s * TAU, lerp(BALLOON.mouthY, BALLOON.skirtBottom, t))
// Basket face f (0..3, starting with the face toward +z): s start -> end, t upper -> lower.
const basketFace = (f, half = BALLOON.basket.half) => (s, t) => {
  const b = BALLOON.basket
  return rotY([lerp(-half, half, s), lerp(b.top, b.bottom, t), half], (f * Math.PI) / 2)
}
// The crown seen from above: s pilot's left -> right (x), t forward -> aft (z), a dome over a disk. The frame's
// point (used by the tests) is the square picture pulled onto the disk; the mesh itself is a polar grid whose rim
// meets the gores, and its UVs are the plain top projection.
const crownHeight = d2 => BALLOON.crownY + 0.06 * (1 - d2)
const crown = () => (s, t) => {
  let x = lerp(-1, 1, s)
  let z = lerp(-1, 1, t)
  const d = Math.hypot(x, z)
  if (d > 1) { x /= d; z /= d }
  const r = BALLOON.crownRadius
  return [x * r, crownHeight(x * x + z * z), z * r]
}
function crownMesh (toPhysical) {
  const B = BALLOON
  const columns = B.gores * B.goreColumns
  return faceMesh((u, v) => angleXZ(v * B.crownRadius, u * TAU, crownHeight(v * v)), {
    columns, rows: 8, hint: [0, 1, 0],
    uv: p => { const [u, v] = toPhysical((p[0] / B.crownRadius + 1) / 2, (p[2] / B.crownRadius + 1) / 2); return [u, 1 - v] }
  })
}

function buildBalloon ({ basket = true } = {}) {
  const m = newModel()
  const B = BALLOON
  const around = B.gores * B.goreColumns
  const RING = { sEdges: ['start', 'end'], tEdges: ['upper', 'lower'] }
  for (let i = 0; i < B.gores; i++) m.frame('balloon.gore', { ...RING, solid: 'envelope', point: gore(i), columns: B.goreColumns, rows: 32 })
  m.frame('balloon.crown', { sEdges: ['left', 'right'], tEdges: ['forward', 'aft'], solid: 'envelope', point: crown(), mesh: crownMesh })
  m.frame('balloon.skirt', { ...RING, solid: 'envelope', point: skirt(), columns: around, rows: 4 })
  // The skirt is a thin wall: a rim at its bottom, its inside back up to the mouth, and a dark disk inside the mouth.
  const inner = B.wall
  m.plain('envelope', 'dark', (u, v) => angleXZ(lerp(B.skirtRadius, B.skirtRadius - inner, v), u * TAU, B.skirtBottom), around, 1, [0, -1, 0])
  m.plain('envelope', 'dark', (u, v) => angleXZ(lerp(B.skirtRadius, B.mouthRadius, v) - inner, u * TAU, lerp(B.skirtBottom, B.mouthY, v)), around, 4, p => [-p[0], 0, -p[2]])
  m.plain('envelope', 'dark', (u, v) => angleXZ((B.mouthRadius - inner) * (1 - v), u * TAU, B.mouthY + 0.35 * v * (2 - v)), around, 4, [0, -1, 0])
  if (basket) {
    const b = B.basket
    for (let f = 0; f < 4; f++) m.frame('balloon.basket', { ...RING, solid: 'basket', point: basketFace(f), columns: 4, rows: 3 })
    const hi = b.half - b.wall
    const floorIn = b.bottom + b.floor
    for (let f = 0; f < 4; f++) {
      const outer = basketFace(f)
      const innerFace = basketFace(f, hi)
      m.plain('basket', 'base', (u, v) => mix3(outer(u, 0), innerFace(u, 0), v), 4, 1, [0, 1, 0])
      m.plain('basket', 'dark', (u, v) => { const p = innerFace(u, 0); return [p[0], lerp(b.top, floorIn, v), p[2]] }, 4, 3, p => [-p[0], 0, -p[2]])
    }
    m.plain('basket', 'dark', (u, v) => [lerp(-hi, hi, u), floorIn, lerp(-hi, hi, v)], 4, 4, [0, 1, 0])
    m.plain('basket', 'base', (u, v) => [lerp(-b.half, b.half, u), b.bottom, lerp(-b.half, b.half, v)], 4, 4, [0, -1, 0])
    addTube(m, 'burner', 'dark', [[0, 0.98, 0], [0, 1.16, 0]], 0.13, { sides: 12 })
    for (let i = 0; i < 4; i++) {
      const a = (i + 0.5) * Math.PI / 2
      const corner = [Math.sin(a) * b.half * Math.SQRT2, b.top, Math.cos(a) * b.half * Math.SQRT2]
      m.lines.push([corner, [0, 1.07, 0].map((c, k) => c + (corner[k] - c) * (k === 1 ? 0 : 0.3))])
      m.lines.push([[Math.sin(a) * 0.15, 1.07, Math.cos(a) * 0.15], angleXZ(B.skirtRadius, a, B.skirtBottom)])
    }
  }
  return m
}

// ------------------------------------------------------------------------------------------------ blimp
const BLIMP = {
  length: 6.2, radius: 1.75,
  gondola: { z0: -1.7, z1: 1.1, paint0: -1.3, paint1: 0.85, cy: -1.86, hw: 0.46, h: 0.3 },
  fin: { rootFront: 3.7, rootChord: 1.7, tipChord: 1.0, tipBack: 5.7, tipY: 3.0, tau: 0.08 },
  hfin: { rootFront: 3.7, rootChord: 1.7, tipChord: 1.0, sweep: 0.6, rootX: z => blimpRadius(z) * 0.85, tipX: 2.75, tipRound: 0.25, y: 0, tau: [0.09, 0.07] }
}
export const blimpRadius = z => BLIMP.radius * teardrop((z + BLIMP.length) / (2 * BLIMP.length), 0.5, 0.65)
function gondolaSection (z) {
  const g = BLIMP.gondola
  const f = roundEnds(z, g.z0, g.z1, 0.45, 0.3)
  return { cy: g.cy, hw: g.hw * f, ht: g.h * f, hb: g.h * f, n: 3 }
}

function buildBlimp () {
  const m = newModel()
  const L = BLIMP.length
  addLoft(m, 'envelope', z => { const r = blimpRadius(z); return { cy: 0, hw: r, ht: r, hb: r } }, {
    wrap: true,
    bands: { top: { half: 0.06 * Math.PI, n: 2 }, side: { n: 20 }, bottom: { half: 0.06 * Math.PI, n: 2 } },
    segments: [
      { z0: -L, z1: -0.965 * L, n: 6, spacing: denseAtStart, top: 'base', bottom: 'base', side: 'base' },
      { z0: -0.965 * L, z1: 0.965 * L, n: 48, top: 'base', bottom: 'base', side: { left: 'blimp.envelope.left', right: 'blimp.envelope.right' } },
      { z0: 0.965 * L, z1: L, n: 6, spacing: denseAtEnd, top: 'base', bottom: 'base', side: 'base' }
    ]
  })
  const g = BLIMP.gondola
  addLoft(m, 'gondola', gondolaSection, {
    wrap: true,
    bands: { top: { half: 0.2 * Math.PI, n: 4 }, side: { n: 10 }, bottom: { half: 0.2 * Math.PI, n: 4 } },
    segments: [
      { z0: g.z0, z1: g.paint0, n: 6, spacing: denseAtStart, top: 'base', bottom: 'dark', side: 'glass' },
      { z0: g.paint0, z1: g.paint1, n: 16, top: 'base', bottom: 'base', side: { left: 'blimp.gondola.left', right: 'blimp.gondola.right' } },
      { z0: g.paint1, z1: g.z1, n: 4, spacing: denseAtEnd, top: 'base', bottom: 'base', side: 'base' }
    ]
  })
  addFin(m, 'fin', BLIMP.fin, z => blimpRadius(z) * 0.8, { left: 'blimp.fin.left', right: 'blimp.fin.right' })
  for (const [side, name] of [[-1, 'left'], [1, 'right']]) {
    addPanel(m, `hfin.${name}`, BLIMP.hfin, side, { top: `blimp.horizontalFin.${name}.top`, bottom: `blimp.horizontalFin.${name}.bottom` }, { columns: 10, rows: 10 })
  }
  return m
}

// ------------------------------------------------------------------------------------------------ models and faces
const BUILDERS = { airplane: buildAirplane, helicopter: buildHelicopter, paraglider: buildParaglider, balloon: buildBalloon, blimp: buildBlimp }
const cache = new Map()
function modelFor (type, options = {}) {
  const key = `${type}:${options.basket !== false}`
  if (!cache.has(key)) cache.set(key, BUILDERS[type](options))
  return cache.get(key)
}
const typeOfKey = key => {
  const first = key.split('.')[0]
  return BUILDERS[first] ? first : 'airplane'
}

// Every surface key -> its frames: point(s, t), the names of the s and t ends, and mesh settings. A frame may
// cover only part of its picture (sRange), and some surfaces have several frames (gores, rotor blades, basket).
export function surfaceFrames (key) {
  const frames = modelFor(typeOfKey(key)).frames[key]
  if (!frames) throw new RangeError(`No preview shape for surface ${key}`)
  return frames
}

// Display (u, v) -> physical (s, t), read from a surface's screenEdges. (It is its own inverse.)
export function displayToPhysical (surface, frame) {
  const [l, r, t, b] = surface.screenEdges
  const uForward = l === frame.sEdges[0] && r === frame.sEdges[1]
  const uBackward = l === frame.sEdges[1] && r === frame.sEdges[0]
  const vForward = t === frame.tEdges[0] && b === frame.tEdges[1]
  const vBackward = t === frame.tEdges[1] && b === frame.tEdges[0]
  if (!(uForward || uBackward) || !(vForward || vBackward)) throw new RangeError(`screenEdges ${surface.screenEdges} do not fit a ${frame.sEdges}/${frame.tEdges} face`)
  return (u, v) => [uForward ? u : 1 - u, vForward ? v : 1 - v]
}

function frameMesh (surface, frame) {
  const toPhysical = displayToPhysical(surface, frame)
  if (frame.mesh) return frame.mesh(toPhysical)
  const [s0, s1] = frame.sRange ?? [0, 1]
  const uForward = toPhysical(0, 0)[0] === 0
  return faceMesh((u, v) => frame.point(...toPhysical(u, v)), {
    columns: frame.columns ?? 16, rows: frame.rows ?? 8, uSpacing: frame.sSpacing, vSpacing: frame.tSpacing,
    uRange: uForward ? [s0, s1] : [1 - s1, 1 - s0]
  })
}

// The whole preview aircraft for one design: painted faces, plain parts and lines, with smooth normals computed
// per solid. options.basket = false leaves the balloon's basket off (games often bring their own).
export function buildAircraft (entry, type, options = {}) {
  const model = modelFor(type, options)
  const keys = (entry.types?.[type] ?? Object.keys(model.frames)).filter(key => model.frames[key])
  const faces = keys.map(key => {
    const surface = entry.surfaces[key]
    const frames = model.frames[key]
    return { key, asset: surface.asset, surface, frames, meshes: frames.map(frame => frameMesh(surface, frame)), solids: frames.map(f => f.solid) }
  })
  const parts = model.parts.map(p => ({ ...p, mesh: { ...p.mesh } }))
  const solids = new Map()
  const add = (solid, mesh) => { if (!solids.has(solid)) solids.set(solid, []); solids.get(solid).push(mesh) }
  for (const f of faces) f.meshes.forEach((mesh, i) => add(f.solids[i], mesh))
  for (const p of parts) add(p.solid, p.mesh)
  for (const meshes of solids.values()) smoothNormals(meshes)
  return { faces, parts, lines: model.lines, solids }
}

// Every painted face of a type for one design: [{ key, asset, surface, frames, meshes }].
export const paintedFaces = (entry, type, options) => buildAircraft(entry, type, options).faces

// The 3D point of a face at display (u, v) (the first instance), for tests and registration decals.
export function displayPoint (key, surface, instance = 0) {
  const frame = surfaceFrames(key)[instance]
  const toPhysical = displayToPhysical(surface, frame)
  const [s0, s1] = frame.sRange ?? [0, 1]
  return (u, v) => { const [s, t] = toPhysical(u, v); return frame.point((s - s0) / (s1 - s0), t) }
}

// Where the registration goes on each body side (airplane only): the bodyID box mapped onto the body face.
export function registrationQuads (entry) {
  if (!entry.types?.airplane && !entry.surfaces?.['body.left']) return []
  const { slots } = registrationSlots(entry)
  return ['left', 'right'].map(side => {
    const box = slots[`body.${side}`]?.rect
    if (!box) return null
    const point = displayPoint(`body.${side}`, entry.surfaces[`body.${side}`])
    const [u0, v0, u1, v1] = box
    return { side, box, point: (u, v) => point(lerp(u0, u1, u), lerp(v0, v1, v)) }
  }).filter(Boolean)
}

// A good camera distance and target per type.
export const FRAMING = {
  airplane: { target: [0, 0.1, 0.6], distance: 15 },
  helicopter: { target: [0, 0.4, 0.9], distance: 14 },
  paraglider: { target: [0, 3.6, 0], distance: 17 },
  balloon: { target: [0, 3.8, 0], distance: 16 },
  blimp: { target: [0, -0.2, 0], distance: 20 }
}
