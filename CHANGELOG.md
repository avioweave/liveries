# Changelog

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
