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
- Inspect the approved HTML together with the incremental artifacts triage (`index.json` / `triage.json`) and the target workspace's current parity builder before authoring an HTML-parity PPTX. Use `scripts/inspect_html_pptx_frame_workspace.mjs --frame <id>` to load only the affected slice and compact neighbour metadata. Do not open the full-frame paint IR, full layout JSON, or every slice. Treat the full-frame measured-DOM route below as the preferred implementation pattern; do not revive a legacy grouped-layout manifest merely because it is simpler to consume.
- By default, render each frame's directly used sources as a 9–11 pt gray (`#6B7280`) native editable citation strip immediately above the footer, using IEEE short form: `[n] 作者/机构, “标题,” 载体或来源, 年份。` For web sources, append `[Online]` and preserve the URL as a hyperlink rather than visible text. Do not invent missing bibliographic metadata. Add standalone bibliography frames only when the user explicitly requests them.
- Use the starter's native `addSideRail`, `addCardStack`, and `formatIEEEReference` helpers as the minimum reusable component set.
- Resolve the presentation date from user input or the execution date. Never store a fixed year or a phrase such as `会议名称 · 2026` in renderer code.
- Treat the reference HTML/XeLaTeX render as a pixel-level specification. Copy its exact component silhouette and measured coordinates; do not select a different layout or use a stylistic equivalent.
- For approved HTML parity, use this exact route at the source canvas size (normally 1280×720): approved HTML → `scripts/extract_html_pptx_layout.mjs` or `extract_html_pptx_layout_incremental.mjs` → on-disk full-frame ordered paint IR plus frame slices → optional display-equation asset pass → `renderMeasuredHtmlFrame()` → export and re-import QA. Do not select a layout from plain text or a semantic approximation. The extractor may write a complete IR file; agents must consume it through `index.json`, `triage.json`, and `inspect_html_pptx_frame_workspace.mjs`. Load only named slices plus neighbouring/shared-context slices needed for the defect. Never paste or re-read the complete IR.
- Let the extractor wait for fonts and images, capture the final physical frames and chrome state, and record the browser's paint order, pseudo-elements, visual lines, computed styles, text ranges, assets, and geometry. Exclude hidden accessibility/math subtrees and non-slide UI from the paint IR.
- Preserve the declared CSS font stack as source provenance, then inspect both the typefaces Chromium actually loaded for the approved HTML and the font availability in the target PPTX editor before conversion. Preserve measured visual lines so PowerPoint cannot silently shrink or rewrap copy. Keep each line in one native editable textbox and preserve every glyph/script or semantic run's exact concatenated text and UTF-16 source range. Apply its browser-measured face in native rich text; this covers ordinary CJK, Latin/digits/punctuation, monospaced code, and native/simple math. Never apply a single CDP `fontFamilyActual` from a dominant glyph subset to an entire mixed-script line.
- Do not silently accept a substituted or missing font. Use an approved installed equivalent only after a fresh browser→export→import measurement probe and raw render comparison establish the new geometry; record that exception in the parity ledger. Otherwise, block the candidate. Vertical/baseline correction and textbox safety space are likewise face-, weight-, style-, size-, line-height-, spacing-, script-, and renderer-specific: store them as a versioned metrics-profile entry with source/target fingerprints, evidence digest, tolerance, origin adjustment, and explicit frame envelope. Derive them from the probe, never from a global magic offset or glyph-count width estimate. Store approved entries in `assets/pptx/metrics-profiles/ccnu-text-metrics.v1.json` and look them up through `assets/pptx/metrics-profile.mjs`. A missing key uses the measured HTML line rect unchanged; never fall back to a hardcoded -4 px origin or a glyph-count width heuristic. Probe candidates with `scripts/probe_pptx_text_baseline.mjs --emit-profile` and promote only after a fresh browser→export→import pass.
- Preserve normal text, cards, chrome, charts, tables, borders, and diagrams as native editable objects. Keep source images as images. Use the paint order to preserve stacking rather than regrouping objects by type.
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
3. a local transparent SVG/PNG fallback only for a complex display equation, with the source TeX retained in speaker notes and the parity ledger.

