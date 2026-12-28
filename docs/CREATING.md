# Creating AvioWeave liveries

How to draw a new design that works everywhere the others do: the templates, the rules, how to check your work, and
a prompt for AI tools. The exact format is in [FORMAT.md](FORMAT.md).

Contents: [What you make](#what-you-make) · [Templates](#templates) · [Drawing rules](#drawing-rules) ·
[Export](#export) · [livery.json](#liveryjson) · [Masks and PNGs](#masks-and-pngs) ·
[Check and import](#check-and-import) · [What the checks mean](#what-the-checks-mean) ·
[An AI prompt](#an-ai-prompt) · [Checklist](#checklist)

## What you make

A design is one folder:

```
N01-My-Design/
  livery.json        name, palettes, and how each picture lands on each aircraft (copy one and edit it)
  wing.svg body.svg nose.svg fin.svg                         airplane
  cabin.svg door.svg boom.svg helicopterFin.svg rotorTip.svg  helicopter
  canopy.svg underside.svg wingtip.svg wingtipBottom.svg harness.svg   paraglider
  gore.svg crown.svg skirt.svg basket.svg                     balloon
  envelope.svg blimpFin.svg gondola.svg                       blimp
```

Draw in the three key colors only: **red `#D71928` = primary, blue `#1548AC` = accent, white `#FFFFFF` = base**.
They are the mask key: everybody (and every script) can see which shape gets which paint. Users choose their own
colors later; you never need to.

You may make a design for fewer aircraft types: list only those in `types` and include only their pictures.

## Templates

Blank templates, one per picture, with every edge labeled the way the picture is **stored** and the airplane's
registration box outlined:

| Type | Templates |
| --- | --- |
| airplane | [wing](../templates/airplane/wing.svg) · [body](../templates/airplane/body.svg) · [nose](../templates/airplane/nose.svg) · [fin](../templates/airplane/fin.svg) |
| helicopter | [cabin](../templates/helicopter/cabin.svg) · [door](../templates/helicopter/door.svg) · [boom](../templates/helicopter/boom.svg) · [helicopterFin](../templates/helicopter/helicopterFin.svg) · [rotorTip](../templates/helicopter/rotorTip.svg) |
| paraglider | [canopy](../templates/paraglider/canopy.svg) · [underside](../templates/paraglider/underside.svg) · [wingtip](../templates/paraglider/wingtip.svg) · [wingtipBottom](../templates/paraglider/wingtipBottom.svg) · [harness](../templates/paraglider/harness.svg) |
| balloon | [gore](../templates/balloon/gore.svg) · [crown](../templates/balloon/crown.svg) · [skirt](../templates/balloon/skirt.svg) · [basket](../templates/balloon/basket.svg) |
| blimp | [envelope](../templates/blimp/envelope.svg) · [blimpFin](../templates/blimp/blimpFin.svg) · [gondola](../templates/blimp/gondola.svg) |

On the published site they are at `templates/<type>/<asset>.svg`. Each template has a `paint` group (start drawing
there) and a gray `guides` group: **delete the guides group before export.**

How each stored picture is turned and mirrored onto the aircraft is shown in FORMAT.md, "Diagrams per aircraft
type". You never draw mirrored copies: the left and right sides reuse one picture.

## Drawing rules

1. **Fill the whole rectangle.** Start with a full-size base rectangle; no transparency anywhere.
2. **Only three paints.** Every fill and stroke uses `var(--primary,#D71928)`, `var(--accent,#1548AC)` or
   `var(--base,#FFFFFF)` (in a `style` attribute). No other colors, gradients, opacity, filters, images or text.
3. **Let the pattern run through the registration box.** On `body.svg` the area from U 0.46 to 0.81 and V 0.23 to
   0.73 is where the registration is lettered, but models draw the letters ON TOP in a contrasting color (with a
   small panel when needed; see [FORMAT.md](FORMAT.md#registration-slots-registration-version-1)). Do not leave it
   plain: a big empty area reads as a white slab on the model. Simple, calm paint there reads best. (The first
   batch did leave it plain; the build makes clean bodies for those.) The box is outlined in the body template.
4. **No windows, outlines, numbers or hardware.** Those belong to the 3D model.
5. **Nose and body are one side.** `nose.svg` (768 wide) then `body.svg` (2048 wide) make one continuous 2816 x 512
   side picture, same height; stripes must line up at the join.
6. **The door is a crop.** `door.svg` must show exactly what `cabin.svg` shows from U 0.28 to 0.78, full height.
7. **Repeating pictures must match at the sides.** `gore`, `skirt` and `basket` repeat left to right: whatever leaves
   the right edge comes back at the left edge. Make the first and last columns identical.
8. **The wingtip pictures are quarters.** `wingtip` is the outer quarter (U 0.75 to 1) of `canopy`; `wingtipBottom`
   the outer quarter of `underside`.
9. **The wing picture also paints the horizontal stabilizers**, and `blimpFin` also paints the blimp's horizontal
   fins (turned a quarter). Keep their art readable at any size.
10. **Room for identity.** Leave clear base areas where an owner could add a name or number.

## Export

From any vector tool (Inkscape, Illustrator, Affinity, Figma):

1. Delete the `guides` group.
2. Make sure the document is exactly the template's size, e.g. `width="2048" height="768"`; the `viewBox` may be
   anything (`preserveAspectRatio="none"` is fine).
3. Export plain SVG (Inkscape: "Plain SVG"; Illustrator: presentation attributes are fine).
4. Replace the exported colors with the variables, for example with find and replace:
   `fill="#D71928"` -> `fill="#D71928" style="fill:var(--primary,#D71928)"`, and the same for `#1548AC` (accent) and
   `#FFFFFF` (base), for both `fill` and `stroke`.
5. Name the file after the picture: `wing.svg`, `body.svg`, ...

## livery.json

Copy `liveries/C01-Running-Stitch/livery.json` and change:

- `id` (pick an unused one, like `N01`), `name`, `collection`, `series`;
- `sourceName` / `sourceFile` if your design has an earlier name;
- `aircraftPalettes.<type>.colorful`: a colorful palette of your choice for each type; keep `default` as the key colors.

Leave `assets`, `surfaces`, `types`, `bodyID` and `layout` as they are: they describe the aircraft, not your art.
`batch` is added by the import.

## Masks and PNGs

You do not make PNGs. `npm run build` draws every mask (primary as `#FF0000`, accent as `#00FF00`, base as
`#0000FF`) and both color PNGs from your SVGs, 4x supersampled for smooth edges. If you made PNGs anyway, the
import compares them with the SVG and reports any difference; the SVG wins.

## Check and import

```
npm install
npm run validate -- path/to/your-folder-or.zip     check only (the same as import --dry-run)
npm run import -- path/to/your-folder-or.zip --batch B2 --batch-name "My batch" --provenance "Drawn by ... in Inkscape"
npm run validate                                    check every design in the repository
npm run build                                       make the PNGs and the site in dist/
```

The import finds every folder with a `livery.json` (in a folder or a zip, nested up to three levels), checks each
design, copies the good ones (livery.json and SVGs) into `liveries/`, rebuilds the catalog and writes a Markdown
report to `import-reports/`. It never overwrites an existing design: a taken ID is rejected, and a design that is
identical to one already in the repository is listed as "already here". Errors reject a design; warnings and notes
are listed but do not reject it, so nothing odd goes unnoticed.

## What the checks mean

| Code | Kind | Meaning and fix |
| --- | --- | --- |
| `E_JSON` | error | livery.json is not valid JSON. Fix the syntax (a missing comma or quote). |
| `E_FIELD_MISSING` | error | A required field is missing (the message names it). Copy it from an existing design. |
| `E_VERSION` | error | `version` is missing or not 2. Version 1 designs (airplane only) must be converted. |
| `E_ID_FORMAT` | error | The ID is not 1-4 capital letters and 2-4 digits. |
| `E_ID_DUPLICATE` | error | The ID is already used (in the repository or earlier in the batch). Pick another. |
| `E_BATCH` | error | No batch, or a batch with characters other than letters, digits and dashes. Pass `--batch`. |
| `E_FOLDER_EXISTS` | error | A folder with that name is already in `liveries/`. |
| `E_COLOR_FORMAT` | error | `colors` is not three `#RRGGBB` values. |
| `E_TYPES` | error | `types` lists nothing. |
| `E_AIRCRAFT_TYPE` | error | An unknown aircraft type. Use airplane, helicopter, paraglider, balloon or blimp. |
| `E_TYPE_SURFACES` | error | `types.<type>` does not list a surface the type needs. |
| `E_PALETTE` | error | `aircraftPalettes.<type>` is missing, or a palette is not three `#RRGGBB` colors. |
| `E_PALETTE_SOURCE` | error | An asset takes its palette from the wrong aircraft type. |
| `E_SURFACE_MISSING` | error | A surface record is missing. |
| `E_SURFACE_ASSET` | error | A surface uses the wrong picture. |
| `E_ROTATION` | error | A surface's `rotationDegrees` differs from the spec (0, or 90 for the blimp's horizontal fins). |
| `E_FLIP_TYPE` | error | `flipU` / `flipV` are not `true` or `false`. |
| `E_WRAP` | error | `wrapU` is wrong: `repeat` for balloon gore, skirt and basket, otherwise `clamp`. |
| `E_ORIENTATION` | error | `screenEdges` break the viewing rules (outside view, nose up from above and below, roof up from the side, pilot's left and right). |
| `E_FLIP_EDGES` | error | The flips and rotation do not produce the stated `screenEdges`. One of them is wrong. |
| `E_FLIP_PAIR` | error | A left and right surface are not mirror images (same picture and flipV, opposite flipU). |
| `E_BODYID` | error | The registration box is missing or not four numbers 0 to 1 with min < max. |
| `E_ASSET_MISSING` | error | A picture the aircraft types need is missing from `assets`. |
| `E_ASSET_SIZE` | error | A picture's width or height differs from the spec. |
| `E_FILE_MISSING` | error | A named SVG file is not in the folder. |
| `E_SVG_SIZE` | error | The `<svg>` tag's `width` / `height` differ from the picture size. |
| `E_SVG_FIXED_COLOR` | error | A shape uses a fixed color instead of one of the three variables. |
| `E_SVG_IMAGE` | error | The SVG embeds an image. Draw with shapes only. |
| `E_SVG_SCRIPT` | error | The SVG contains a script or event handler. |
| `E_RENDER` | error | The SVG could not be drawn (the message says why). |
| `E_MASK_SUM` | error | Mask pixels do not add up to 1: something is transparent, semi-transparent or a fourth color. |
| `E_PNG_SIZE` | error | A shipped PNG has the wrong size. |
| `W_UNKNOWN_FIELD` | warning | A field this format does not know. It is kept but unused; check for typos. |
| `W_NOT_KEY_COLORS` | warning | `colors` or a default palette is not the key colors. |
| `W_COLORFUL_SAME` | warning | The colorful palette equals the default. |
| `W_EXTRA_SURFACE` / `W_EXTRA_ASSET` / `W_EXTRA_PALETTE` | warning | Something not used by any listed type. |
| `W_FILE_NAME` | warning | A file is not named the usual way (`wing.svg`, `wing.png`, `wing-colorful.png`, `wing-mask.png`). |
| `W_BODYID_MIRROR` | warning | The right registration box is not the mirror of the left. |
| `W_NO_CLEAN_BODY` | warning (validate) | No plain registration overlay is recorded for an airplane design. Fine when the body has no plain area (the new rule); otherwise run `npm run derive`. |
| `E_CLEAN_BODY` | error (validate) | The recorded overlay is no longer exactly once in body.svg. Run `npm run derive -- <ID>`. |
| `E_REVISION` | error | `revision` or `revisions` is malformed, or they disagree. A design whose art changed after delivery needs `revision` 2 or more and a `revisions` entry naming the changed pictures. |
| `W_LAYOUT` | warning | `layout` is missing a part or differs from the usual values. |
| `W_SVG_NO_BASE` | warning | An SVG never uses the base paint. |
| `W_WRAP_SEAM` | warning | A repeating picture's first and last columns differ: a seam will show. |
| `W_PNG_DIFFERS` | warning | A shipped PNG does not match its SVG. The SVG wins; the build remakes the PNG. |
| `W_STRIP_MISMATCH` | warning | A shipped canopy strip is not canopy over underside. The build remakes it. |
| `W_EXTRA_FILE` | warning | A file in the design folder that is not part of the design; it is not imported. |
| `E_CATALOG_STALE` | error (validate) | `liveries/catalog.json` is out of date. Run `npm run catalog`. |

## An AI prompt

Lewis's first batches were made with ChatGPT by asking for an unknown aircraft shape with base, primary and accent
colors and room for the aircraft's identity, then adapting the paint to rectangles. This prompt asks for output in
this format directly; paste it into an image or vector AI and fill in the brackets.

```text
Design a new aircraft livery (paint scheme) called "[NAME]" in the style of [STYLE, e.g. 1960s airline stripes].
Output SVG files only, one per surface, each a complete opaque rectangle of exactly the stated pixel size.

Paint with exactly three colors and nothing else, as CSS variables with these fallbacks:
  primary = style="fill:var(--primary,#D71928)"  (red)
  accent  = style="fill:var(--accent,#1548AC)"   (blue)
  base    = style="fill:var(--base,#FFFFFF)"     (white, the background; start with a full-size base rectangle)
No other colors, no gradients, no transparency, no text, no images, no windows, outlines, numbers or hardware.

The registration is lettered on top of body.svg in the area from 46% to 81% across and 23% to 73% down: keep the
pattern going there (no plain white panel), preferably calm and simple so letters stay readable.

Surfaces (stored orientation: left, right, top, bottom edges):
  Airplane
    wing.svg 2048x768: root (at the body), tip, leading edge, trailing edge. Also used for the tail's horizontal stabilizers.
    nose.svg 768x512 and body.svg 2048x512: forward, aft, upper, lower. Nose then body is ONE continuous side
      (2816x512 together); stripes must line up at the join.
    fin.svg 1024x1024: forward, aft, upper (the fin's tip), lower.
  Helicopter
    cabin.svg 1536x768: forward, aft, upper, lower.
    door.svg 768x768: exactly the cabin's art from 28% to 78% across, full height.
    boom.svg 2048x384 (tail boom) and helicopterFin.svg 1024x1024: forward, aft, upper, lower.
    rotorTip.svg 768x256: inboard, tip, leading edge, trailing edge.
  Paraglider
    canopy.svg 2048x640 (from above) and underside.svg 2048x640 (from below): pilot's left, pilot's right, leading,
      trailing; 32 cells across.
    wingtip.svg 512x640 and wingtipBottom.svg 512x640: the outer quarter (75% to 100% across) of canopy and underside.
    harness.svg 512x768: forward, aft, upper, lower.
  Balloon
    gore.svg 384x1536: one vertical envelope panel, crown at the top, skirt at the bottom; it repeats around the
      balloon, so the left and right edges must match exactly.
    crown.svg 768x768: the top seen from above, centered.
    skirt.svg 1024x384 and basket.svg 1024x512: repeat left to right; left and right edges must match.
  Blimp
    envelope.svg 2048x640, gondola.svg 1024x512, blimpFin.svg 1024x1024: forward, aft, upper, lower.

Make the design recognizable on every surface, with more variety than a single stripe on the back half of the body.
Then give a second "colorful" palette (three #RRGGBB colors: primary, accent, base) for each aircraft type.
```

Put the SVGs in a folder with a copied `livery.json` (above), then run `npm run validate -- <folder>`.

## Checklist

- [ ] Every SVG is the exact size from the table and fills the whole rectangle.
- [ ] Only `var(--primary)`, `var(--accent)` and `var(--base)` paints, with the key colors as fallbacks.
- [ ] The guides group is deleted; no text, images, gradients, opacity or filters.
- [ ] The pattern continues through the registration box on `body.svg` (no plain panel there).
- [ ] Nose and body line up at the join; the door matches the cabin crop; wingtips match the canopy quarters.
- [ ] Gore, skirt and basket match at their left and right edges.
- [ ] `livery.json` has a new unique `id`, a `name`, `collection`, `series` and a colorful palette per type.
- [ ] `npm run validate -- <folder>` reports no errors, and you have read every warning.
- [ ] You looked at it in the gallery (`npm run build`, then open `dist/index.html` through a local web server) on
      every aircraft type, from the left, right, top and bottom.
- [ ] You can say where the design came from (provenance) for the batch notes.
