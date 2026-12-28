# Using AvioWeave liveries

How to put a livery on a 3D model: the color math, three.js with and without this library, other engines, how to
lay out your model's UVs, how to load designs from another page, and the mistakes everyone makes once. The format
itself is specified in [FORMAT.md](FORMAT.md).

Every code block marked "from examples/..." is an exact copy of a file in [examples/](../examples/) that the tests
run (`npm test`), so it works as written.

Contents: [The color math](#the-color-math) · [three.js with this library](#threejs-with-this-library) ·
[Plain three.js](#plain-threejs) · [Blender, Unity, Godot](#blender-unity-godot) ·
[Lay out your UVs](#lay-out-your-uvs) · [Load designs from another page](#load-designs-from-another-page) ·
[Listen for the gallery's choice](#listen-for-the-gallerys-choice) ·
[Previewing on AvioWeave Hangar models](#previewing-on-avioweave-hangar-models) · [Common mistakes](#common-mistakes)

## The color math

A mask pixel says how much of each paint it gets: red channel = primary, green = accent, blue = base, adding up to
255. Turn the three paint colors into linear light, then

```
paint = (R / 255) * primary + (G / 255) * accent + (B / 255) * base
```

Linear light matters: the sRGB number 128 is not half as bright as 255, and mixing sRGB numbers makes edges dark and
muddy. Engines do the conversion when you mark the mask as non-color data and give colors the normal way.

A shortcut when you do not need custom colors: use `<asset>.png` (the key colors) as an ordinary color texture. The
published site ships no colorful PNGs; paint the mask with the colorful palette's three colors instead (that is
exactly what such a PNG would contain). `npm run build -- --colorful` makes them locally if you want files.

## three.js with this library

Install from the repository (it is not on npm), or copy `src/`:

```
npm install github:lewismoten/avioweave-liveries
```

1. Load the catalog and pick a design (`loadCatalog`, `findLiveries`).
2. For each surface your model has, `resolveSurface(design, key, catalogURL)` gives the mask URL and the transform.
3. `createLiveryMaterial(THREE, { mask, colors, surface })` makes a `MeshStandardMaterial` that mixes the paints,
   with the mask set to `NoColorSpace`, the right wrap mode and the flips and rotation as the texture matrix.
4. `setLiveryColors(material, colors)` changes the paints later without reloading anything.

Finding designs (from examples/find-designs.mjs):

<!-- example: examples/find-designs.mjs -->
```js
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
```

Painting a model (from examples/three-with-library.mjs):

<!-- example: examples/three-with-library.mjs -->
```js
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
```

Masks also come straight from the SVGs, with no build step: `loadMaskCanvas(svgURL, width, height)` draws the mask
into a canvas you can pass as `mask` (browsers only).

The registration (airplanes): `registrationPlacement(design, 'left', { faceWidth, faceHeight, text })` gives the box
and a letter height; draw the text on its own after the paint so it reads correctly on both sides.

## Plain three.js

No library needed: set the mask up as data, turn the surface's flips and rotation into a texture matrix, and replace
the map lookup in a standard material (from examples/three-plain.mjs):

<!-- example: examples/three-plain.mjs -->
```js
// The same thing with plain three.js and no library: the whole trick is ~25 lines.
// surface: a record from livery.json "surfaces"; colors: { primary, accent, base } as '#RRGGBB'.
export function plainLiveryMaterial (THREE, maskTexture, surface, colors) {
  // 1. The mask is data, not a picture: no sRGB decoding. U repeats only where the surface says so.
  maskTexture.colorSpace = THREE.NoColorSpace
  maskTexture.wrapS = surface.wrapU === 'repeat' ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
  maskTexture.wrapT = THREE.ClampToEdgeWrapping
  // 2. Display -> stored picture: undo the flips, then the clockwise rotation (top-left UVs) ...
  const toSource = (u, v) => {
    if (surface.flipU) u = 1 - u
    if (surface.flipV) v = 1 - v
    return surface.rotationDegrees === 90 ? [v, 1 - u] : [u, v]
  }
  const o = toSource(0, 0); const x = toSource(1, 0); const y = toSource(0, 1)
  const [a, b, c, d, e, f] = [x[0] - o[0], y[0] - o[0], o[0], x[1] - o[1], y[1] - o[1], o[1]]
  // ... as a texture matrix in three.js's bottom-left UVs.
  maskTexture.matrixAutoUpdate = false
  maskTexture.matrix.set(a, -b, b + c, -d, e, 1 - e - f, 0, 0, 1)
  // 3. paint = r * primary + g * accent + b * base, in linear light (THREE.Color converts the hex for us).
  const uniforms = { primary: { value: new THREE.Color(colors.primary) }, accent: { value: new THREE.Color(colors.accent) }, base: { value: new THREE.Color(colors.base) } }
  const material = new THREE.MeshStandardMaterial({ map: maskTexture, roughness: 0.5 })
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 primary, accent, base;')
      .replace('#include <map_fragment>', 'vec3 m = texture2D(map, vMapUv).rgb; diffuseColor.rgb *= m.r * primary + m.g * accent + m.b * base;')
  }
  material.userData.uniforms = uniforms
  return material
}
```

## Blender, Unity, Godot

The idea is the same everywhere: the mask is **non-color data**, and a small mix does the paint.

- **Blender:** Image Texture node with the mask, Color Space **Non-Color**, Extension **Extend** (or **Repeat** for
  balloon gore, skirt and basket). Separate Color (RGB) -> three Mix nodes or a small math group:
  `R * primary + G * accent + B * base`, into Base Color. Apply flips and rotation in the UV layout, or with a
  Mapping node (scale -1 for a flip, rotation for the blimp's horizontal fins).
- **Unity:** import the mask with **sRGB (Color Texture)** unchecked, Wrap Mode **Clamp** (U **Repeat** for the
  balloon pieces). In Shader Graph: Sample Texture 2D -> Split -> multiply each channel by a Color property and add
  -> Base Color. Color properties are converted to linear for you in a linear-space project.
- **Godot 4:** `uniform sampler2D mask : hint_default_white, filter_linear_mipmap, repeat_disable;` (no
  `source_color`, so no sRGB conversion), `uniform vec3 primary : source_color;` and the same for accent and base;
  in `fragment()`: `vec3 m = texture(mask, UV).rgb; ALBEDO = m.r * primary + m.g * accent + m.b * base;`.

## Lay out your UVs

Give every surface of your model its own UV island that covers the whole 0 to 1 square, with the island turned the
way the face looks **from outside** (FORMAT.md, "Display UV"):

- wings and stabilizers: viewed from above or below with the nose at the top;
- sides: viewed from that side with the roof up;
- rotor blades: tip toward U = 1.

Then apply each surface's flips and rotation (the library does it for you). If instead you lay every island out the
way the *stored* picture runs (root to tip, forward to aft on every face), use the pictures directly and skip the
flips. Do one or the other, never both.

On tapered parts stretch the whole rectangle over the face: U along the span or length, V across the local chord or
height. Keep the nose and body V the same at their join: they are one continuous side.

### The UV check livery

Design `UV01` ("UV Check") is a test pattern for your own model, in the key colors:

- a **red arrow** from each stored picture's left edge to its right edge, a **blue arrow** from top to bottom;
- every edge labeled with its physical name (ROOT, TIP, LEADING EDGE, FORWARD, ...);
- a red corner flag at the stored top-left corner and a blue dot at the bottom-right;
- the registration box outlined on the body.

Paint your model with UV01. Every label must sit at the matching physical edge: TIP at the wing tip, FORWARD toward
the nose, UPPER at the top. On mirrored faces (flipU) the words read backwards; that is expected. If a label is at
the wrong edge, that island is turned or mirrored. Choose UV01 in the gallery to compare with the simple shapes,
which follow the rules exactly.

## Load designs from another page

The published site is a stable data source (paths in FORMAT.md, "The published site"):

| What | URL |
| --- | --- |
| Catalog | `https://lewismoten.github.io/avioweave-liveries/catalog.json` |
| A design | `https://lewismoten.github.io/avioweave-liveries/liveries/C01-Running-Stitch/livery.json` |
| Default PNG | `.../liveries/C01-Running-Stitch/wing.png` |
| Mask | `.../liveries/C01-Running-Stitch/wing-mask.png` |
| Thumbnail | `.../liveries/C01-Running-Stitch/thumbs/airplane.webp` |
| Thumbnail mask | `.../liveries/C01-Running-Stitch/thumbs/airplane-mask.webp` (paint it with `paintMaskPixels`) |
| Library | `https://lewismoten.github.io/avioweave-liveries/src/index.js` |

A page on the same origin (like AvioWeave Hangar at `/avioweave-hangar/`) can use the relative path
`../avioweave-liveries/`. Same-origin requests need no CORS. GitHub Pages also sends
`Access-Control-Allow-Origin: *`, so pages on other origins can fetch the JSON and load the images into WebGL too.
Always go through `catalog.json` and each design's `folder` instead of building paths yourself.

From examples/load-from-another-page.mjs:

<!-- example: examples/load-from-another-page.mjs -->
```js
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
```

## Listen for the gallery's choice

The gallery's **Send to hangar** button posts the user's choice on `BroadcastChannel('avioweave-livery')` and keeps
the last one in `localStorage['avioweave.livery.selection']` (format: FORMAT.md, "Selection message"). From
examples/listen-for-selection.mjs:

<!-- example: examples/listen-for-selection.mjs -->
```js
// Listen for the gallery's "Send to hangar" choice (docs/FORMAT.md, "Selection message").
// Works in any page on the same origin as the gallery; use it to repaint your model when the user picks a design.
export function listenForLiveries (onChoice, { Channel = globalThis.BroadcastChannel, storage = globalThis.localStorage } = {}) {
  // A choice made before this page opened:
  const last = storage?.getItem('avioweave.livery.selection')
  if (last) onChoice(JSON.parse(last))
  // Choices made while this page is open:
  const channel = new Channel('avioweave-livery')
  channel.onmessage = event => onChoice(event.data)
  return () => channel.close()
}
```

## Draw the registration

Since package 0.1.2 the paint no longer needs a plain white area for the registration: use the clean body pictures
(`assets.body.clean`, falling back to `assets.body`) and letter the registration on top from the record's
`registration` slots (registration version 1, see [FORMAT.md](FORMAT.md#registration-slots-registration-version-1)).

```js
import { registrationSlots, layoutRegistration, paintShares, chooseRegistrationStyle } from '@lewismoten/avioweave-liveries'

const reg = registrationSlots(design)                       // also works for older records with only bodyID
for (const slot of Object.values(reg.slots)) {
  const layout = layoutRegistration(slot, 'N123AW', { surfacePx: [2048, 512], textHeight: reg.textHeight, padding: reg.padding })
  const shares = paintShares(maskPixels, 2048, 512, design.surfaces[slot.surface], layout.text)   // RGBA from the body mask
  const style = chooseRegistrationStyle({ colors, shares, backing: 'auto' })
  // style.textColor, style.backing ('none' | 'panel'), style.panelColor, style.contrast
  // Draw a rounded panel (layout.panel, radius layout.radius x its height) if style.backing === 'panel',
  // then the text centered in layout.text, on a decal over slot.rect that is NOT mirrored with the paint.
}
```

`backing` is `none` (letters on the paint), `auto` (a panel only when no color reaches a 4.5:1 contrast ratio on the
paint under the letters) or `panel` (always a small base-color panel hugging the text). The full contract for
model code, with units and the contrast rule, is in [registration-interface.md](registration-interface.md).

## Previewing on AvioWeave Hangar models

The gallery shows a design on [AvioWeave Hangar](https://github.com/lewismoten/avioweave-hangar)'s real models when
they are available, and falls back to its own simple shapes otherwise, so it always works alone. Neither project
needs the other at build time; they load each other at run time on the same origin.

This is the contract the gallery relies on. Hangar changes that keep these names and meanings keep working.

| | |
| --- | --- |
| Where | `../avioweave-hangar/src/index.js`, relative to the gallery page (same origin). Override with `?hangar=<url>` (a folder URL ending in `/`), or `?hangar=off` to use only the simple shapes. |
| Needs | An import map entry for `three` (the gallery provides `./demo/vendor/three.module.min.js`, three.js r170). |
| `modelForLiveryType(type)` | The hangar model ID that wears a livery type (`'needle'` for `'airplane'`), or `null`. |
| `buildModel(id, { registration, level: 'high' })` | Builds the model: `{ group, update(state, dt), applyDesign(design), setDesignColors(colors, palette), setRegistration(text), wearsLiveries }`. A model with `wearsLiveries === false` is not used. |
| `designFromRecord(record, catalogURL, { type, palette, colors })` | Turns one catalog record into the design the models take. `palette` is `'default'`, `'colorful'` or `'custom'` (with `colors`). |
| `model.applyDesign(design)` | Loads the masks and shows the design. |
| `model.setDesignColors(colors, palette)` | New colors, same masks. |
| `model.setRegistration(text)` | New registration (the hangar only shows made-up marks: N, then a letter or 0). |

Which types use hangar models today (hangar 0.6.0):

| Type | Preview |
| --- | --- |
| airplane | Hangar **Needle** |
| helicopter | simple shape (the hangar's Whorl has no livery UV islands yet) |
| paraglider | simple shape (the hangar's Bobbin has no livery UV islands yet) |
| balloon | simple shape (no hangar model yet) |
| blimp | simple shape (no hangar model yet) |

When the hangar gains a model for a type (so `modelForLiveryType(type)` returns it), the gallery uses it with no
change here.

### The fallback preview shapes

`demo/shapes.js` builds the fallback aircraft as smooth, closed solids from lofted cross-sections (superellipses
swept along the body with rounded noses and tails), airfoil-section wings, fins and rotor blades, and ellipsoids and
tubes for the small parts. Every solid is watertight and faces outward (`test/solids.test.mjs` welds each solid and
checks that every edge is shared by exactly two triangles), and every painted face follows the viewing rules
(`test/shapes.test.mjs`). They are plain data, so they also serve as a reference for laying out UV islands on your
own models: `buildAircraft(design, type, { basket })` returns the painted faces, plain parts and normals.

On round bodies (fuselage, cabin, tail boom, blimp envelope and gondola) each side picture runs from the top center
line to the bottom center line, so the left and right pictures meet in a mirrored seam along the top and the
bottom, the way balloon gores meet: no unpainted strip runs along a painted body. Only the rounded nose and tail caps
are plain, in the base color with the same finish as the paint (`LIVERY_FINISH`: roughness 0.45, metalness 0.05).

### Balloon baskets are optional

Games often bring their own basket (a wicker model with real texture). Skip the `balloon.basket` surface then and
paint only gore, crown and skirt. The gallery's **Show the basket** box (balloon only, on by default) previews both.

## Common mistakes

| Mistake | What you see | Fix |
| --- | --- | --- |
| The mask decoded as sRGB | Edges between paints look too dark or too light; blends are off. | Mark the mask as non-color / `NoColorSpace`. |
| Colors mixed as sRGB numbers | Muddy edges, wrong in-between colors. | Convert the paint colors to linear first (engines do this for color properties). |
| Mirrored registration text | Letters read backwards on one side. | Draw the registration after the paint, on its own, reading left to right on both sides. |
| A wrong or doubled flip | Stripes run the wrong way on one wing or side; tip art at the root. | Paint with UV01 and check the labels; apply flips once (in UVs or in the texture transform, not both). |
| A plain strip along the top of a body | The pattern stops short of the top and bottom; the strip shines differently. | Let the side pictures reach the center lines (they meet mirrored), and give plain parts `LIVERY_FINISH`. |
| Rotation ignored | The blimp's horizontal fins look sideways. | Use `resolveSurface().matrix` / `sourceUV`; repeat/offset alone cannot rotate. |
| Repeat everywhere | A thin line of the opposite edge shows along every border. | Clamp to edge; repeat U only for balloon gore, skirt and basket. |
| Clamp on the balloon gore | A visible seam or smeared column around the balloon. | Repeat in U for gore, skirt and basket; pad them in atlases. |
| PNGs from an old build | Art does not match the SVG. | `npm run build` again; the SVG is the source of truth. |
