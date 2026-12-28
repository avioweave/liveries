# Changelog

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
