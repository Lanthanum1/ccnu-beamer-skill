# XeLaTeX, HTML, and PPTX parity matrix

## Baseline audit

The bundled XeLaTeX theme assets and their rendered reference behavior provide the canonical baseline.

| Original XeLaTeX feature | Earlier HTML status | Required HTML/PPTX treatment |
|---|---|---|
| 16:9 canvas | Responsive viewport | Match 16:9 exactly at 1280x720; preserve responsive HTML fallbacks |
| `smoothbars` section labels | Present | Preserve equal-width sections and active shading |
| Miniframe circles | Present, manual | Generate from the canonical frame map |
| CCNU frame-title band | Present | Preserve exact primary color and band geometry |
| `circles` item bullets | Present | Preserve circular primary bullets |
| Two-level author/institute/title/footer | Present | Preserve both rows and separation lines |
| Title frame with seal | Present | Preserve seal, band, metadata hierarchy |
| Contents frame | Missing | Add numbered circular section list |
| `AtBeginSection` overview | Missing | Add section overview with active/shaded entries |
| `AtBeginSubsection` overview | Missing | Add subsection overview when subsections exist |
| `block` styling | Partial | Add definition/theorem block variants |
| `exampleblock` styling | Missing | Add example block variant |
| Proof/QED treatment | Missing | Add proof block and QED square |
| Booktabs tables | Missing | Add editable table pattern |
| Numbered captions | Missing | Add figure/table caption pattern |
| Listings and line numbers | Missing | Add code block and editable PPTX text treatment |
| Algorithms/pseudocode | Missing | Add algorithm pattern |
| Bibliography text items | Missing | Add references frame pattern |
| Bottom-right navigation symbols | Replaced by hint | Add Beamer-like navigation control cluster |
| Latin Modern + STKaiti | Different web fonts | Prefer local matching fonts with portable fallbacks |

The bundled HTML starter must retain CSS and semantic patterns for every row above, even when the sample deck does not display every component.

## Parity hierarchy

Enforce consistency in this order:

1. content, citations, figures, frame count, and frame order;
2. section/subsection state and counters;
3. canvas, chrome bounds, component coordinates, and spacing;
4. colors, borders, bullet geometry, and image crop;
5. typography family, size, weight, line height, and wrapping;
6. antialiasing and renderer-specific glyph details.

Levels 1-5 are mandatory pixel-level targets. Level 6 may differ only because browser and PowerPoint text engines rasterize glyphs differently; this exception does not permit layout or style substitution.

## Canonical coordinates at 1280x720

Use the same coordinate model for HTML screenshots and editable PPTX:

| Region | Top | Height |
|---|---:|---:|
| Smoothbars header | 0 | 43 |
| Content frame-title band | 43 | 50 |
| Main content | 93 | 574 |
| Upper footer | 667 | 26 |
| Lower footer | 693 | 27 |

For the title frame:

| Region | Top | Height |
|---|---:|---:|
| Smoothbars header | 0 | 43 |
| White separation | 43 | 49 |
| Inset title band | 92 | 105 |
| Metadata/logo field | 197 | 470 |
| Footer | 667 | 53 |

Allow responsive HTML to compact these values only when the viewport is not 16:9.

## Native-editability contract

PPTX must keep these native:

- all titles, body text, citations, counters, and footer metadata;
- header/footer bars, dots, bullets, rules, callouts, and navigation symbols;
- tables and basic charts;
- simple diagrams and connectors;
- code and pseudocode as textboxes.

These may remain images:

- the official seal;
- source photographs and raster figures;
- source figures that cannot be faithfully reconstructed without data;
- complex equations only when native Office Math is unavailable.

Never use a rendered PDF or HTML frame as a full-slide background.

## Comparison gate

- Render every format at 1280x720.
- Require equal page/frame count and stable frame-id mapping.
- Run `scripts/compare_renders.py` as a diagnostic, then inspect full-size pairs.
- Fix missing elements, shifted chrome, wrong colors, wrapping, clipping, and counter drift.
- Overlay corresponding frames and inspect the difference image; target fixed chrome within 1 px and content geometry within 2 px.
- Reproduce each source component with the same visual pattern. Do not replace cards, callouts, blocks, tables, diagrams, captions, or references with generic bullet lists or unrelated layouts.
- Record only unavoidable font rasterization and equation-engine differences. If another mismatch cannot be fixed natively, report it as a blocker rather than using a substitute style.

## Canonical model contract

- Start multi-format work from `assets/slide-model.example.json`.
- Validate stable metadata, sections, frame ids, kinds, and component roles against `references/slide-model.schema.json`.
- Render the same component role in each output: `cards` remains cards, `callout` remains a callout, `table` remains a table, and `references` remains IEEE numbered references.
- Derive the overview rail, smoothbars state, counters, and total frame count from the final `frames` array.
