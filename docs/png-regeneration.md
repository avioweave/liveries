# Can the PNGs be made from the SVGs?

Yes. This is why the repository stores only SVGs and JSON, and `npm run build` makes every PNG.

## How the build draws a PNG

[sharp](https://sharp.pixelplumbing.com/) (libvips with librsvg) draws the SVG at 4 times the final width and
height, and every 4 x 4 block of pixels is averaged into one. For a mask the SVG is drawn with primary = `#FF0000`,
accent = `#00FF00` and base = `#0000FF`, so the average of a block is exactly the share of each paint: the mask is
linear coverage data and R + G + B = 255 at every pixel. The color PNGs are drawn the same way with the palette's
colors. The paraglider's `canopy-strip` files are `canopy` stacked over `underside`.

## Checked against the delivered PNGs (Fleet, format version 2)

Differences are in levels of 255. "Visible" means a pixel off by more than 16 levels. Every difference sits on an
anti-aliased edge, a pixel shared by two paints; no shape is missing or moved.

**All 1,890 masks** (90 designs x 21 pictures), checked during the import:

| | Average | Worst |
| --- | --- | --- |
| mean difference per picture | 0.048 | 0.278 (O37 skirt) |
| pixels visibly different | 0.083% | 0.889% (O31 rotorTip) |
| largest single-pixel difference | | 104 (O39 crown) |

Every delivered mask and every rebuilt mask adds up to 255 at every pixel.

**A sample of 12 designs across both collections** (C01, C09, C17, C25, C33, C41, O04, O12, O20, O28, O36, O44),
all 21 pictures each, masks and both color palettes (756 pictures):

| Kind | Pictures | Mean difference (avg / worst) | Visible pixels (avg / worst) | Largest pixel difference |
| --- | --- | --- | --- | --- |
| mask | 252 | 0.046 / 0.243 | 0.076% / 0.608% | 80 |
| default (key colors) | 252 | 0.045 / 0.210 | 0.071% / 0.584% | 61 |
| colorful | 252 | 0.039 / 0.213 | 0.070% / 0.593% | 60 |

By aircraft type (all three kinds together):

| Type | Pictures | Mean difference (avg / worst) | Visible pixels (avg / worst) | Largest pixel difference |
| --- | --- | --- | --- | --- |
| airplane | 144 | 0.035 / 0.123 | 0.059% / 0.260% | 64 |
| helicopter | 180 | 0.038 / 0.134 | 0.058% / 0.270% | 67 |
| paraglider | 180 | 0.047 / 0.087 | 0.074% / 0.214% | 58 |
| balloon | 144 | 0.068 / 0.243 | 0.140% / 0.608% | 80 |
| blimp | 108 | 0.025 / 0.066 | 0.022% / 0.103% | 60 |

The delivered `canopy-strip` files equal canopy over underside exactly (0 levels) in the sample. Repeating pictures
(gore, skirt, basket) keep identical first and last columns in the rebuilt PNGs, as delivered.

The tolerance the import uses to flag a delivered PNG (`W_PNG_DIFFERS`) is a mean difference above 1 level or more
than 1% visible pixels; no delivered PNG came close.

## Why not commit the PNGs

The delivered PNGs total about 270 MB (8,000 files): too much for a repository on a small server, and every redraw
would add another copy to the history. The SVGs and JSON are about 9 MB uncompressed and compress to well under a
megabyte; the PNGs are rebuilt in minutes by `npm run build` before each publish.

The first delivery (format version 1, airplane only) was checked the same way before it was superseded: its 360
masks matched the SVGs with an average mean difference of 0.05 levels.
