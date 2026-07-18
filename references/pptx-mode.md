# Native editable PPTX mode

## Required toolchain

Read and apply:

1. `academic-pptx` for argument structure, action titles, citations, and academic slide patterns.
2. `presentations:Presentations` for workspace setup, `@oai/artifact-tool`, rendering, layout inspection, overflow tests, and export.
3. `pdf` when a source or XeLaTeX PDF is the visual reference.
4. `references/html-to-pptx-components.md` when HTML is the approved visual reference.

Use `assets/pptx/ccnu-beamer-starter.mjs` as the implementation starting point. Copy it and `assets/pptx/ccnu-beamer-config.json` into the presentation workspace created by the Presentations skill. Supply the config path as the fourth CLI argument.

## Authoring rules

- Create a 1280x720 presentation.
- Use the exact tokens and coordinates from `parity-matrix.md`.
- Implement the repeated CCNU chrome as reusable JavaScript functions.
- Name every important object for later inspection and editing.
- Use native textboxes and shapes for all ordinary visual elements.
- Use native tables and charts when the data are available.
- Use byte-backed images only for genuine image assets.
- Keep the CCNU source template as the sole visual reference.
- Recreate the canonical HTML component hierarchy with editable PowerPoint objects. Preserve card labels, card bodies, callout fills, accent rules, figure proportions, and captions; do not flatten all extracted text into one bullet-list treatment.
- Map `card-grid`, `callout`, `stats`, `code-box`, `step-stack`, `constraint-map`, `decision`, `formula-flow`, and `big-method` one for one according to `html-to-pptx-components.md`.
- Inspect `examples/deepseek-r1/EXAMPLE.md`, `html-layout.json`, and `build-pptx.mjs` before authoring an HTML-parity PPTX. Treat their measured-DOM rendering approach as the preferred implementation pattern.
- Render references as IEEE numbered entries with hanging-indent geometry. Keep full citations editable and preserve supplied URLs without inventing missing bibliographic metadata.
- Use the starter's native `addSideRail`, `addCardStack`, and `formatIEEEReference` helpers as the minimum reusable component set.
- Resolve the presentation date from user input or the execution date. Never store a fixed year or a phrase such as `会议名称 · 2026` in renderer code.
- Treat the reference HTML/XeLaTeX render as a pixel-level specification. Copy its exact component silhouette and measured coordinates; do not select a different layout or use a stylistic equivalent.
- For an approved HTML deck, extract the actual 1280×720 DOM geometry with `scripts/extract_html_layout.mjs`. Use that manifest as the PPTX layout source instead of selecting a layout from plain text.
- Preserve measured visual lines for mixed Chinese/Latin text so PowerPoint cannot silently shrink or rewrap the copy.
- A generic bullet list is not an acceptable replacement for cards, callouts, theorem blocks, comparison rows, timelines, diagrams, tables, captions, or reference entries.
- When native editability and visual fidelity conflict, first reconstruct the treatment from smaller editable objects. If that is still impossible, report the blocker instead of silently substituting another style.

Do not use:

- `python-pptx`;
- full-frame screenshots;
- PDF pages as slide backgrounds;
- flattened HTML captures;
- another theme or layout library.

## Equations

Prefer, in order:

1. native editable Office Math when the available API supports it;
2. editable Cambria Math/Latin Modern text for simple notation;
3. an SVG/PNG equation fallback for complex notation, with the source TeX retained in speaker notes or alt text.

Document equation fallbacks in the parity ledger. Do not claim a raster equation is character-editable.

## Build and inspect

Follow the Presentations workspace setup, then run the copied `.mjs` file. The script must export:

- `.pptx`;
- one PNG per slide;
- one layout JSON per slide;
- a deck montage.

After export:

1. run the slide overflow test;
2. import the PPTX with `PresentationFile.importPptx`;
3. inspect `slide,textbox,shape,image,table,chart`;
4. verify expected named objects exist;
5. render the imported file again to catch export/import drift;
6. compare it with the HTML and XeLaTeX renders.
7. overlay corresponding 1280×720 renders and inspect the difference image. Target no more than 1 px deviation for fixed chrome and no more than 2 px for content geometry, excluding unavoidable glyph antialiasing and documented equation-engine differences.
8. generate or inspect the component ledger and verify that every HTML rich component maps to named editable PPTX objects;
9. search the exported inspection data for generic fallback names such as `body-bullet` and `body-line`; reject them unless the corresponding HTML source is itself an `item-list` or `enum-list`.

## Acceptance

Reject the PPTX when:

- ordinary text or CCNU chrome is rasterized;
- any frame is missing or reordered;
- titles, citations, counters, or section state differ;
- elements overlap or clip;
- the footer or smoothbars shift materially;
- tables or charts are no longer editable without justification;
- a full-slide background image is used to fake parity.
- a source component is replaced with a different visual pattern merely because it is easier to implement;
- element positions, sizes, spacing, fills, borders, image fit, or hierarchy visibly diverge from the reference render;
- an unexplained difference remains in the overlay or per-pixel comparison.
- any `card-grid`, `callout`, `stats`, `code-box`, `step-stack`, `constraint-map`, or other rich HTML component is missing, flattened, or converted into bullets;
- the DeepSeek example was available but its measured-DOM pattern was ignored in favor of plain-text layout inference.

Font antialiasing and hinting may differ among renderers. Geometry, color, hierarchy, wording, component type, image treatment, and object editability may not.
