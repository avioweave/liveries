// What a livery is made of, written down once so the library, the scripts, the tests and the docs all agree.
//
// A livery is a paint scheme: the pattern of colors painted on an aircraft. Each design here is drawn as a set of
// flat rectangles ("assets", like the wing or the balloon gore), using only three paints: primary, accent and base.
// Each face of an aircraft ("surface", like the pilot's left wing seen from above) shows one asset, turned and
// mirrored as the surface says. Swap the three paints and the same design looks new. Spec: docs/FORMAT.md.

// The catalog format version. Version 2 = the "Fleet" format (five aircraft types). Bump only for breaking changes.
export const SCHEMA_VERSION = 2

// The key colors. Every design is drawn in these three so anyone can tell at a glance which paint is which:
// red = primary, blue = accent, white = base. They are the "mask key" and every design's default palette.
export const KEY_COLORS = Object.freeze({ primary: '#D71928', accent: '#1548AC', base: '#FFFFFF' })

// The pure channel colors used to render a mask from an SVG: red channel = primary, green = accent, blue = base.
export const MASK_COLORS = Object.freeze({ primary: '#FF0000', accent: '#00FF00', base: '#0000FF' })

export const PAINTS = Object.freeze(['primary', 'accent', 'base'])

// The palettes every design carries per aircraft type (aircraftPalettes[type][name]). More names may be added.
export const PALETTE_NAMES = Object.freeze(['default', 'colorful'])

const SIDE_EDGES = ['forward', 'aft', 'upper', 'lower']

// Every source picture. width x height in pixels; edges = the physical edge at the picture's left, right, top and
// bottom as stored; paletteSource = which aircraft type's palette paints it; wrapU = how U behaves past 0..1.
export const ASSETS = Object.freeze({
  wing: { width: 2048, height: 768, edges: ['root', 'tip', 'leading', 'trailing'], paletteSource: 'airplane' },
  body: { width: 2048, height: 512, edges: SIDE_EDGES, paletteSource: 'airplane' },
  nose: { width: 768, height: 512, edges: SIDE_EDGES, paletteSource: 'airplane' },
  fin: { width: 1024, height: 1024, edges: SIDE_EDGES, paletteSource: 'airplane' },
  cabin: { width: 1536, height: 768, edges: SIDE_EDGES, paletteSource: 'helicopter' },
  door: { width: 768, height: 768, edges: SIDE_EDGES, paletteSource: 'helicopter', cropOf: { asset: 'cabin', uv: [0.28, 0, 0.78, 1] } },
  boom: { width: 2048, height: 384, edges: SIDE_EDGES, paletteSource: 'helicopter' },
  helicopterFin: { width: 1024, height: 1024, edges: SIDE_EDGES, paletteSource: 'helicopter' },
  rotorTip: { width: 768, height: 256, edges: ['inboard', 'tip', 'leading', 'trailing'], paletteSource: 'helicopter' },
  canopy: { width: 2048, height: 640, edges: ['left', 'right', 'leading', 'trailing'], paletteSource: 'paraglider' },
  underside: { width: 2048, height: 640, edges: ['left', 'right', 'leading', 'trailing'], paletteSource: 'paraglider' },
  wingtip: { width: 512, height: 640, edges: ['inboard', 'tip', 'leading', 'trailing'], paletteSource: 'paraglider' },
  wingtipBottom: { width: 512, height: 640, edges: ['inboard', 'tip', 'leading', 'trailing'], paletteSource: 'paraglider' },
  harness: { width: 512, height: 768, edges: SIDE_EDGES, paletteSource: 'paraglider' },
  gore: { width: 384, height: 1536, edges: ['start', 'end', 'upper', 'lower'], paletteSource: 'balloon', wrapU: 'repeat' },
  crown: { width: 768, height: 768, edges: ['left', 'right', 'forward', 'aft'], paletteSource: 'balloon' },
  skirt: { width: 1024, height: 384, edges: ['start', 'end', 'upper', 'lower'], paletteSource: 'balloon', wrapU: 'repeat' },
  basket: { width: 1024, height: 512, edges: ['start', 'end', 'upper', 'lower'], paletteSource: 'balloon', wrapU: 'repeat' },
  envelope: { width: 2048, height: 640, edges: SIDE_EDGES, paletteSource: 'blimp' },
  blimpFin: { width: 1024, height: 1024, edges: SIDE_EDGES, paletteSource: 'blimp' },
  gondola: { width: 1024, height: 512, edges: SIDE_EDGES, paletteSource: 'blimp' }
})

