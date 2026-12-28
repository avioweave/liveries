#!/usr/bin/env node
// Finds hearts that merge with their own mirror image at a fold (a "three-humped heart") and replaces each merged
// pair with one proper heart standing upright on the fold. Written for design revision O32 Sweetheart r2, where
// Lewis asked to "remove the middle hump from all hearts".
//
// How the pictures are built: many surfaces draw one tile of hearts twice, once as is and once mirrored, each copy
// clipped to its half of the picture. A heart that crosses the fold is cut there, and its mirrored copy supplies the
// other side: the left lobe plus its mirror makes a heart with three humps. Repeating pictures (gore, skirt, basket)
// also meet their neighbor at x = 0 / 100, which is a fold too.
//
// What this does, per picture:
//   1. Works out every heart's final position: the transforms down the tree and the clip rectangles it sits in.
//   2. Pairs hearts that cross a fold from opposite sides with overlapping heights (the merged pairs). Folds outside
//      the picture are ignored.
//   3. Deletes both halves of each pair and draws one upright heart centered on the fold, at the pair's height and
//      size, outside the clips (right after the copies, so later shapes such as the registration panel stay on top).
//
//   node scripts/unmerge-seam-hearts.mjs <folder> [--write]     (without --write it only reports)
import fs from 'node:fs'
import path from 'node:path'
import { LIVERIES } from './lib/catalog-file.mjs'

export const HEART_D = 'M0 9C-21 -5 -6 -16 0 -6C6 -16 21 -5 0 9Z'
const REPEATING = new Set(['gore.svg', 'skirt.svg', 'basket.svg'])

// ---------------------------------------------------------------------------------------------- a tiny SVG tree
function parse (text) {
  const root = { name: '#root', attrs: {}, children: [], start: 0, end: text.length }
  const stack = [root]
  for (const m of text.matchAll(/<(\/?)([a-zA-Z][\w-]*)([^>]*?)(\/?)>/g)) {
    const [whole, closing, name, rest, selfClosing] = m
    if (closing) { const node = stack.pop(); node.end = m.index + whole.length; continue }
    const attrs = Object.fromEntries([...rest.matchAll(/([\w:-]+)="([^"]*)"/g)].map(a => [a[1], a[2]]))
    const node = { name, attrs, children: [], parent: stack.at(-1), start: m.index, end: m.index + whole.length }
    stack.at(-1).children.push(node)
    if (!selfClosing) stack.push(node)
  }
  return root
}
const walk = (node, visit) => { visit(node); node.children.forEach(c => walk(c, visit)) }

// 2D affine matrices [a, b, c, d, e, f] like SVG's.
const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]]
const apply = (m, [x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]
const ID = [1, 0, 0, 1, 0, 0]
function parseTransform (t = '') {
  let m = ID
  for (const [, op, args] of t.matchAll(/(\w+)\(([^)]*)\)/g)) {
    const v = args.split(/[\s,]+/).filter(Boolean).map(Number)
    if (op === 'translate') m = mul(m, [1, 0, 0, 1, v[0], v[1] ?? 0])
    else if (op === 'scale') m = mul(m, [v[0], 0, 0, v[1] ?? v[0], 0, 0])
    else if (op === 'matrix') m = mul(m, v)
    else if (op === 'rotate') { const r = (v[0] * Math.PI) / 180; m = mul(m, [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]) } else throw new Error(`transform ${op} not handled`)
  }
  return m
}
const ctm = node => (node.parent ? mul(ctm(node.parent), parseTransform(node.attrs.transform)) : ID)

// The heart outline, sampled from its two curves.
const HEART_POINTS = (() => {
  const bez = (p0, p1, p2, p3) => Array.from({ length: 24 }, (_, i) => { const t = i / 23; const u = 1 - t; return [0, 1].map(k => u * u * u * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t * t * t * p3[k]) })
  return [...bez([0, 9], [-21, -5], [-6, -16], [0, -6]), ...bez([0, -6], [6, -16], [21, -5], [0, 9])]
})()

