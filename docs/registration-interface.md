# Registration interface for models (registration slot version 1)

For AvioWeave Hangar (the Needle) and any other model that shows an aircraft's registration. The model draws the
registration and its optional backing panel itself, from the slot data in the liveries catalog. The paint no longer
leaves a plain white area for it. Reference implementation: `src/registration.js` in this package (pure functions,
no three.js) and `drawRegistration` in `demo/preview.js`.

## 1. Which paint to show

Body pictures come in two versions. Use the clean one by default:

```js
const body = record.assets.body
const mask = body.clean?.mask ?? body.mask            // 'body-clean-mask.png' | 'body-mask.png'
const texture = body.clean?.texture ?? body.texture   // key-color PNG, same choice
```

Paths are relative to the design's folder, which is `catalogURL + record.folder + '/'`. The clean picture is only
different inside the old plain area, so it uses the same UV mapping (surface `body.left` / `body.right`, flips,
`surfaceMatrix`). A selection message with `"body": "original"` asks for the original files.

## 2. Where the registration goes

```js
record.registration = {
  version: 1,                   // registration block version; accept 1, ignore unknown fields
  backing: 'auto',              // 'none' | 'auto' | 'panel' (the default; users may override)
  textColor: 'auto',            // 'auto' | '#RRGGBB'
  minContrast: 4.5,             // WCAG contrast ratio target
  padding: 0.15,                // panel padding per side, share of the letter height
  textHeight: 0.5,              // letter height, share of the slot height
  slots: {
    'body.left':  { rect: [0.46, 0.23, 0.81, 0.73] },
    'body.right': { rect: [0.19, 0.23, 0.54, 0.73] }
  }
}
```

- **UV space.** `rect = [minU, minV, maxU, maxV]` in the surface's **display UV**: the face seen from outside,
  u = 0 at the screen-left edge, v = 0 at the top, both 0..1. For `body.left` that is the source picture's UV; for
  `body.right` (flipU) the source U is `1 - u`. Apply flips and rotation exactly as for the paint
  (`displayToSource` / `surfaceMatrix`).
- **Units.** UV fractions. To keep letters in shape, lay out in picture pixels: the body picture is
  **2048 x 512** (`record.assets.body.width/height`), so 1 UV unit across = 2048 px and down = 512 px.
- **Orientation.** Text reads along **+u** with its top toward **-v** on every slot. It must NOT be mirrored with
  the paint: draw it after the surface's flips, so it reads left to right from outside on both sides.
- **Fallback.** Records without `registration` but with `bodyID` use `bodyID.left/right` as the two rects and the
  defaults above (`registrationSlots(record)` does this).

## 3. Layout

`layoutRegistration(slot, text, { surfacePx: [2048, 512], textHeight, padding, measure })`:

1. Letter (capital) height `h = textHeight x slot height` in px. With a bold sans-serif whose capitals are about
   0.73 of the font size, font size = `h / 0.73`.
2. Text width `w = measure(text, h)` (canvas `measureText`, or `0.66 x h` per character).
3. If `w + 2 x padding x h` is wider than the slot, scale `h` and `w` down to fit.
4. Text box: `w x h`, centered on the slot's center. Baseline at the box bottom.
5. Panel: the text box grown by `padding x h` on every side; corner radius = 0.25 x panel height.

All results are returned in display UV (`text`, `panel`) plus `letterHeightPx`.

## 4. Backing modes and the contrast rule

Sample the mask under the **text box** (not the whole slot): `paintShares(pixels, width, height, surface,
layout.text)` gives each paint's area share and `dominant`, the share of samples where each paint is the largest.
Then `chooseRegistrationStyle({ colors, shares, backing, textColor, minContrast })`:

- **Contrast ratio**: WCAG 2, `(L1 + 0.05) / (L2 + 0.05)`, L = relative luminance from linearized sRGB
  (`0.2126 R + 0.7152 G + 0.0722 B`). `contrastRatio(a, b)` in `src/colors.js`.
- **Paints under the text**: every paint that is the largest share in at least 3% of the samples (at least base).
- **Auto text color**: try `[primary, accent, base, '#111111', '#FFFFFF']` (the current colors, so custom colors
  work) and take the first whose contrast reaches `minContrast` against **every** paint under the text; if none
  does, the one with the highest worst-case contrast.
- **`none`**: letters straight on the paint in that color, whatever the contrast.
- **`auto`**: as `none` when the chosen color reaches `minContrast`; otherwise a panel.
- **`panel`**: always a panel in the **base** color; the text color is then chosen against the base color alone.
- **`textColor` override** (`#RRGGBB`): used as is, in every mode.

Recompute when the colors, the text or the backing change. The result object is
`{ backing: 'none' | 'panel', requested, textColor, contrast, panelColor }`.

## 5. Selection message fields

The gallery's "Send to hangar" message (`avioweave-livery` channel, `avioweave.livery.selection` key) may now carry
`backing` (`none` | `auto` | `panel`), `textColor` (`auto` | `#RRGGBB`) and `body` (`clean` | `original`). All are
optional; ignore unknown fields.

## 6. Checks

- Both sides read left to right from outside.
- With `backing: 'auto'` the reported contrast is >= 4.5, or a panel is drawn.
- A panel hugs the text (about 15% of the letter height around it), not the whole slot.
- No white slab: with the clean body there is pattern under the letters.