// A surface: [asset, screenEdges as seen from outside, rotationDegrees, extra]. screenEdges are fixed by the
// viewing rules (outside view; nose up for views from above and below; roof up for side views; pilot's left and
// right), so they are part of the spec. The flips in each livery.json must produce them.
const S = (asset, screenEdges, rotationDegrees = 0, extra = {}) => ({ asset, screenEdges, rotationDegrees, wrapU: ASSETS[asset].wrapU ?? 'clamp', ...extra })
const L = ['forward', 'aft', 'upper', 'lower']
const R = ['aft', 'forward', 'upper', 'lower']
// The blimp's horizontal fins reuse the vertical fin art turned a quarter clockwise; then the fin's upper edge is its
// tip, its lower edge the root, forward the leading edge and aft the trailing edge.
const FIN_TURNED = { edgeNames: { upper: 'tip', lower: 'root', forward: 'leading', aft: 'trailing' } }

export const AIRCRAFT_TYPES = Object.freeze({
  airplane: {
    description: 'Fixed-wing airplane: wings and horizontal stabilizers (one shared wing picture), nose (cowling) and body (fuselage) sides as one continuous profile, and the fin (vertical stabilizer).',
    surfaces: {
      'wing.left.top': S('wing', ['tip', 'root', 'leading', 'trailing']),
      'wing.left.bottom': S('wing', ['root', 'tip', 'leading', 'trailing']),
      'horizontalStabilizer.left.top': S('wing', ['tip', 'root', 'leading', 'trailing']),
      'horizontalStabilizer.left.bottom': S('wing', ['root', 'tip', 'leading', 'trailing']),
      'nose.left': S('nose', L),
      'body.left': S('body', L),
      'fin.left': S('fin', L),
      'wing.right.top': S('wing', ['root', 'tip', 'leading', 'trailing']),
      'wing.right.bottom': S('wing', ['tip', 'root', 'leading', 'trailing']),
      'horizontalStabilizer.right.top': S('wing', ['root', 'tip', 'leading', 'trailing']),
      'horizontalStabilizer.right.bottom': S('wing', ['tip', 'root', 'leading', 'trailing']),
      'nose.right': S('nose', R),
      'body.right': S('body', R),
      'fin.right': S('fin', R)
    }
  },
  helicopter: {
    description: 'Light helicopter: cabin sides (with a matching door crop), tail boom sides, tail fin sides, and a tip picture repeated on each rotor blade.',
    surfaces: {
      'helicopter.cabin.left': S('cabin', L),
      'helicopter.door.left': S('door', L),
      'helicopter.boom.left': S('boom', L),
      'helicopter.fin.left': S('helicopterFin', L),
      'helicopter.cabin.right': S('cabin', R),
      'helicopter.door.right': S('door', R),
      'helicopter.boom.right': S('boom', R),
      'helicopter.fin.right': S('helicopterFin', R),
      'helicopter.rotorTip.top': S('rotorTip', ['inboard', 'tip', 'leading', 'trailing'], 0, { instances: 'each blade' }),
      'helicopter.rotorTip.bottom': S('rotorTip', ['inboard', 'tip', 'trailing', 'leading'], 0, { instances: 'each blade' })
    }
  },
  paraglider: {
    description: 'Paraglider: the canopy (fabric wing) from above and below as full-span strips of 32 cells, detachable wingtip pictures (the outer quarter of each face), and the harness sides.',
    surfaces: {
      'paraglider.harness.left': S('harness', L),
      'paraglider.harness.right': S('harness', R),
      'paraglider.canopy.top': S('canopy', ['left', 'right', 'leading', 'trailing']),
      'paraglider.wingtip.left.top': S('wingtip', ['tip', 'inboard', 'leading', 'trailing']),
      'paraglider.wingtip.right.top': S('wingtip', ['inboard', 'tip', 'leading', 'trailing']),
      'paraglider.canopy.bottom': S('underside', ['right', 'left', 'leading', 'trailing']),
      'paraglider.wingtip.left.bottom': S('wingtipBottom', ['inboard', 'tip', 'leading', 'trailing']),
      'paraglider.wingtip.right.bottom': S('wingtipBottom', ['tip', 'inboard', 'leading', 'trailing'])
    }
  },
  balloon: {
    description: 'Hot-air balloon: one gore (vertical envelope panel) repeated around the envelope, the crown seen from above, the skirt wrapped once around the base, and one panel per basket face.',
    surfaces: {
      'balloon.gore': S('gore', ['start', 'end', 'upper', 'lower'], 0, { instances: 'one per gore' }),
      'balloon.skirt': S('skirt', ['start', 'end', 'upper', 'lower'], 0, { instances: 'one' }),
      'balloon.basket': S('basket', ['start', 'end', 'upper', 'lower'], 0, { instances: 'one per face' }),
      'balloon.crown': S('crown', ['left', 'right', 'forward', 'aft'], 0, { instances: 'one' })
    }
  },
  blimp: {
    description: 'Blimp: envelope sides, gondola (cabin) sides, and one fin picture used upright for the vertical fin and turned a quarter for the horizontal fins.',
    surfaces: {
      'blimp.envelope.left': S('envelope', L),
      'blimp.fin.left': S('blimpFin', L),
      'blimp.gondola.left': S('gondola', L),
      'blimp.envelope.right': S('envelope', R),
      'blimp.fin.right': S('blimpFin', R),
      'blimp.gondola.right': S('gondola', R),
      'blimp.horizontalFin.left.top': S('blimpFin', ['tip', 'root', 'leading', 'trailing'], 90, FIN_TURNED),
      'blimp.horizontalFin.right.top': S('blimpFin', ['root', 'tip', 'leading', 'trailing'], 90, FIN_TURNED),
      'blimp.horizontalFin.left.bottom': S('blimpFin', ['root', 'tip', 'leading', 'trailing'], 90, FIN_TURNED),
      'blimp.horizontalFin.right.bottom': S('blimpFin', ['tip', 'root', 'leading', 'trailing'], 90, FIN_TURNED)
    }
  }
})