// Clip rectangles in final picture coordinates (only axis-aligned rectangle clips matter for folds).
function clipRects (svgTree) {
  const byId = {}
  walk(svgTree, n => { if (n.name === 'clipPath') byId[n.attrs.id] = n.children[0]?.attrs.d })
  return node => {
    const rects = []
    for (let n = node; n; n = n.parent) {
      const id = n.attrs['clip-path']?.match(/url\(#([^)]+)\)/)?.[1]
      if (!id) continue
      const r = byId[id]?.match(/^M([-\d.]+) ([-\d.]+)h([-\d.]+)v([-\d.]+)h-[\d.]+Z$/)
      if (!r) continue
      const m = ctm(n)
      const [x0, y0] = apply(m, [+r[1], +r[2]]); const [x1, y1] = apply(m, [+r[1] + +r[3], +r[2] + +r[4]])
      rects.push({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), y0: Math.min(y0, y1), y1: Math.max(y0, y1), node: n })
    }
    return rects.length ? rects.reduce((a, b) => ({ x0: Math.max(a.x0, b.x0), x1: Math.min(a.x1, b.x1), y0: Math.max(a.y0, b.y0), y1: Math.min(a.y1, b.y1) })) : null
  }
}

const r2 = v => Math.round(v * 1000) / 1000
const inside = ([x, y], poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i]; const [xj, yj] = poly[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c } return c }
// Points of the heart's filled area that are actually visible (inside its clip), in picture units.
function visiblePoints (h) {
  const out = []
  for (let gx = -22; gx <= 22; gx += 0.5) {
    for (let gy = -17; gy <= 10; gy += 0.5) {
      if (!inside([gx, gy], HEART_POINTS)) continue
      const [x, y] = apply(h.m, [gx, gy])
      if (x >= h.clip.x0 && x <= h.clip.x1 && y >= Math.max(0, h.clip.y0) && y <= Math.min(40, h.clip.y1)) out.push([x, y])
    }
  }
  return out
}

export function findMergedHearts (text, file) {
  const tree = parse(text)
  const clipOf = clipRects(tree)
  const width = 100 // every livery picture uses viewBox 0 0 100 40
  const hearts = []
  walk(tree, n => {
    if (n.name !== 'path' || n.attrs.d !== HEART_D) return
    const m = ctm(n)
    const pts = HEART_POINTS.map(p => apply(m, p))
    const clip = clipOf(n)
    if (!clip) return
    const xs = pts.map(p => p[0]); const ys = pts.map(p => p[1])
    hearts.push({ node: n, group: n.parent.attrs.transform ? n.parent : n, m, clip, minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys), center: apply(m, [0, 0]), fill: n.attrs.fill, style: n.attrs.style })
  })
  // A heart crosses a fold at s when s is one of its clip's vertical edges and the outline reaches past it.
  const crossings = []
  for (const h of hearts) {
    for (const [s, side] of [[h.clip.x0, 'right'], [h.clip.x1, 'left']]) {   // side = where the visible part is
      if (h.minX < s - 1e-6 && h.maxX > s + 1e-6) crossings.push({ h, s, side })
    }
  }
  const merged = []
  const used = new Set()
  const wrap = REPEATING.has(file)
  for (const a of crossings) {
    if (used.has(a)) continue
    for (const b of crossings) {
      if (a === b || used.has(b) || a.side === b.side || a.h.fill !== b.h.fill) continue
      const sameFold = Math.abs(a.s - b.s) < 1e-6 || (wrap && Math.abs(Math.abs(a.s - b.s) - width) < 1e-6)
      if (!sameFold) continue
      if (Math.min(a.h.maxY, b.h.maxY) <= Math.max(a.h.minY, b.h.minY)) continue
      const folds = wrap && Math.abs(a.s - b.s) > 1e-6 ? [0, width] : [a.s]
      if (folds.every(s => s < -1e-6 || s > width + 1e-6)) continue     // fold outside the picture
      used.add(a); used.add(b)
      merged.push({ a: a.h, b: b.h, folds })
    }
  }
  return { tree, merged }
}

