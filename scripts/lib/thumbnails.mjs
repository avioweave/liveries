// Thumbnail layouts: which pictures make up the small preview of each aircraft type, and where they sit on a
// canvas (pixels at full size; the result is shrunk to fit THUMB_SIZE x THUMB_SIZE).
//
// Each type gets two files: thumbs/<type>.webp (key colors on white, for anyone who wants a plain picture) and
// thumbs/<type>-mask.webp (the same layout as a lossless mask, transparent around the pictures), which the gallery
// paints with the chosen colors. Both use the clean body when the design has one, as the 3D preview does, so the
// old plain registration area never shows.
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

export const thumbnailFile = type => `thumbs/${type}.webp`
export const thumbnailMaskFile = type => `thumbs/${type}-mask.webp`

// The pictures a design's thumbnail is made of, with the files to read: the clean body's PNGs in place of the
// body's own when `clean` (the design has a clean body), otherwise each asset's texture and mask.
export function thumbnailParts (record, type, { clean = false } = {}) {
  const layout = THUMBNAILS[type]
  if (!layout || !record.types?.[type]) return []
  return layout.parts.filter(p => record.assets[p.asset]).map(part => {
    const asset = record.assets[part.asset]
    const useClean = clean && part.asset === 'body'
    return {
      ...part,
      clean: useClean,
      texture: useClean ? 'body-clean.png' : asset.texture,
      mask: useClean ? 'body-clean-mask.png' : asset.mask,
      lefts: part.repeat ? Array.from({ length: part.repeat }, (_, i) => part.left + i * asset.width) : [part.left]
    }
  })
}
