// Thumbnail layouts: which pictures make up the small preview of each aircraft type, and where they sit on a
// canvas (pixels at full size; the result is shrunk to fit THUMB_SIZE x THUMB_SIZE). Key colors, white background.
export const THUMB_SIZE = 256

const WHITE = '#FFFFFF'
export const THUMBNAILS = {
  // The side profile (nose then body) with the wing below it.
  airplane: { width: 2816, height: 1340, background: WHITE, parts: [{ asset: 'nose', left: 0, top: 0 }, { asset: 'body', left: 768, top: 0 }, { asset: 'wing', left: 384, top: 572 }] },
  // Cabin side then the tail boom.
  helicopter: { width: 3584, height: 768, background: WHITE, parts: [{ asset: 'cabin', left: 0, top: 0 }, { asset: 'boom', left: 1536, top: 192 }] },
  // The canopy from above with the underside below.
  paraglider: { width: 2048, height: 1340, background: WHITE, parts: [{ asset: 'canopy', left: 0, top: 0 }, { asset: 'underside', left: 0, top: 700 }] },
  // Four gores side by side over the skirt.
  balloon: { width: 1536, height: 1960, background: WHITE, parts: [{ asset: 'gore', left: 0, top: 0, repeat: 4 }, { asset: 'skirt', left: 256, top: 1576 }] },
  // The envelope side with the gondola below.
  blimp: { width: 2048, height: 1200, background: WHITE, parts: [{ asset: 'envelope', left: 0, top: 0 }, { asset: 'gondola', left: 512, top: 680 }] }
}