export const TYPE_NAMES = Object.freeze(Object.keys(AIRCRAFT_TYPES))
export const DEFAULT_AIRCRAFT_TYPE = 'airplane'

// The surface keys of a type, in spec order.
export function typeSurfaceKeys (type) {
  return Object.keys(AIRCRAFT_TYPES[type]?.surfaces ?? {})
}

// The assets a type uses.
export function typeAssets (type) {
  return [...new Set(Object.values(AIRCRAFT_TYPES[type].surfaces).map(s => s.asset))]
}

// The files of every asset, named after it: "wing.svg" (the source of truth), "wing.png" (default palette),
// "wing-colorful.png" (colorful palette) and "wing-mask.png" (the mask). The PNGs are made by `npm run build`.
export function assetFiles (assetName) {
  return { vector: `${assetName}.svg`, texture: `${assetName}.png`, colorful: `${assetName}-colorful.png`, mask: `${assetName}-mask.png` }
}

// The paraglider's combined canopy picture: canopy on top (rows 0-639), underside below (rows 640-1279), as stored.
export const CANOPY_STRIP = Object.freeze({ width: 2048, height: 1280, rows: ['canopy', 'underside'], files: { texture: 'canopy-strip.png', colorful: 'canopy-strip-colorful.png', mask: 'canopy-strip-mask.png' } })
