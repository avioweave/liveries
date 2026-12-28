// SVG helpers. Each surface SVG paints with CSS variables: style="fill:var(--primary,#D71928)". Inlined in a page,
// it follows the page's --primary/--accent/--base. To make a standalone picture (an <img>, a PNG, a mask), replace
// the variables with real colors first.
import { MASK_COLORS } from './types.js'

const VARIABLE = /var\(\s*--(primary|accent|base)\s*(?:,\s*(#[0-9a-fA-F]{3,8})\s*)?\)/g

// Replace every var(--primary|--accent|--base, ...) with the given colors. Paints you leave out keep their fallback.
export function recolorSvg (svgText, colors = {}) {
  return svgText.replace(VARIABLE, (match, paint, fallback) => colors[paint] ?? fallback ?? match)
}

// The same SVG painted in the pure mask colors: primary -> #FF0000, accent -> #00FF00, base -> #0000FF.
// Rasterize it and the red, green and blue channels ARE the mask.
export function maskSvg (svgText) {
  return recolorSvg(svgText, MASK_COLORS)
}

// Which paints an SVG uses, and any fill/stroke colors that do NOT go through a paint variable (those would not
// follow a color change, so validation reports them).
export function svgPaintReport (svgText) {
  const paints = new Set()
  for (const m of svgText.matchAll(VARIABLE)) paints.add(m[1])
  // A fill="#..." attribute is fine when a style= on the same element overrides it with a variable.
  const fixedColorTags = [...svgText.matchAll(/<[a-zA-Z]+\b[^>]*>/g)].map(m => m[0]).filter(tag =>
    [...tag.matchAll(/\s(fill|stroke)="(?!none)([^"]+)"/g)].some(([, prop]) => !new RegExp(`${prop}\\s*:\\s*var\\(--`).test(tag)))
  return { paints: [...paints], fixedColorTags }
}

// Browser only: draw an SVG string into a canvas of the given pixel size (resolves to the canvas).
// Use it to make three.js textures straight from the SVGs, with no build step.
export function svgToCanvas (svgText, width, height, { document: doc = globalThis.document } = {}) {
  return new Promise((resolve, reject) => {
    const sized = svgText.replace(/<svg\b([^>]*?)\swidth="[^"]*"\s+height="[^"]*"/, `<svg$1 width="${width}" height="${height}"`)
    const url = URL.createObjectURL(new Blob([sized], { type: 'image/svg+xml' }))
    const image = new Image()
    image.onload = () => {
      const canvas = doc.createElement('canvas')
      canvas.width = width
      canvas.height = height
      canvas.getContext('2d').drawImage(image, 0, 0, width, height)
      URL.revokeObjectURL(url)
      resolve(canvas)
    }
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not draw the SVG')) }
    image.src = url
  })
}

// Browser only: fetch a surface SVG and draw its mask into a canvas.
export async function loadMaskCanvas (svgURL, width, height, options = {}) {
  const response = await fetch(svgURL)
  if (!response.ok) throw new Error(`Could not load ${svgURL} (HTTP ${response.status})`)
  return svgToCanvas(maskSvg(await response.text()), width, height, options)
}
