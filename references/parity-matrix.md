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
| Bibliography text items | Missing | Add a per-slide editable citation strip above the footer; create reference frames only on explicit request |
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
- Run `scripts/compare_renders.py` or the HTML-to-PPTX raw-RGBA comparator as
  a diagnostic, then inspect full-size pairs. The comparator must use the
  original equal-size renders; it must not crop, align, resize, or mask either
  source before producing its overlay and difference image.
- Fix missing elements, shifted chrome, wrong colors, wrapping, clipping, and counter drift.
- Overlay corresponding frames and inspect the difference image; target fixed chrome within 1 px and content geometry within 2 px.
- Reproduce each source component with the same visual pattern. Do not replace cards, callouts, blocks, tables, diagrams, captions, or references with generic bullet lists or unrelated layouts.
- Record only unavoidable font rasterization and equation-engine differences. If another mismatch cannot be fixed natively, report it as a blocker rather than using a substitute style.
- Treat the raw RGBA comparison as final visual evidence, not the only gate.
  Compare source and imported scene ledgers for text ownership, owner bounds,
  image-caption association, authorized occlusion, paint order, and native
  primitive type. This makes a duplicate child/parent label or hidden caption
  attributable instead of relying on visual inspection to discover it.

## Approved HTML to editable PowerPoint

When browser-rendered HTML is the approved visual target, extract a complete
1280x720 paint manifest rather than a separately grouped list of boxes, images,
and text. The manifest must retain the back-to-front order of native shapes,
text, and images, including pseudo-elements and fixed presentation chrome.

- Recreate each paint item as an editable PowerPoint object in that order.
  Reordering by type is not equivalent: it can put text, borders, rails, or
  overlays behind the wrong object.
- Keep one editable textbox for each measured browser visual line. A line that
  mixes scripts must keep its measured rich-text runs inside that textbox; do
  not assign the entire line one fallback font merely because the browser's
  element-level font report names a single dominant face.
- Keep the declared source font stack as provenance, then inventory actual
  browser-loaded fonts and target-editor font availability.
  Preserve the exact concatenated run text for CJK, Latin/digits/punctuation,
  monospaced code, and native/simple math spans as the source requires.
  Rich-text range offsets use the host API's string-offset convention, typically
  UTF-16 code units. A dominant platform-font report is evidence about a glyph
  subset, not permission to set a whole mixed line to that face.
- Reject silent font substitution, reflow, or shrink-to-fit. An installed
  equivalent may be used only after approval, a fresh per-face/weight/size
  Chromium→export→import metric probe, raw render diff, and parity-ledger
  exception. Baseline correction is probe-specific, never a global magic value.
- Keep ordinary text, chrome, cards, tables, and diagrams native. For a complex
  display equation that cannot be represented faithfully as native Office Math,
  use only a local transparent equation image at its measured bounds and keep
  the original TeX in speaker notes. Do not rasterize a full frame, an inline
  formula plus neighboring prose, or a card merely to simplify conversion.
- Export and re-import the PPTX before acceptance. Verify names, object counts,
  images, visual-line textboxes, rich-text run content/typefaces, and speaker
  notes against the manifest, including run concatenation/UTF-16 ranges and
  detected missing or substituted fonts; any unexplained mismatch rejects the
  candidate.

## Canonical model contract

- Start multi-format work from `assets/slide-model.example.json`.
- Validate stable metadata, sections, frame ids, kinds, and component roles against `references/slide-model.schema.json`.
- Render the same component role in each output: `cards` remains cards, `callout` remains a callout, `table` remains a table, and each frame's citations remain an editable IEEE-short `[n] 作者/机构, “标题,” 载体或来源, 年份。` strip above the footer. Use `references` frames only when the user explicitly requests a bibliography section.
- Derive the overview rail, smoothbars state, counters, and total frame count from the final `frames` array.