// Rewrites a picture: deletes the merged halves and draws one upright heart per fold.
export function unmerge (text, file) {
  const { merged } = findMergedHearts(text, file)
  const pictureSize = { width: +text.match(/<svg[^>]*\swidth="(\d+)"/)[1], height: +text.match(/<svg[^>]*\sheight="(\d+)"/)[1] }
  if (!merged.length) return { text, changes: [] }
  const edits = []   // { start, end, insert }
  const changes = []
  for (const { a, b, folds } of merged) {
    for (const h of [a, b]) edits.push({ start: h.group.start, end: h.group.end, insert: '' })
    // Size and place: the new heart stands upright on the fold (only an upright heart is its own mirror image) and
    // fits inside the merged shape as it was actually visible, so it never grows past what was there (on the gore
    // some merged pairs were only the two thin tips of a large heart). Its proportions in TEXTURE PIXELS are those
    // of the merged heart itself: pictures stretch (on the gore the tile is turned sideways, so its hearts point
    // around the balloon), and a heart there should look like its neighbors, just turned upright.
    const [W, H] = [pictureSize.width / 100, pictureSize.height / 40]   // pixels per picture unit
    const own = Math.hypot(...parseTransform(a.group.attrs.transform).slice(0, 2))
    const pixelSize = h => { const m = ctm(h.group.parent); return [Math.hypot(W * m[0], H * m[1]) * own, Math.hypot(W * m[2], H * m[3]) * own] }
    const [aw, ah] = pixelSize(a); const [bw, bh] = pixelSize(b)
    const aspect = ((aw + bw) / 2) / ((ah + bh) / 2)                      // pixel width per pixel height of the heart
    // Visible extent around each fold, in pixels (folds at 0 and 100 are one fold seen at both picture edges).
    const pts = [a, b].flatMap(h => visiblePoints(h)).map(([x, y]) => [folds.length > 1 && x > 50 ? x - 100 : x, y])
    const fold0 = folds.length > 1 ? 0 : folds[0]
    const halfWidthPx = Math.max(...pts.map(([x]) => Math.abs(x - fold0))) * W
    const ys = pts.map(p => p[1]); const top = Math.min(...ys); const bottom = Math.max(...ys)
    const [hx0, hx1] = [Math.min(...HEART_POINTS.map(p => p[0])), Math.max(...HEART_POINTS.map(p => p[0]))]
    const [hy0, hy1] = [Math.min(...HEART_POINTS.map(p => p[1])), Math.max(...HEART_POINTS.map(p => p[1]))]
    // Pixel scale k: heart width = k * aspect * (hx1 - hx0), height = k * (hy1 - hy0); fit both.
    const k = Math.min((2 * halfWidthPx) / (aspect * (hx1 - hx0)), ((bottom - top) * H) / (hy1 - hy0))
    const sx = (k * aspect) / W; const sy = k / H
    const y = (top + bottom) / 2 - ((hy0 + hy1) / 2) * sy                 // center the heart's box on the visible box
    // Insert outside every clip, as early as possible: right after the outermost clipped group around the later
    // half, in that group's (unclipped) parent. Shapes drawn after the copies, such as the registration panel, stay
    // on top.
    const later = a.group.start > b.group.start ? a.group : b.group
    let clipped = null
    for (let n = later; n; n = n.parent) if (n.attrs['clip-path']) clipped = n
    const host = clipped.parent
    const holder = clipped
    const inv = (() => { const [p, q, r, s, t, u] = ctm(host); const det = p * s - q * r; return [s / det, -q / det, -r / det, p / det, (r * u - s * t) / det, (q * t - p * u) / det] })()
    const hearts = folds.map(fx => {
      const local = mul(inv, [sx, 0, 0, sy, fx, y])
      return `<g transform="matrix(${local.map(r2).join(' ')})"><path fill="${a.fill}" style="${a.style}" d="${HEART_D}"/></g>`
    })
    edits.push({ start: holder.end, end: holder.end, insert: `<!-- O32 r2: one heart on the fold instead of a merged pair -->${hearts.join('')}` })
    changes.push({ upright: true, fill: a.style.match(/--(\w+)/)[1], folds: folds.map(r2), y: r2(y), scale: [r2(sx), r2(sy)], removed: [a, b].map(h => h.group.attrs.transform) })
  }
  edits.sort((p, q) => q.start - p.start || q.end - p.end)
  let out = text
  for (const e of edits) out = out.slice(0, e.start) + e.insert + out.slice(e.end)
  return { text: out, changes }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [folder, flag] = process.argv.slice(2)
  const dir = path.join(LIVERIES, folder)
  const report = {}
  for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.svg') && f !== 'body.clean-fix.svg').sort()) {
    const text = fs.readFileSync(path.join(dir, file), 'utf8')
    const { text: fixed, changes } = unmerge(text, file)
    if (!changes.length) continue
    report[file] = changes
    if (flag === '--write') fs.writeFileSync(path.join(dir, file), fixed)
    // Second pass must find nothing left to merge.
    const again = findMergedHearts(fixed, file).merged.length
    console.log(`${file}: ${changes.length} merged heart(s) -> ${changes.map(c => `${c.fill} at x ${c.folds.join('/')} y ${c.y}`).join('; ')}${again ? `  (STILL ${again} merged!)` : ''}`)
  }
  if (flag === '--write') fs.writeFileSync(path.join(process.env.TMPDIR || '/tmp', `unmerge-${folder}.json`), JSON.stringify(report, null, 1))
}
