# AvioWeave livery format, version 2

This is the specification of an AvioWeave livery: what files a design has, what every field in `livery.json` means,
and how each flat picture lands on an aircraft. It is written for developers and artists who know nothing about
aircraft or shaders. The guides are [USING.md](USING.md) (put liveries on your own models) and
[CREATING.md](CREATING.md) (draw new ones).

`schemaVersion` 2 is the "Fleet" format: five aircraft types per design. Version 1 (airplane only, flips only) is
superseded; the library still reads a version 1 catalog, but validation and import accept version 2 only.

Contents: [Words](#words) · [Folder layout](#folder-layout) · [The key colors](#the-key-colors) ·
[The files of a picture](#the-files-of-a-picture) · [Masks](#masks) · [Pictures and sizes](#pictures-and-sizes) ·
[Surfaces](#surfaces) · [Display UV, flips, rotation and screenEdges](#display-uv-flips-rotation-and-screenedges) ·
[Diagrams per aircraft type](#diagrams-per-aircraft-type) · [livery.json fields](#liveryjson-fields) ·
[catalog.json](#catalogjson) · [The published site](#the-published-site) · [Selection message](#selection-message) ·
[Versioning](#versioning)

## Words

| Word | Meaning |
| --- | --- |
| livery | A paint scheme: the pattern of colors on an aircraft. One design = one livery. |
| paint | One of three colors a design is drawn with: **primary**, **accent** and **base** (the background). |
| asset (picture) | One flat rectangle of artwork, like the wing or the balloon gore. A design has 21. |
| surface (face) | One face of an aircraft, like "the pilot's left wing seen from above". A surface shows one asset, maybe mirrored or turned. |
| mask | A picture whose red, green and blue channels say how much primary, accent and base paint each pixel gets. |
| palette | A set of three colors for the three paints. Every design has "default" (the key colors) and "colorful" per aircraft type. |
| pilot's left / right | Left and right as seen by someone sitting in the aircraft facing forward. Never the viewer's left. |
| root / tip | Where a wing meets the body / the far end of the wing. |
| leading / trailing edge | The front edge of a wing (it meets the air first) / the back edge. |
| forward / aft | Toward the nose / toward the tail. |
| UV | Coordinates inside a picture: u across (0 = left, 1 = right), v down (0 = top, 1 = bottom), from the top-left corner. |

## Folder layout

```
liveries/
  catalog.json            every design in one file (made by `npm run catalog`; do not edit by hand)
  batches.json            where each batch of designs came from
  C01-Running-Stitch/     one folder per design: <ID>-<Name-With-Dashes>
    livery.json           the design's record (the source of truth, with the SVGs)
    wing.svg body.svg ... one SVG per asset (21 for the five aircraft types)
templates/<type>/<asset>.svg   blank drawing templates
```

PNGs are not stored in the repository. `npm run build` makes them from the SVGs (see
[The published site](#the-published-site)).

## The key colors

Every design is drawn in the same three colors, and its default palette is exactly these:

| Paint | Key color | Mask channel |
| --- | --- | --- |
| primary | red `#D71928` | R |
| accent | blue `#1548AC` | G |
| base | white `#FFFFFF` | B |

They are a **mask key**, not a style choice. Because every design uses the same red, blue and white, anyone (a
person, a script or an AI) can tell at a glance which shape gets which paint, and a mask can be made from any
design. Custom colors replace the key colors at render time; the "colorful" palette is one ready-made example.

## The files of a picture

Each asset has four files. Only the SVG is authoritative; the PNGs are made from it.

| File | What it is | Color space |
| --- | --- | --- |
| `wing.svg` | **Source of truth.** Vector art that paints with `var(--primary)`, `var(--accent)` and `var(--base)`, each with its key color as fallback, e.g. `style="fill:var(--primary,#D71928)"`. Inline it in a page and it follows the page's CSS variables. | sRGB |
| `wing.png` | The picture in the default palette (key colors). Ready to use as an ordinary color texture. | sRGB |
| `wing-colorful.png` | The picture in the colorful palette. Only made by `npm run build -- --colorful`; not on the published site (paint the mask with the palette instead). | sRGB |
| `wing-mask.png` | The mask (see below). | linear data |

When the same SVG is inlined several times in one page, make its `clipPath` IDs unique per copy.

## Masks

![paint = R x primary + G x accent + B x base](img/mask-math.svg)

- **R = primary, G = accent, B = base.** Each channel is "how much of that paint" from 0 to 255.
- **They add up to 1:** R + G + B = 255 at every pixel (within 2 levels).
- **Linear, non-color data.** Load it without sRGB conversion (three.js `NoColorSpace`, Blender "Non-Color",
  Unity "sRGB (Color Texture)" off, Godot "source color" hint off).
- **Anti-aliased edges are blends.** A pixel on the border between red and white is part red, part white, e.g.
  R = 102, B = 153. That is correct and keeps edges smooth.
- **Paint formula:** `paint = (R/255) * primary + (G/255) * accent + (B/255) * base`, with the three colors converted
  to linear light first.
- A mask is made by drawing the SVG with primary = `#FF0000`, accent = `#00FF00`, base = `#0000FF`.

## Pictures and sizes

![every stored picture to scale](img/source-pictures.svg)

| Type | Asset | Size (px) | Stored edges: left, right, top, bottom | U wrap | Notes |
| --- | --- | --- | --- | --- | --- |
| airplane | `wing` | 2048 x 768 | root, tip, leading, trailing | clamp | Both wings and both horizontal stabilizers, top and bottom. |
| airplane | `body` | 2048 x 512 | forward, aft, upper, lower | clamp | Fuselage side behind the cowling. Holds the registration box. |
| airplane | `nose` | 768 x 512 | forward, aft, upper, lower | clamp | Cowling side; nose then body make one continuous side. |
| airplane | `fin` | 1024 x 1024 | forward, aft, upper, lower | clamp | Vertical stabilizer; upper edge = its tip. |
| helicopter | `cabin` | 1536 x 768 | forward, aft, upper, lower | clamp | |
| helicopter | `door` | 768 x 768 | forward, aft, upper, lower | clamp | The same art as `cabin` from U 0.28 to 0.78 (layout.cabinDoorUV), for a separate door panel. |
| helicopter | `boom` | 2048 x 384 | forward, aft, upper, lower | clamp | Tail boom side. |
| helicopter | `helicopterFin` | 1024 x 1024 | forward, aft, upper, lower | clamp | |
| helicopter | `rotorTip` | 768 x 256 | inboard, tip, leading, trailing | clamp | Repeated on the outer part of every blade, U pointing outboard. |
| paraglider | `canopy` | 2048 x 640 | pilot's left, pilot's right, leading, trailing | clamp | The whole canopy from above: 32 cells. |
| paraglider | `underside` | 2048 x 640 | pilot's left, pilot's right, leading, trailing | clamp | The whole canopy from below, stored with the pilot's left at U = 0. |
| paraglider | `wingtip` | 512 x 640 | inboard, tip, leading, trailing | clamp | The canopy's outer quarter (U 0.75 to 1), for models with separate tips. |
| paraglider | `wingtipBottom` | 512 x 640 | inboard, tip, leading, trailing | clamp | The same from the underside. |
| paraglider | `harness` | 512 x 768 | forward, aft, upper, lower | clamp | Shared by both sides. |
| balloon | `gore` | 384 x 1536 | start, end, upper, lower | **repeat** | One vertical envelope panel; V = 0 meets the crown, V = 1 the skirt. First and last columns match. |
| balloon | `crown` | 768 x 768 | pilot's left, pilot's right, forward, aft | clamp | The top seen from above, centered at (0.5, 0.5). |
| balloon | `skirt` | 1024 x 384 | start, end, upper, lower | **repeat** | Wraps once around the base. |
| balloon | `basket` | 1024 x 512 | start, end, upper, lower | **repeat** | One panel per basket face. **Optional to use:** a game may bring its own basket model and skip this surface (designs still include it). |
| blimp | `envelope` | 2048 x 640 | forward, aft, upper, lower | clamp | Envelope side. |
| blimp | `blimpFin` | 1024 x 1024 | forward, aft, upper, lower | clamp | The vertical fin; turned a quarter for the horizontal fins. |
| blimp | `gondola` | 1024 x 512 | forward, aft, upper, lower | clamp | The cabin under the envelope. |

The paraglider also has a combined `canopy-strip.png` (2048 x 1280, plus `-colorful` and `-mask`): `canopy` in rows
0 to 639 and `underside` in rows 640 to 1279, both as stored. Sample the top face at `V/2` and the bottom face at
`0.5 + V/2`, after applying each face's own transform. It is made by the build, not drawn.

## Surfaces

The surface keys per aircraft type (the `types` field lists them for each design):

| Type | Surface keys |
| --- | --- |
| airplane (14) | `wing.{left,right}.{top,bottom}`, `horizontalStabilizer.{left,right}.{top,bottom}`, `nose.{left,right}`, `body.{left,right}`, `fin.{left,right}` |
| helicopter (10) | `helicopter.{cabin,door,boom,fin}.{left,right}`, `helicopter.rotorTip.{top,bottom}` |
| paraglider (8) | `paraglider.harness.{left,right}`, `paraglider.canopy.{top,bottom}`, `paraglider.wingtip.{left,right}.{top,bottom}` |
| balloon (4) | `balloon.gore`, `balloon.skirt`, `balloon.basket`, `balloon.crown` |
| blimp (10) | `blimp.{envelope,fin,gondola}.{left,right}`, `blimp.horizontalFin.{left,right}.{top,bottom}` |

The full table (asset, screenEdges, rotation and wrap of every key) is `AIRCRAFT_TYPES` in
[src/types.js](../src/types.js), also published as `types` in `catalog.json`.

## Display UV, flips, rotation and screenEdges

Each surface is described as you would **see it from outside the aircraft**:

1. **Look from outside.** Never from inside the aircraft.
2. **From above or below, the nose points to the top of the page**, even when you look up at the underside.
   (So from below, the pilot's left is on your right.)
3. **From the side, the roof is up.** (So on the pilot's left side the nose is on your left; on the right side it is
   on your right.)
4. **Left and right are the pilot's.**

That view has its own coordinates, **display UV**: u from 0 at the left to 1 at the right, v from 0 at the top to 1
at the bottom. A surface record says how the stored picture becomes that view:

- `rotationDegrees`: the stored picture is turned **clockwise** by this much first (0 or 90 in version 2).
- `flipU` / `flipV`: then it is mirrored left-right / top-bottom.
- `screenEdges`: the physical edge you then see at the screen's left, right, top and bottom, in that order.

To find the stored pixel for a display point, undo the steps in reverse: flips first, then the rotation.

```
if flipU: u = 1 - u
if flipV: v = 1 - v
rotationDegrees 90:  source = (v, 1 - u)      otherwise: source = (u, v)
```

As a matrix (each row dotted with `[u, v, 1]`), which is what `resolveSurface().matrix` returns and what a texture
transform needs when there is a rotation (plain repeat/offset can express flips only):

```
source.u = m[0][0] * u + m[0][1] * v + m[0][2]
source.v = m[1][0] * u + m[1][1] * v + m[1][2]
```

Example: `wing.left.top` has `flipU: true` and screenEdges `["tip", "root", "leading", "trailing"]`. The wing
picture is stored root on the left, tip on the right. Seen from above with the nose up, the pilot's left wing has
its tip on your left, so the picture is mirrored.

If your model's UVs already run the way the stored picture does on every face (for example root to tip on every
wing face), use the picture directly and skip the flips: do not mirror twice.

## Diagrams per aircraft type

In each figure the red arrow runs from the stored picture's left edge to its right edge, the blue arrow from its top
to its bottom, and the gray words name the physical edge on each side. They are drawn from the spec by
`scripts/make-figures.mjs`, so they cannot drift from it.

### Airplane

![airplane from above](img/airplane-top.svg)
![airplane from below](img/airplane-bottom.svg)
![airplane left side](img/airplane-left.svg)
![airplane right side](img/airplane-right.svg)

Nose and body form one continuous side at the same height: join nose then body for the left profile, and the
complete profile reversed for the right. On tapered bodies map the full height along each cross-section so the
aft trim stays whole.

### Helicopter

![helicopter left side](img/helicopter-left.svg)
![helicopter right side](img/helicopter-right.svg)
![helicopter rotor tip](img/helicopter-rotor.svg)

### Paraglider

![paraglider from above](img/paraglider-top.svg)
![paraglider from below](img/paraglider-bottom.svg)
![paraglider harness](img/paraglider-harness.svg)

### Balloon

![balloon pieces](img/balloon.svg)

Map one full gore picture to each gore (or multiply the circumference U by your gore count) and sample with repeat
in U and clamp in V. Use mipmaps; when packing gore, skirt or basket into an atlas, pad them so repeats do not bleed.

### Blimp

![blimp left side](img/blimp-left.svg)
![blimp right side](img/blimp-right.svg)
![blimp horizontal fins from above](img/blimp-fins-top.svg)
![blimp horizontal fins from below](img/blimp-fins-bottom.svg)

## The registration box

`bodyID` marks an area of each body side for the aircraft's registration (its tail number, like N123AW). It is in
display UV of the body alone (not the nose): `[minU, minV, maxU, maxV]`.

```json
"bodyID": { "left": [0.46, 0.23, 0.81, 0.73], "right": [0.19, 0.23, 0.54, 0.73], "format": "display UV [minU,minV,maxU,maxV]" }
```

The right box is the mirror of the left one. Only airplanes have a registration box in version 2. `bodyID` stays in
every livery.json and stays readable; new readers use the registration slots below, which the catalog builds from it.

## Registration slots (registration version 1)

The first designs painted the registration area plain base color, which reads as a large empty slab on a model.
Real aircraft letter the registration straight onto the scheme in a contrasting color, sometimes on a small panel.
So the format now **describes** the slot and leaves the drawing to the model. Every catalog record with a `bodyID`
carries:

```json
"registration": {
  "version": 1,
  "backing": "auto",
  "textColor": "auto",
  "minContrast": 4.5,
  "padding": 0.15,
  "textHeight": 0.5,
  "slots": {
    "body.left":  { "rect": [0.46, 0.23, 0.81, 0.73] },
    "body.right": { "rect": [0.19, 0.23, 0.54, 0.73] }
  }
}
```

| Field | Meaning |
| --- | --- |
| `version` | `1`, the version of this block. |
| `slots` | Surface key -> `{ rect }`. `rect` is `[minU, minV, maxU, maxV]` in that surface's **display UV** (seen from outside, u to the right, v down, 0..1); the same numbers as `bodyID`. |
| orientation | Not a field: text always reads along **+u** with its top toward **-v**, so it reads left to right from outside on both sides, although the paint itself is mirrored. |
| `textHeight` | Letter (capital) height as a share of the slot height. Letters shrink when the text plus its padding is wider than the slot. Centered in the slot. |
| `backing` | The default backing: `none` (letters straight on the paint), `auto` (none, unless the letters cannot reach `minContrast` on the paint under them: then a panel) or `panel` (always). |
| `padding` | A panel is a rounded rectangle in the **base** color around the actual text box, with this share of the letter height added on every side; corner radius a quarter of the panel height. |
| `textColor` | `auto` or a fixed `#RRGGBB`. Auto tries the design's primary, accent and base colors, then `#111111` and `#FFFFFF`, and takes the first whose WCAG contrast ratio reaches `minContrast` against **every** paint that is the largest share in at least 3% of the text box; if none does, the one with the best worst-case contrast. On a panel the text is chosen against the base color alone. |
| `minContrast` | The WCAG 2 contrast ratio to reach, `(L1 + 0.05) / (L2 + 0.05)` with relative luminance L: 4.5. |

Users and games may override `backing` and `textColor` per aircraft. `src/registration.js` implements all of it:
`registrationSlots`, `layoutRegistration`, `paintShares`, `chooseRegistrationStyle`. The exact contract for model
code is in [registration-interface.md](registration-interface.md).

### Clean body pictures

Because the letters are drawn on top, the build also makes a **clean** body for every design: the same picture with
its plain registration area painted over by the pattern again. Every first-batch body.svg made that area with one
base-colored shape drawn over the pattern; the clean picture leaves that shape out (recorded per design in
`liveries/registration-overlays.json`, found by `npm run derive`), so the pattern underneath shows. Outside that
shape's footprint every byte equals the original picture (tested). The originals are unchanged and stay the
provenance. In the published catalog:

```json
"assets": { "body": { "mask": "body-mask.png", "...": "...", "clean": { "vector": "body-clean.svg", "texture": "body-clean.png", "mask": "body-clean-mask.png" } } }
```

Use `assets.body.clean` when present (the gallery does by default) and fall back to the body's own files.
`review/registration.html` on the site shows every design before and after, with a fill score.

### Clean-body fixes (optional)

The art under the old plain registration area was never meant to be seen, so a design may carry a small correction
for its clean body: `liveries/<folder>/body.clean-fix.svg`. It is a standalone SVG in `body.svg`'s own coordinates
(`viewBox="0 0 100 40"`) holding a few shapes painted with the three CSS variables. The build draws those shapes in
place of the removed overlay (same coordinates and stacking) and clips them to the overlay's shape, so a fix can
never change anything outside the old plain area; `body.svg` itself stays exactly as delivered. Each fix is explained
in `liveries/clean-body-review.json` (`outcome`: `fixed`, `kept` or `approved`, with a note), and the review page
(`review/registration.html`) shows original, clean and fixed side by side.

## livery.json fields

Every design folder has one `livery.json`. File names inside it are relative to the folder.

| Field | Type | Required | Meaning | Example |
| --- | --- | --- | --- | --- |
| `id` | string | yes | Unique ID: 1-4 capital letters and 2-4 digits. Never reused. | `"C01"` |
| `name` | string | yes | The design's name. | `"Running Stitch"` |
| `batch` | string | yes in this repo (added by import) | The batch it came in (see `batches.json`). | `"B1"` |
| `collection` | string | yes | A group of designs. | `"Classic"` |
| `series` | string | yes | A smaller group inside a collection. | `"Stripes and cuffs"` |
| `sourceName` | string | no | The design's original name (kept from the source). | `"Pinstripe"` |
| `sourceFile` | string | no | The original file name (kept from the source). | `"01-Pinstripe.svg"` |
| `version` | number | yes | Format version of the record: `2`. Not the design's revision. | `2` |
| `revision` | number | no | The design's revision: `1` (or left out) as delivered, raised each time the art itself changes. | `2` |
| `revisions` | list | with `revision` above 1 | One entry per change: `revision`, `date`, `requestedBy`, `request`, `change` (what was done) and `changed` (the picture files). Earlier art stays in git history; `liveries/delivered-svgs.json` keeps the delivered fingerprints. | see O32 |
| `colors` | object | yes | The default paints, `{ primary, accent, base }` as `#RRGGBB`: the key colors. | `{"primary":"#D71928","accent":"#1548AC","base":"#FFFFFF"}` |
| `types` | object | yes | Aircraft type -> the surface keys this design paints for it. | `{"airplane":["wing.left.top", ...], ...}` |
| `aircraftPalettes` | object | yes | Aircraft type -> named palettes. `default` (key colors) and `colorful` are required; more names may be added. | `{"airplane":{"default":{...},"colorful":{"primary":"#00695C","accent":"#FFAD05","base":"#FFFFFF"}}}` |
| `assets` | object | yes | Asset name -> its files and size (below). | `{"wing":{...}}` |
| `surfaces` | object | yes | Surface key -> how it shows an asset (below). | `{"wing.left.top":{...}}` |
| `bodyID` | object | yes for airplanes | The registration box per side. | see above |
| `layout` | object | no | Extra placement facts: `canopy` (cells, wingtipU, strip files, rows, size), `cabinDoorUV`, `balloon` (repeatAxis, goreCount, vOrigin). | `{"cabinDoorUV":[0.28,0,0.78,1]}` |
| `orientation`, `coordinates` | string | no | The viewing rules in words (kept from the source). | |
| `mask` | object | no | The channel meaning in words. | `{"R":"primary","G":"accent","B":"base","colorSpace":"linear data"}` |
| `description` | string | no | Free text (the UV check uses it). | |

An asset record:

| Field | Type | Required | Meaning | Example |
| --- | --- | --- | --- | --- |
| `width`, `height` | number | yes | Pixel size; must match the table above. | `2048`, `768` |
| `vector` | string | yes | The SVG. | `"wing.svg"` |
| `texture` | string | yes | The default-palette PNG. | `"wing.png"` |
| `colorful` | string | yes in livery.json; left out of the published catalog | The colorful-palette PNG, when built. | `"wing-colorful.png"` |
| `mask` | string | yes | The mask PNG. | `"wing-mask.png"` |
| `paletteSource` | string | yes | Which aircraft type's palette paints this asset. | `"airplane"` |

A surface record:

| Field | Type | Required | Meaning | Example |
| --- | --- | --- | --- | --- |
| `asset` | string | yes | The asset it shows. | `"wing"` |
| `flipU`, `flipV` | boolean | yes | Mirror left-right / top-bottom after the rotation. | `true`, `false` |
| `rotationDegrees` | number | yes | Clockwise turn of the stored picture before the flips: 0 or 90. | `0` |
| `screenEdges` | string[4] | yes | Physical edges at screen left, right, top, bottom, seen from outside. | `["tip","root","leading","trailing"]` |
| `wrapU` | string | no (default `"clamp"`) | `"repeat"` for balloon gore, skirt and basket; V always clamps. | `"repeat"` |
| `instances` | string | no | How many times the face repeats on a model. | `"each blade"` |

## catalog.json

`liveries/catalog.json` is made from the design folders by `npm run catalog` (the build, import and validate scripts
run it too). It holds:

| Field | Meaning |
| --- | --- |
| `schemaVersion` | `2`. |
| `name`, `description`, `provenance`, `license` | About the collection. |
| `keyColors` | The three key colors. |
| `paletteNames` | `["default", "colorful"]`. |
| `assets` | Every asset's size, stored edges, palette source and wrap. |
| `types` | Every aircraft type's description and surfaces (asset, screenEdges, rotation, wrap). |
| `canopyStrip` | The combined paraglider strip's size, rows and file names. |
| `registrationVersion` | `1`: the version of the `registration` blocks (see "Registration slots"). |
| `batches` | Where each batch came from, with a design count. |
| `liveries` | Every design's full `livery.json` record plus `folder` (relative to `catalog.json`), `registration` (from `bodyID`) and `assets.body.clean` (the clean body files). |

The published site's `catalog.json` is the same with `folder` paths starting `liveries/`, plus `thumbnails` and
`thumbnailMasks` per design (aircraft type -> file) and `thumbnailSize` (see below).

## The published site

`npm run build` writes the site to `dist/` (git-ignored); GitHub Pages serves it at
`https://lewismoten.github.io/avioweave-liveries/`. These paths are stable within a schema version:

| Path (relative to the site root) | What |
| --- | --- |
| `catalog.json` | Every design; paths inside are relative to this file. |
| `build-info.json` | Package version, schema version, design count and byte totals. |
| (no colorful PNGs) | The site leaves out `<asset>-colorful.png` to stay small; its catalog has `"colorfulPNGs": false` and no `colorful` file names. Paint the mask with `aircraftPalettes.<type>.colorful`. |
| `liveries/<folder>/livery.json` | One design's record (paths relative to it). |
| `liveries/<folder>/<asset>.svg` | The source art. |
| `liveries/<folder>/<asset>.png` | Default palette (key colors), sRGB. |
| `liveries/<folder>/<asset>-mask.png` | The mask, linear data. |
| `liveries/<folder>/canopy-strip.png`, `-mask.png` | The paraglider canopy over underside. |
| `liveries/<folder>/thumbs/<type>.webp` | A small picture of the design for each aircraft type (fits 256 x 256, key colors on white). Made with the clean body when the design has one. |
| `liveries/<folder>/thumbs/<type>-mask.webp` | The same picture as a lossless mask (R = primary, G = accent, B = base; transparent around the pictures), to paint a thumbnail in any colors with `paintMaskPixels`, as the gallery does. |
| `src/index.js` | The library as an ES module. |
| `templates/<type>/<asset>.svg` | Blank drawing templates. |

`<folder>` is the catalog's `folder` value, e.g. `liveries/C01-Running-Stitch`. Find files through the catalog rather
than building folder names yourself.

## Selection message

The gallery's **Send to hangar** button tells other pages on the same origin which design the user chose. It posts
the message on a `BroadcastChannel` named **`avioweave-livery`** and stores the same JSON in `localStorage` under
**`avioweave.livery.selection`**, so an open page updates live and a page opened later can read the last choice.

```json
{
  "id": "C02",
  "type": "airplane",
  "palette": "custom",
  "colors": { "primary": "#0B6E4F", "accent": "#F2C14E", "base": "#14213D" },
  "registration": "NAVIO",
  "catalog": "https://lewismoten.github.io/avioweave-liveries/catalog.json",
  "sentAt": "2026-12-28T03:00:00.000Z"
}
```

| Field | Required | Meaning |
| --- | --- | --- |
| `id` | yes | The design ID (letters, digits, `-`, `_`; up to 32). |
| `type` | yes | One of `airplane`, `helicopter`, `paraglider`, `balloon`, `blimp`. |
| `palette` | yes | `default` (the key colors), `colorful` or `custom`. Readers should also accept `key` as `default`. |
| `colors` | only for `custom` | `{ primary, accent, base }` as `#RRGGBB`. |
| `registration` | no | Up to 8 capital letters, digits or `-` (airplanes). |
| `backing` | no | Registration backing: `none`, `auto` or `panel`. |
| `textColor` | no | Registration text color: `auto` or `#RRGGBB`. |
| `body` | no | `clean` (the clean body pictures, the default) or `original`. |
| `catalog` | no | The catalog the design came from. |
| `sentAt` | no | When it was sent (ISO 8601). |

Readers ignore fields they do not know. `src/selection.js` has `makeSelection`, `sendSelection`, `readSelection`
and `onSelection`.

## Versioning

`schemaVersion` (catalog) and `version` (each record) change only for **breaking** changes, ones that make a
correct reader of the old version draw something wrong or fail:

- removing or renaming a field, an asset, a surface key or an aircraft type;
- changing an asset's size, stored edges, a surface's screenEdges, or the meaning of flips, rotation or masks;
- changing a published path in the table above.

These are **not** breaking and keep the version: new designs and batches; new optional fields (such as
`registration` and `assets.body.clean`, added in package 0.1.2, which carry their own `version`); new palette names in
`aircraftPalettes`; new aircraft types or surfaces that old readers can skip; new published files.

The npm package follows semantic versioning on top: a new schema version is a new major version.
