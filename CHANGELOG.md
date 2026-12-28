# Changelog

## 0.1.8

- **Gallery thumbnails use the clean body.** Lewis Moten reported "preview images for patterns still show the blank
  spots for the aircraft id. i think it would be better if the SVG's would change color based on colors chosen."
  The build drew the thumbnails from the delivered `body.png` (with its plain registration area) and made the clean
  body only afterward. It now makes the clean body first and draws the airplane thumbnails from `body-clean.png`,
  the same default the 3D preview uses. In C01's thumbnail the registration box went from 100% white to 52%.
  The three designs flagged for review get their reviewed clean bodies too: O09 with its clean-body fix (the blue
  cell), O12 and UV01 as approved.
- **Thumbnails take on the chosen colors.** Each design and aircraft type also gets `thumbs/<type>-mask.webp`, a
  lossless mask (about 6 kB) of the same picture. The gallery paints the visible ones on a canvas with the mask math
  in linear light (new `paintMaskPixels`), loads off-screen ones as they scroll near, and repaints them when the
  palette or colors change. Key colors and Colorful use each design's own palette; custom and Shuffle colors go on
  every thumbnail. Weights are normalized, so anti-aliased edges blend the chosen colors and no pure key color can
  leak through. The key-color `thumbs/<type>.webp` stay as the fallback and for anyone using the files;
  `catalog.json` lists both (`thumbnails`, `thumbnailMasks`).
- **Pan the 3D view.** Lewis: "holding shift does not let me pan in liveries." The preview could only turn and zoom.
  Shift-drag, right-drag, middle-drag and a two-finger drag now pan in the screen plane (the model follows the
  pointer, at the same speed at any zoom), and double-click resets the framing. The view buttons change only the
  angle, and changing the pattern keeps the pan (as 0.1.7 keeps the zoom); a new aircraft type still reframes. A
  hint line under the view lists the controls. `preview.camera()` reports the target.
- **The blimp's top and bottom are painted, with the same shine.** Lewis: "top/bottom of blimp don't seem to get any
  of the pattern applied, and don't have the same shine." The preview shapes left plain base-color strips along the
  top and bottom of every painted body, and plain parts used roughness 0.5 against the paint's 0.45 and metalness
  0.05. Side pictures now run from the top center line to the bottom center line, so left and right meet in a
  mirrored seam like the balloon gores. This applies to the blimp envelope and gondola, the airplane nose and body,
  and the helicopter cabin, door and boom. Plain parts take the new `LIVERY_FINISH`, the same values
  `createLiveryMaterial` uses.
- Tests: unit tests for `paintMaskPixels`, for the thumbnail layout's clean-body choice, for the shared finish and
  for the wrapped sides. The browser test now covers recolored thumbnails (chosen primary present, no pure key
  colors, a painted registration box), per-design Colorful thumbnails, panning and reset, and the blimp's painted
  top and bottom center lines.

## 0.1.7

- **The camera stays put when you change the pattern.** Lewis Moten reported "every time i change the pattern in
  liveries, the camera zoom resets." Choosing another design, palette or registration now keeps your zoom and angle;
  the view only reframes the first time a design is shown or when you pick a different aircraft type (a balloon
  and a paraglider need different framing). `preview.camera()` reports the camera for tests; the browser test
  zooms, changes the pattern and checks the zoom is kept.

## 0.1.6

- **O32 Sweetheart revision 2.** Lewis Moten asked to "remove the middle hump from all hearts in this case": hearts
  that crossed a mirror fold merged with their own mirror image into a three-humped shape. Each merged pair is now
  one upright heart standing on the fold, sized to the shape that was visible: 13 hearts in 6 pictures (body 1,
  canopy 1, underside 1, skirt 3, basket 3, gore 4). Made with `scripts/unmerge-seam-hearts.mjs`; revision 1 is in
  git history.
- New design fields `revision` and `revisions` (FORMAT.md; validator error `E_REVISION`). `version` stays the format
  version.
