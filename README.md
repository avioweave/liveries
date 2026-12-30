<a href="https://avioweave.github.io/"><img src="https://avioweave.github.io/brand/avioweave-icon-rounded.svg" width="32" height="32" alt="AvioWeave" align="left"></a>

# AvioWeave Liveries

<img src="icon.svg" width="72" height="72" alt="icon" align="right">


![AvioWeave Liveries: From browser to cockpit](docs/social-preview-640.jpg)

AvioWeave Liveries. Part of the AvioWeave family of browser-based flight simulator peripherals. AvioWeave is a
collection of open-source libraries that connects physical flight simulator hardware to web browsers, enabling
cross-platform cockpit integration without manufacturer-specific desktop software.

**See the family together:** [AvioWeave Sim](https://github.com/avioweave/sim) is a browser sim where you drive and fly a real county (Warren County, Virginia). Live demo: https://avioweave.github.io/sim/ All AvioWeave libraries: https://github.com/avioweave and https://avioweave.github.io/

**Docs: [Format spec](docs/FORMAT.md) · [Using liveries on your models](docs/USING.md) ·
[Creating new liveries](docs/CREATING.md)** · Gallery: https://avioweave.github.io/liveries/

This package holds **92 paint schemes for five kinds of aircraft** (airplane, helicopter, paraglider, hot-air
balloon and blimp), a searchable gallery to try them (the "paint factory"), a small library to load them and paint
three.js models with them, and tools to check and add new designs. Plain JavaScript modules, no dependencies.

## What a livery is

A **livery** is the paint scheme of an aircraft: the stripes, curves and patches of color on its body, wings and tail.
Airlines and owners paint their aircraft so they are recognizable from far away.

Here each design is drawn as a set of **flat pictures**, one per part of the aircraft (the wing, the body side, the
balloon's panel ...), using just **three paints**:

- **primary** (drawn in red `#D71928`): the main color of the stripes;
- **accent** (drawn in blue `#1548AC`): the second color, for thin lines and details;
- **base** (drawn in white `#FFFFFF`): the background.

Red, blue and white are the **key colors**: every design is drawn in exactly these so anyone can see which shape
gets which paint. From them the build makes a **mask** for every picture, and the mask lets you repaint the same
design in any three colors of your choice. Every design also has a ready-made **colorful** palette per aircraft
type.

The same pictures fit any model, because the format says exactly how each picture lands on each face (which edge is
the wing tip, which side is the pilot's left, which pictures are mirrored or turned). That is the
[format spec](docs/FORMAT.md).

## The paint factory

Open `index.html` through a web server (`npx http-server`, or any static server), or the published gallery. Search by
name, ID, series or the design's previous motif name, filter by collection and series, and pick a design to see it in
3D. Choose the aircraft type, then **Key colors**, **Colorful** or your own colors (three color pickers, or
**Shuffle** for a random readable scheme, often on a dark or colored base); the thumbnails follow (each design in its
own palette for Key colors and Colorful, your colors on all of them for custom and Shuffle). For balloons, **Show the basket** turns the (optional) basket on
or off. Type a registration for airplanes; it is
lettered on top of the paint on both sides and reads correctly on both, in a color picked for contrast, with a
backing of **None**, **Auto** (a panel only when needed) or **Panel**. Designs show their clean body by default
(the pattern without the old plain registration area); **Original** shows them as delivered. Drag to turn the view, Shift-drag or right-drag to pan (two fingers on a
touch screen), the wheel to zoom and double-click to reset. **Copy JSON** and **Download** give you
the design and colors; **Send to hangar** shows it in an open AvioWeave Hangar tab.

The 3D view uses [AvioWeave Hangar](https://github.com/avioweave/hangar)'s real models when it can reach
them on the same origin (today the Needle for airplanes), and its own smooth, closed preview shapes otherwise, so it always works on
its own. Details in [USING.md](docs/USING.md#previewing-on-avioweave-hangar-models).

## Surface map

The four airplane pictures, stored this way, are mirrored onto the eight wing and stabilizer faces, both nose and
body sides and both fin sides:

![The airplane seen from above](docs/img/airplane-top.svg)
![The airplane's left side](docs/img/airplane-left.svg)

All 21 pictures, to scale:

![Every stored picture](docs/img/source-pictures.svg)

The other types (helicopter, paraglider, balloon, blimp) have their own diagrams in
[FORMAT.md](docs/FORMAT.md#diagrams-per-aircraft-type).

## Mask math

![paint = R x primary + G x accent + B x base](docs/img/mask-math.svg)

A mask's red, green and blue channels say how much primary, accent and base paint each pixel gets; they always add
up to 255. With the three colors in linear light:

```
paint = (R / 255) * primary + (G / 255) * accent + (B / 255) * base
```

Load masks as **non-color data** (no sRGB conversion) and clamp them at the edges (balloon gore, skirt and basket
repeat across).

## Use it in three.js

```js
import * as THREE from 'three'
import { loadCatalog, resolveSurface, createLiveryMaterial } from '@avioweave/liveries'

const catalogURL = 'https://avioweave.github.io/liveries/catalog.json'
const catalog = await loadCatalog(catalogURL)
const design = catalog.liveries.find(entry => entry.id === 'C01')
const surface = resolveSurface(design, 'wing.left.top', catalogURL)
const mask = await new THREE.TextureLoader().loadAsync(surface.mask)
leftWingTop.material = createLiveryMaterial(THREE, { mask, surface, colors: { primary: '#0B6E4F', accent: '#F2C14E', base: '#14213D' } })
```

The library never imports three.js; you pass `THREE` in. Step by step, plain three.js without the library, other
engines, UV layout and the UV check pattern: [USING.md](docs/USING.md).

| Export | What it does |
| --- | --- |
| `loadCatalog(url)` | Fetch `catalog.json` (current or older shape) and return `{ schemaVersion, types, batches, liveries }`. |
| `findLiveries(catalog, { text, collection, series, aircraftType, batch })` | Search and filter designs. |
| `resolveSurface(design, key, catalogURL, palette)` | File URLs, size, colors, wrap mode and the display-to-source transform (`sourceUV`, `matrix`) for one face. |
| `createLiveryMaterial(THREE, { mask, colors, surface })` | A lit three.js material that mixes the three paints from a mask. `setLiveryColors` recolors it. |
| `registrationSlots`, `layoutRegistration`, `chooseRegistrationStyle`, `paintShares` | Where and how to letter the registration: slots, layout, text color by WCAG contrast, backing panel ([details](docs/registration-interface.md)). |
| `designPalettes(design, type)` | Key colors, colorful and any other palettes. |
| `recolorSvg`, `maskSvg`, `svgToCanvas`, `loadMaskCanvas` | Use the SVGs directly (no build step). |
| `paintMaskPixels(rgba, colors)` | Paint mask pixels (an `ImageData`'s data) in three colors with the mask math: how the gallery's thumbnails follow the chosen colors. |
| `LIVERY_FINISH` | The paint's roughness and metalness; give plain parts in the base color the same so they shine alike. |
| `shuffleColors()` | A random, readable color scheme. |
| `sendSelection`, `onSelection`, `readSelection` | The gallery's "Send to hangar" message. |
| `validateLivery(record)` | Check a design against the format. |

## Published files

`npm run build` writes the site to `dist/`; `npm run publish:pages` pushes it to GitHub Pages as a single-commit
`gh-pages` branch (replaced on every publish). To clone only the source, skip that branch:
`git clone --single-branch https://github.com/avioweave/liveries.git`. Stable paths (details in
[FORMAT.md](docs/FORMAT.md#the-published-site)):

```
catalog.json                                   every design, paths relative to this file
liveries/<folder>/livery.json                  one design
liveries/<folder>/<asset>.svg                  source art
liveries/<folder>/<asset>.png                  key colors (sRGB)
liveries/<folder>/<asset>-mask.png             mask (linear data)
liveries/<folder>/canopy-strip.png, -mask.png  paraglider canopy over underside
liveries/<folder>/body-clean.svg, -mask.png    the clean body (no plain registration area), body-clean.png
liveries/<folder>/thumbs/<type>.webp           256 px picture per aircraft type (key colors, clean body)
liveries/<folder>/thumbs/<type>-mask.webp      the same as a mask, to paint in any colors
review/registration.html                       every clean body before and after, with its fill score
src/index.js                                   this library
templates/<type>/<asset>.svg                   blank drawing templates
```

## Adding designs

New batches drop in with one command; nothing is overwritten and every problem is reported:

```
npm run import -- path/to/new-batch.zip --batch B2 --batch-name "Second batch" --provenance "Who made it, how"
```

How to draw compatible designs (templates, rules, every check explained, an AI prompt template):
[CREATING.md](docs/CREATING.md).

## Repository layout

| Path | What |
| --- | --- |
| `liveries/` | The designs: one folder each with `livery.json` and its SVGs (the source of truth), plus `catalog.json` and `batches.json`. |
| `src/` | The library (ES modules, no dependencies). |
| `index.html`, `demo/` | The paint factory gallery and its simple preview shapes; `demo/vendor/` holds three.js (MIT). |
| `scripts/` | `build`, `import`, `validate`, `catalog`, `figures` (templates, the UV check, doc diagrams) and `docs` (copies examples into the docs). |
| `templates/` | Blank drawing templates per picture. |
| `docs/` | The format spec, the guides and their figures. |
| `examples/` | The code shown in the docs; the tests run it. |
| `test/` | `npm test` (unit) and `test/browser-demo.mjs` (the gallery in a real browser). |

Only SVGs and JSON are committed. The PNGs are drawn from the SVGs by `npm run build`, which matches the PNGs of
the original delivery to a fraction of a level (see [docs/png-regeneration.md](docs/png-regeneration.md)). That keeps
the repository small.

## Scripts

| Command | What |
| --- | --- |
| `npm test` | Unit tests: library, catalog integrity, preview geometry, import, docs examples. |
| `npm run build` | Make `dist/` (PNGs, thumbnails, the public catalog, the gallery). |
| `npm run publish:pages` | Build and publish `dist/` as the `gh-pages` branch (checks sizes and forbidden strings first). |
| `npm run validate` | Check every design, rendering every mask. |
| `npm run import -- <zip-or-folder>` | Add a batch. |
| `npm run catalog` | Rebuild `liveries/catalog.json`. |
| `npm run derive` | Find each design's plain registration overlay for the clean bodies (`liveries/registration-overlays.json`). |
| `npm run figures` | Redraw the templates, the UV check livery and the doc diagrams. |
| `npm run docs` | Copy `examples/` into the docs. |
| `npm run test:browser -- <url>` | The gallery in Chromium (Playwright). |

## Provenance

The first 90 designs (batch B1) were generated with ChatGPT by Lewis Moten. He asked for an unknown aircraft shape painted in base,
primary and accent colors with room for the aircraft's identity, then had the paint adapted to rectangular surfaces
and, in the second delivery ("Fleet", format version 2), extended to helicopter, paraglider, balloon and blimp.

- **Classic** (C01-C45) follows the red and blue classic sheets and uses the original vector motifs.
- **Original** (O01-O45) follows the original collection, including its own nine classic designs; its motifs were
  redrawn from illustrated designs and can differ in detail.
- **O46 Rickrack** and **O47 Flying Geese** (batch B2) are adapted from the AvioWeave Liveries social preview
  (`docs/social-preview.jpg`), which Lewis Moten made with ChatGPT: the yellow plane (red lightning bolt,
  checkered fin) and the dark blue plane (cyan and lime shards, mosaic fin), drawn as SVG for every aircraft type by
  `scripts/make-preview-designs.mjs`. The preview's colors are their colorful palettes.
- **Revisions:** O32 Sweetheart is at revision 2. Lewis Moten asked to "remove the middle hump from all hearts in
  this case": hearts that merged with their mirror image on a fold became single upright hearts. Each design's
  `revisions` say what changed and why; the delivered art is in git history and fingerprinted in
  `liveries/delivered-svgs.json`.
- `sourceName` and `sourceFile` keep each design's original name and file; `batches.json` records each delivery.
- The UV check pattern (UV01), the templates and the diagrams were drawn for this repository.
- three.js (`demo/vendor/`) is MIT licensed by the three.js authors; see `demo/vendor/three-LICENSE`.
- PNG rendering uses [sharp](https://sharp.pixelplumbing.com/) (Apache-2.0) with librsvg at build time only.

## License

MIT, copyright Lewis Moten. See [LICENSE](LICENSE).
