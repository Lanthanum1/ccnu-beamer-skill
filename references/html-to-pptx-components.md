# Approved HTML to editable PPTX contract

Use this contract when an approved CCNU HTML deck is the visual source for a native editable PowerPoint reconstruction. Browser paint geometry, component hierarchy, wording, and layer order are authoritative. Do not redesign the deck from extracted strings or a high-level component preset.

## Required process

1. Inspect the HTML classes, assets, and visible `.frame` elements. Treat hidden notes, thumbnail drawers, and accessibility-only or hidden math subtrees as non-painting content.
2. Extract a fresh, non-overwriting full-frame paint manifest:

   ```bash
   node scripts/extract_html_pptx_layout.mjs <approved-deck.html> <new-full-layout.json>
   ```

   The extractor waits for fonts and images, measures each frame after scrolling it into view, and records ordered `shape`, `text`, and `image` paint items. It includes pseudo-elements and live chrome/rail state; do not replace it with the legacy boxes/texts-only layout manifest.
3. Create a component ledger keyed by stable frame id. Keep the paint sequence back-to-front, including backgrounds, borders, pseudo-elements, navigation chrome, content, and overlays.
   Build a visible-text ownership ledger at the same time: each required source
   glyph range, source text node, and measured visual fragment has exactly one
   editable-text owner. Classify direct text, leaf-owned text, excluded
   aggregate wrappers, accessibility-only content, and nonvisual MathML
   explicitly. Do not deduplicate by string alone: identical words at different
   source nodes or bounds may both be required.
4. Import `renderMeasuredHtmlFrame()` from `assets/pptx/ccnu-components.mjs`; render every paint item as a native editable PowerPoint shape, textbox, or image. Supply a document-local image resolver.
5. For a complex display equation that cannot be represented faithfully as editable native text, generate one transparent, tightly bounded equation image only. Preserve its TeX in the frame manifest and speaker notes. Keep surrounding prose, inline formula context, cards, and chrome native and editable.
6. Export and re-import the PPTX. Produce separate, fresh QA output for authoring and imported renders, compare each corresponding HTML/PPTX frame at the same pixel dimensions, and inspect a readable montage plus suspicious full-size pages.
7. Reject a candidate if any rich component becomes a generic bullet list, ordinary paragraph, unrelated layout, or full-frame screenshot. Never overwrite a prior candidate or its QA directory.

## One-to-one mappings

| HTML component | Required editable PowerPoint treatment | Forbidden substitution |
|---|---|---|
| `card-grid`, `card-grid cols-1/2/3` | Preserve grid columns, rows, gaps, card fills, borders, label/body hierarchy, and emphasis state. Create one shape per card plus separate editable text. | Bullet list, merged textbox, SmartArt, or another card layout |
| `card`, `card positive`, `card warning` | Preserve rectangle, semantic fill/border, title, body, and relative size. | Plain paragraph or bullet |
| `callout`, `callout takeaway`, `callout definition`, `callout warning` | Preserve background, accent rule, label, body, padding, and position as separate editable objects. | Generic banner, quote style, or flattened image |
| `stats`, `stat` | Preserve metric grid; make each value, label, and note editable. | Bulleted metrics, ordinary table, or merged paragraph |
| `code-box`, `code-label` | Preserve code background, border, label, monospace text, line structure, and visible emphasis. | Screenshot, proportional paragraph, or summary bullets |
| `step-stack`, `constraint-map`, `decision`, `formula-flow`, `big-method` | Preserve each container/node/cell/operator/connector/marker, semantic order, exact relative geometry, and editable text. | Numbered list, generic matrix, SmartArt, simplified diagram, or prose summary |
| `columns two-col`, `text-image` | Preserve column widths, gutter, vertical alignment, image fit, caption, and nested components. | Reversed/resized generic column template or bullets beside a thumbnail |
| `table-wrap`, `compact-table` | Preserve row/column geometry, header fill, borders, alignment, and cell text as native editable table/cell objects. | Screenshot, plain text, or reformatted table |
| `image-panel`, `reference-list`, `item-list`, `enum-list` | Preserve source image fit/caption, citation geometry, or the original list marker/indentation/spacing respectively. | Omitted caption, shortened citations, or applying bullets to a non-list component |

Nested components remain nested. An outer column or panel does not authorize flattening its children.

## Text and font runs

PowerPoint reflows and font fallback differ from Chromium. The source of truth is the extractor's measured visual line and its character-level script runs.