Keep ordinary text and inline notation native and editable. Do not rasterize whole frames or broad text regions to solve a formula problem. Document every equation fallback in the parity ledger. Do not claim a raster equation is character-editable.

## Build and inspect

Follow the Presentations workspace setup, then run the copied `.mjs` file. Use a fresh, descriptive output name and fresh sibling QA directory for every candidate; never overwrite a prior candidate or its evidence. The script must export:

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
7. verify the imported object names and counts for shapes, images, textboxes, text runs, and speaker notes against the component ledger; verify every run's text, typeface, and concatenated UTF-16 source range where the importer exposes it, and explicitly report missing-font or substituted-face detection.
   Generate a scene-relation report as well: text ownership, owner containment,
   image-caption pairs, positive-area intersections, paint ordinals, and native
   primitive semantics. Counts alone cannot detect duplicate text, an occluded
   caption, a card whose content escaped its panel, or a circular border that
   became a square.
8. render fresh source HTML and imported PPTX at the same original canvas size, then produce a raw RGBA diff and overlay without crop, alignment, or masking. Target no more than 1 px deviation for fixed chrome and no more than 2 px for content geometry, excluding unavoidable glyph antialiasing and documented local display-equation differences.
9. generate or inspect the component ledger and verify that every HTML rich component maps to named editable PPTX objects;
10. search the exported inspection data for generic fallback names such as `body-bullet` and `body-line`; reject them unless the corresponding HTML source is itself an `item-list` or `enum-list`.

## Acceptance

Reject the PPTX when:

- ordinary text or CCNU chrome is rasterized;
- any frame is missing or reordered;
- titles, citations, counters, or section state differ;
- elements overlap or clip;
- the footer or smoothbars shift materially;
- tables or charts are no longer editable without justification;
- a full-slide background image is used to fake parity.
- an approved HTML conversion bypasses the full-frame ordered paint IR when that route is available;
- a mixed-script line receives one whole-line font based on a partial browser font report, or a run's text/range differs from the source;
- an expected source face is missing, substituted, or reflowed without the approved-equivalent exception, fresh probe, raw render-diff evidence, and parity-ledger record;
- a global baseline/vertical correction is used without a matching browser→export→import probe for that face, weight, size, and renderer;
- a textbox width/height/origin repair is inferred from a generic character-count heuristic rather than an explicit metrics-profile envelope, or the imported bounds exceed that envelope or invade another guarded visible object;
- a complex-equation fallback rasterizes ordinary text, inline notation, or a full frame, or lacks its TeX speaker note;
- authoring or imported QA evidence overwrites a prior candidate, or names/run counts/note counts cannot be reconciled;
- visible source text lacks exact-once ownership, a parent aggregate duplicates
  a child, a direct text fragment is lost, or accessibility/MathML text is
  emitted as visible ordinary text;
- a non-authorized positive-area overlap, owner-containment failure,
  image-caption separation, paint-order drift, or primitive-kind/border
  mismatch remains in the imported scene-relation report;
- a source component is replaced with a different visual pattern merely because it is easier to implement;
- element positions, sizes, spacing, fills, borders, image fit, or hierarchy visibly diverge from the reference render;
- an unexplained difference remains in the uncropped, unmasked raw-canvas overlay or RGBA comparison.
- any `card-grid`, `callout`, `stats`, `code-box`, `step-stack`, `constraint-map`, or other rich HTML component is missing, flattened, or converted into bullets;
- an approved HTML source was available but its measured-DOM paint route was ignored in favor of plain-text layout inference.

Font antialiasing and hinting may differ among renderers. Geometry, color, hierarchy, wording, component type, image treatment, and object editability may not.
