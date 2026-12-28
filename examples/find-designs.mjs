// Find designs and work out where a surface's files are. Runs in Node or a page.
//   node examples/find-designs.mjs
import { loadCatalog, findLiveries, resolveSurface, designPalettes } from '../src/index.js'

export async function findExample (catalogURL, fetchFn = globalThis.fetch) {
  const catalog = await loadCatalog(catalogURL, { fetch: fetchFn })
  const stripes = findLiveries(catalog, { text: 'stitch', collection: 'Classic' })
  const design = catalog.liveries.find(entry => entry.id === 'O37')
  const boom = resolveSurface(design, 'helicopter.boom.right', catalogURL, 'colorful')
  return {
    count: catalog.liveries.length,
    stripes: stripes.map(entry => `${entry.id} ${entry.name}`),
    palettes: designPalettes(design, 'helicopter').map(p => p.label),
    boomMask: boom.mask,
    boomColors: boom.colors,
    sourceOfDisplayPoint: boom.sourceUV(0.25, 0.5)   // display (0.25, 0.5) on the right side -> stored picture
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { readFile } = await import('node:fs/promises')
  const url = new URL('../liveries/catalog.json', import.meta.url)
  const fileFetch = async u => ({ ok: true, json: async () => JSON.parse(await readFile(new URL(u))) })
  console.log(await findExample(url.href, fileFetch))
}
