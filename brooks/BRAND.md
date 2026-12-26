# Brand: fonts and logo (one source for every Brooks project)

Set 2026-12-22. Same mix on the website and in the app. Apps get this file and the logo as `brooks/BRAND.md` and `brooks/brooks-wordmark.svg`; never edit them there.

## Which font for what

| Use | Font | Weights | CSS |
|---|---|---|---|
| BROOKS logo | Taurus Mono Stencil | Bold | none: use the SVG, never type it |
| Text on our 3D prints and models (Brooks 2026-12-22) | Taurus Mono Stencil | Bold | none: outlines only |
| Numbers, part numbers, codes, prices, plates (everywhere); titles, buttons, menu, labels (website) | IBM Plex Mono | 500 label/button, 600 title, 700 heading | `--font-mono` |
| Running text; titles and buttons in the app | the device's own font (SF Pro on Apple) | 400, 600 | `--font-sans` |
| Handwritten accent: a car's name on website and press page | Nothing You Could Do | 400 | `--font-script` |

- No other font on a new screen. Special cases that stay where they are: Barlow Condensed (rally roadbook), Caveat (the Sign button).
- Never ship, embed or print SF Pro: name it in the font stack only.
- Sizes: `brooks-measures.css` (app), text styles `Brooks/*` (website, Framer).

## Logo

`brooks-wordmark.svg`: the word BROOKS, one black vector path, copied unchanged from the website header. This is the official logo. Drop its `style` attribute (page position) on import; keep the shape, spacing and proportions. Black or white only.
Images of the same logo, in the Brooks app under `public/brand/`: `brooks-wordmark-black.png` / `-white.png` (documents, PDFs, labels), `brooks-wordmark-mail*.png` (mail), `brooks-b-black.png` / `-white.png` (the loose B, small places only).

## 3D prints, stickers, engraving

- Logo: import the SVG. All other text on a print or model: Taurus Mono Stencil Bold (Brooks 2026-12-22), numbers too. It has no € sign. This is for prints only: website and app keep the table above. Stickers and labels: IBM Plex Mono SemiBold or Bold. Not SF Pro, not the handwritten font (thin lines).
- Text goes in as outlines (vector paths), never as live text: another computer without the font would swap it.
- Smallest height of a capital with a 0.4 mm nozzle: **5 mm** for Taurus (logo and text) and Plex SemiBold, 4 mm for Plex Bold. Below that: bigger, or a 0.2 mm nozzle. Raise or sink the letters at least 0.4 mm.
- Why: the thinnest line is 0.144 x capital height in the logo, 0.131 in Plex SemiBold, 0.157 in Plex Bold (measured on the font outlines); a line should be about 0.6 mm wide (general FDM rule of thumb, not a Bambu figure). Calculated, not yet proven on a print of ours: correct these numbers after the first one.

## Font files

- IBM Plex Mono: free from https://github.com/IBM/plex (SIL Open Font License 1.1). A project that ships the file ships its licence text too.
- Taurus Mono Stencil: never put the font file in a project. Logo: the SVG. Print text: make the outlines on Brooks's Mac, where the font is installed, and save only the outlines or the model.
