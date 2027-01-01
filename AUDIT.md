# Audit (2027-01-01)

## npm placeholder (`0.0.0-stage`)
`npm view @avioweave/liveries versions` shows `0.0.0-stage, 0.1.8` — the
same npm-internal placeholder-publish artifact seen across this batch.
Confirmed cosmetic only: the public registry's `dist-tags.latest` is
`0.1.8` (the real content), verified directly against
`https://registry.npmjs.org/@avioweave%2fliveries`. `npm install
@avioweave/liveries` resolves the real package; npm versions are immutable
so the stray entry stays but is harmless.

## Git content: real, not a stub
Fresh `git clone` of `main` (HEAD `4826ffd`) confirms a fully built livery
("paint factory") library:
- 93 real designs under `liveries/` (`C01`-`C45` classic, `O01`-`O47`
  original, `UV01` check pattern), each with `livery.json` + per-surface
  color/mask/SVG art.
- `src/` — catalog, surface-matrix math, registration-slot/contrast logic,
  mask-paint math, selection/cross-site messaging.
- `docs/FORMAT.md`, `USING.md`, `CREATING.md` — a real spec + guides, not
  placeholders.
- `scripts/` — import/validate/build/publish pipeline (the live Pages site
  is a built `gh-pages` orphan branch, per the repo's own no-Actions
  convention).
- 144 MB repo (the art batches account for the size).

## Tests: real, passing
Fresh clone, `npm ci` + `npm test`:
```
tests 63
pass  62
fail  0
skipped 1
```
Covers design-art integrity (byte-identical delivered SVGs except tracked
revisions), the full surface/registration/contrast math, solid-closure and
normal-direction checks for every aircraft type (airplane, helicopter,
paraglider, balloon with/without basket, blimp), mask-paint correctness in
linear light, and all 5 runnable `examples/*.mjs` scripts. The 1 skip is
pre-existing, unrelated to this audit's changes (none were made).

## Live Pages demo: verified, no console errors
`https://avioweave.github.io/liveries/` — Pages status `built` (source:
`gh-pages` branch), HTTP 200. Loaded with a persistent console/error hook
(CDP `Page.addScriptToEvaluateOnNewDocument`, survives reloads): zero errors
on initial load, and zero errors cycling through all 5 aircraft types
(Airplane, Helicopter, Paraglider, Balloon, Blimp) with the catalog showing
"93 of 93 designs". The cross-site "Shown on AvioWeave Hangar's Needle
model" banner confirms the runtime catalog fetch against the live hangar
demo succeeds (no CORS/404 — both are public now).

## Bugs found
None. No fixes needed this pass.

## Items for Lewis's decision
- None beyond the harmless npm `0.0.0-stage` placeholder noted above.
