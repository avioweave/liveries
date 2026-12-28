// Load designs from another page on the same origin (for example AvioWeave Hangar at /avioweave-hangar/, with the
// liveries site at /avioweave-liveries/). Same-origin requests need no CORS; GitHub Pages also sends
// Access-Control-Allow-Origin: * so other origins can read the files too.
export async function loadFromLiveriesSite (base = '../avioweave-liveries/', { id = 'C02', type = 'airplane', palette = 'default', fetchFn = globalThis.fetch, page = globalThis.location?.href } = {}) {
  const catalogURL = new URL('catalog.json', new URL(base, page)).href
  const catalog = await (await fetchFn(catalogURL)).json()
  const design = catalog.liveries.find(entry => entry.id === id)
  const folder = new URL(`${design.folder}/`, catalogURL)          // file names are relative to the design's folder
  const files = {}
  for (const key of design.types[type]) {
    const asset = design.assets[design.surfaces[key].asset]
    files[design.surfaces[key].asset] = {
      mask: new URL(asset.mask, folder).href,                                                 // <asset>-mask.png
      // <asset>.png in the key colors. The site ships no colorful PNGs: paint the mask with `colors` instead.
      texture: palette === 'default' ? new URL(asset.texture, folder).href : null
    }
  }
  return {
    design,
    colors: design.aircraftPalettes[type][palette],
    thumbnail: design.thumbnails ? new URL(design.thumbnails[type], folder).href : null,       // thumbs/<type>.webp
    files
  }
}
