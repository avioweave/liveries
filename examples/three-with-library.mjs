// Paint your own three.js model with a livery, using this library. You pass THREE in.
// meshes: { 'wing.left.top': mesh, ... } whose UVs cover the whole picture per face (docs/USING.md, "UV layout").
import { resolveSurface, createLiveryMaterial, setLiveryColors, designPalettes } from '../src/index.js'

export async function paintModel (THREE, { catalogURL, design, type = 'airplane', meshes, loadTexture }) {
  const colors = designPalettes(design, type).find(p => p.name === 'colorful')?.colors ?? design.colors
  const masks = new Map()   // one texture per picture, shared by every face that uses it
  const materials = []
  for (const key of design.types[type]) {
    const surface = resolveSurface(design, key, catalogURL)
    if (!masks.has(surface.asset)) masks.set(surface.asset, await loadTexture(surface.mask))
    const material = createLiveryMaterial(THREE, { mask: masks.get(surface.asset), colors, surface })
    if (meshes[key]) meshes[key].material = material
    materials.push(material)
  }
  // Later: new colors without reloading anything.
  const recolor = next => materials.forEach(m => setLiveryColors(m, next))
  return { materials, recolor }
}

// In a page:
//   const loader = new THREE.TextureLoader()
//   const { recolor } = await paintModel(THREE, { catalogURL, design, meshes, loadTexture: url => loader.loadAsync(url) })
//   recolor({ primary: '#0B6E4F', accent: '#F2C14E', base: '#14213D' })