- `liveries/delivered-svgs.json` fingerprints every design's delivered SVGs; `test/delivered-art.test.mjs` checks
  they are byte-identical, exempting only the pictures a revision names (O32's six, listed in the test).
- Batches and the clean-body review record the revision (outcome `revised`). Lewis has reviewed all 91 clean bodies.

## 0.1.5

- Gallery: "Original" now removes `body.clean` from the design it hands to the model. AvioWeave Hangar 0.6.2 follows
  docs/registration-interface.md and prefers `body.clean` when present, so the Original toggle kept showing the
  clean body on the Needle.

## 0.1.4

- Clean-body fixes from Lewis's review of `review/registration.html`. Corrections live in small per-design files,
  `liveries/<folder>/body.clean-fix.svg`, drawn in place of the removed overlay and clipped to it; the delivered
  SVGs are unchanged. Fixed: **O09 Pixel Patch** (a 2x2 white block at the seam gets a blue upper-right cell) and
  **C26 Streamliner** (the blue stripe's white gap is closed).
- Kept, because the same feature appears elsewhere on the design: O10 (the blue ribbon's corner, on every picture),
  O37 (doubled circles, also on the front of the body), O27 and C45 (arcs joining their mirror image, also on the
  skirt, basket and gore), O32 (a heart merged with its mirror image, also on the skirt and canopy), C32 (pointed
  oval band ends, also on the front of the body), O35 (joined curls and hanging triangles, also on the skirt and
  canopy). Approved as is: O12, UV01, C27, O25.
- `liveries/clean-body-review.json` records each outcome; the review page shows a "Reviewed" section with notes and
  original / clean / fixed crops.
- Tests: fixes change pixels only inside the overlay's footprint, use key colors only, and match the review notes;
  fixed designs are always in the byte-identical check.

## 0.1.3

- Two new designs in batch B2, adapted from the social preview (which Lewis Moten made with ChatGPT), for all five
  aircraft types: **O46 Rickrack** (yellow base, red lightning bolt along the side, black-and-yellow checkered fin)
  and **O47 Flying Geese** (navy base, cyan and lime shards growing aft into interlocking triangles and diamonds,
  sweeping up into a triangle-mosaic fin). Key-color SVGs like every design; the preview's colors are their
  colorful palettes. Drawn with the pattern through the registration area, so they need no clean body.
- `scripts/make-preview-designs.mjs` draws them; `registration-overlays.json` records `null` for bodies with no
  plain registration area.

## 0.1.2

- Clean body pictures: every design's body without its plain registration area (the overlay shape is left out, so
  the pattern underneath shows). Outside that shape's footprint the bytes equal the originals (tested on all 91).
  `npm run derive` records the overlays; the build makes `body-clean.svg`, `body-clean-mask.png`, `body-clean.png`
  and `review/registration.html` (before/after crops with a fill score; 3 flagged: O09, O12, UV01).
- Registration slots (registration version 1): the catalog describes where the registration goes
  (`registration.slots`, display UV, same rects as `bodyID`) and how to letter it: `backing` none / auto / panel,
  automatic text color by WCAG contrast (4.5:1), overrides. `bodyID` stays readable.
- Library: `registrationSlots`, `layoutRegistration`, `paintShares`, `chooseRegistrationStyle`.
- Gallery: clean bodies by default with an Original toggle, backing None / Auto / Panel, text color override, the
  chosen color and contrast shown; the fallback shapes letter the registration the same way.
- docs/registration-interface.md: the contract for models that draw the registration (AvioWeave Hangar).
- README banner (the social preview).

## 0.1.1 (first public release)

- Smooth, closed preview shapes for all five aircraft types (lofted bodies, airfoil wings and fins, rounded ends);
  a test checks every solid is watertight and faces outward.
- The balloon basket is optional in the gallery (on by default); games may bring their own basket.
- The published site leaves out the colorful-palette PNGs (paint the mask with the palette instead); about 147 MB
  instead of 218 MB. `npm run build -- --colorful` still makes them.
- Publishing: `npm run publish:pages` builds `dist/` and force-pushes it as a single-commit `gh-pages` branch;
  no GitHub Actions workflow.
- History was rebuilt so no commit contains a workflow file.

## 0.1.0 (private only)

- Tagged on the private Forgejo repository only, on a history that was later rebuilt; never published.
  90 designs, the paint factory gallery, the format spec, import/validate/build scripts.