- Preserve the declared CSS font stack as provenance, then inspect the actual fonts loaded by Chromium and the fonts installed/usable in the target PPTX editor before rendering. A declared CSS stack is not proof that its preferred face supplied every glyph.
- Create one native editable textbox per measured visual line; preserve its measured bounds, font metrics, letter spacing, opacity, color, decoration, alignment, and line position.
- Determine visual lines from the text node's actual `Range.getClientRects()` and character positions. Never use one union bounding box merely because a node is single-script: wrapped CJK-only text still has multiple visual lines, and treating it as one line creates an overlong native textbox that can cross a split boundary after import.
- Apply browser-measured glyph/script or semantic spans as rich text runs inside that textbox. Preserve the exact concatenated run text and UTF-16 source offsets. Ordinary CJK, Latin/digits/ASCII punctuation, monospaced code, and native/simple math are separate typography classes when the source uses separate faces. Attach neutral punctuation and whitespace to their measured neighboring span; do not invent or drop characters.
- An element-level or platform dominant `fontFamilyActual` report is not a whole-line font decision: it may represent only the largest glyph subset. Resolve typefaces from actual source glyph spans; never promote that report across a mixed line.
- Do not split a visual line into overlapping textboxes merely to select fonts, and do not flatten it into an image. Do not shrink, rewrite, substitute, or introduce a generic font to force fit.
- Missing-font policy: use an installed equivalent only when it has been explicitly approved, then remeasure Chromium→export→import, run a fresh raw render diff, and record the face/exception in the parity ledger. If this cannot be demonstrated, block the conversion rather than silently accepting fallback or reflow.
- Measure baseline and metric corrections with a Chromium→export→import probe for the exact face, weight, style, size, line height, spacing, script class, and target renderer. Store approved results in a versioned text-metrics profile with source/target fingerprints, evidence digest, tolerances, origin adjustment, and explicit frame envelope. A correction observed for one face, formula engine, or platform is not a global constant; a glyph-count width guess is not a substitute for a measured envelope. New render paths must use only explicit matching profile entries or source geometry, never silently inherit an old deck's repair.

## Native paint rules

- Preserve paint order. Make background fills, borders, rules, shadows where supported, text, images, pseudo-elements, navigation chrome, and rails separate native objects in their recorded z-order.
- Render circles and rounded rectangles as native shapes. When all border sides share one line style, use the shape's native line rather than four rectangular border strips; otherwise editors may show a false box around a dot or rounded card.
- Keep source images as image objects with their measured `contain`/`cover` geometry. Do not rasterize the frame around them.
- Do not use a full-frame screenshot, generic bullets, or a screenshot of a display formula as an excuse to rasterize nearby editable content.
- A pseudo-element with visible text or an icon is not a background shape by
  default. Extract it as an editable semantic item, or stop with a documented
  unsupported-treatment blocker; never silently drop it.

## Ledger and imported QA

For each frame, record the HTML component/paint counts, object names, image count, textboxes, expected rich text runs, text-owner tree, paint ordinal, bounds, image-caption pairs, authorized overlaps, and any explicitly documented equation assets. After re-import, verify:

- frame count/order, frame id, wording, notes, and visible asset mapping;
- named shape/image/textbox counts and paint-order-sensitive objects;
- each textbox's text and each rich run's exact concatenation, UTF-16 range, and typeface, rather than only the textbox-level font; detect and report every missing or substituted font;
- visible source text coverage exactly once: no parent/child aggregate duplicate,
  no omitted direct fragment, and no unapproved accessibility/MathML text;
- each content/caption/object remains inside its recorded owner panel with its
  source padding or inset relationship; each image remains paired with its
  source caption and fit/relative placement;
- any positive-area intersection is either source-authorized with an explicit
  front/back paint order and reason, or is rejected as occlusion. Object counts
  alone are not overlap evidence;
- imported primitive kind, geometry, fill, radius, and uniform native line
  match the source. A circular/rounded uniform border cannot be simulated by
  unrelated rectangular strips;
- equation TeX in notes, source display-equation identity, and a one-to-one
  source-display → local-asset → IR-fallback → note ledger; normal text outside
  the declared formula paint ids must remain unchanged;
- no placeholders, unexpected fallback objects, clipping, overlaps, or warning regressions;
- raw-size HTML-versus-imported-PPTX visual comparison. Do not crop, align, or mask the images before evaluating parity.

Antialiasing, font hinting, and a documented local equation rasterization may differ; they never justify a changed layout or component silhouette.

## Reference implementation

Study `examples/deepseek-r1/html-to-pptx/` before creating a similar conversion. It demonstrates a full-frame ordered paint IR, native renderer import, image/equation resolver, component ledger, speaker-note TeX retention, and authoring/imported QA. Reuse the shared renderer and replace only document-specific source, assets, metadata, and section structure.


## Native tables

HTML `table` / `.table-wrap` elements are extracted as a single paint item with
`kind: "table"` (cells, column widths, and measured frame). `renderMeasuredHtmlFrame()`
must reconstruct them with `slide.tables.add`. Do not emit per-cell rectangles or
textboxes for those descendants. Charts remain out of scope until explicit series
data exists; SVG/canvas stay images.

The native table rectangle must be the measured border box of the `table` itself,
not the rectangle of `.table-wrap` or another composition owner. Wrappers commonly
provide centering or unused stage height; using that larger box silently stretches
row heights in PowerPoint. Keep the wrapper as its own paint shape when it has a
visible border or fill, and verify table top, height, column widths, and every row
boundary against the imported 1280x720 render.
