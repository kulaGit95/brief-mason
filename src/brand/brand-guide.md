# Brief Mason Brand Guide

## The mark

Stacked Volumes: three rounded bars, slightly offset, for the volumes of a proposal set down by hand.

It is drawn on a 256 × 256 canvas. Each bar is 64 high with 16 between them, so the horizontal edges land on whole pixels at 16, 32, 48 and 64 px. It has no box or border.

## Color

| Role | HEX | RGB | Contrast on off-white | Contrast on navy |
|---|---|---|---|---|
| Deep Navy (`obsidian` in the code) | `#0F1726` | 15, 23, 38 | 17.0:1 | – |
| Off-White (`white` in the code) | `#F8F9FA` | 248, 249, 250 | – | 17.0:1 |
| Terracotta (accent) | `#A85D43` | 168, 93, 67 | 4.6:1 | 3.7:1 |

- Terracotta is the only accent.
- In the logo, one gradient runs across all three bars from bottom left to top right: navy `#0F1726` to terracotta `#A85D43` on light backgrounds, and terracotta `#A85D43` to off-white `#F8F9FA` on dark ones. The name is navy `#0F1726` or white.
- In the dark-tab favicon the gradient starts at `#B4745E`, so the bars stay visible on gray browser tabs.
- Elsewhere, keep the accent to about 5% of a layout: rules, markers, small blocks.
- Do not set body text in terracotta. On navy it falls below the 4.5:1 minimum for normal text. Off-white labels on a terracotta button pass.
- The homepage hero may use soft terracotta light over navy, with a faint grid and U.S. map outline. Keep it to that section.
- CMYK and Pantone values are not specified. Have a printer match them from a physical proof.

## Which file to use

| File in `public/` | Use |
|---|---|
| `logos/brief-mason-horizontal-dark-mode.svg` | Obsidian backgrounds. The website header uses the same drawing inline, in `src/components/HeaderLogo.astro` |
| `logos/brief-mason-horizontal-light-mode.svg` | White backgrounds: proposals, email, documents |
| `logos/brief-mason-mark.svg`, `logos/brief-mason-mark-dark-mode.svg` | Light and dark backgrounds where the Brief Mason name already appears nearby |
| `logos/png/` | PNG copies, transparent and on navy |
| `favicon.svg` | Browser tabs, transparent. Its colors switch with the light or dark theme |
| `favicon.ico` | Fallback for browsers without SVG favicons, on an off-white tile |
| `apple-touch-icon.png`, `icon-512.png`, `icon-1024.png` | Home screens and search results, which need a solid white ground |
| `og-default.png` | Link previews |
| `us-map.svg` | Faint state outlines behind the homepage hero |

When the favicon changes, raise the `?v=` number in `src/layouts/Base.astro`.

## Clear space and minimum sizes

**X = the height of one bar** (a quarter of the file height). Keep at least 1X clear on every side. Use the horizontal lockup at 24 px high or more, and the mark at 16 px or more.

## Typography

**Hanken Grotesk** is the brand typeface. It is free under the SIL Open Font License, on [Google Fonts](https://fonts.google.com/specimen/Hanken+Grotesk).

| Use | Setting |
|---|---|
| Page headlines | Newsreader Medium 500, letter-spacing −0.02em, line-height 1.05 |
| Other headings | Hanken Grotesk SemiBold 600, letter-spacing −0.01em, line-height 1.15 |
| Body | Regular 400, line-height 1.5 |
| Labels and tables | Medium 500 |
| Fallback | `"Hanken Grotesk", "Helvetica Neue", Arial, sans-serif` |

The wordmark is Newsreader Medium, converted to outlines. Newsreader is used only in the logo and page headlines, and is also under the SIL Open Font License. Always use the file; never retype it. Write the name as **Brief Mason**: two words, capital B and M.

## Motion

In the website header, the three bars slide in from the left and settle, 60 ms apart and 550 ms in all, after a 250 ms pause. On hover they trade offsets one after another, then settle back. The large slabs in the page headers (`src/components/Volumes.astro`) use the same shape but are never a substitute for the mark. Both are switched off for people who prefer reduced motion. The footer logo is still.

## Do not

- Rotate, mirror, stretch, outline or box the mark.
- Recolor the bars, line them up or change their order.
- Change the spacing or relative size of the mark and wordmark.
- Change the logo gradient, or add other gradients, shadows or glows to it.

## Before launch

Commission a professional trademark search for the name and the mark. None has been done.
