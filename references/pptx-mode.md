# Native editable PPTX mode

## Required toolchain

Read and apply:

1. `academic-pptx` for argument structure, action titles, citations, and academic slide patterns.
2. `presentations:Presentations` for workspace setup, `@oai/artifact-tool`, rendering, layout inspection, overflow tests, and export.
3. `pdf` when a source or XeLaTeX PDF is the visual reference.

Use `assets/pptx/ccnu-beamer-starter.mjs` as the implementation starting point. Copy it into the presentation workspace created by the Presentations skill.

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
- Render references as IEEE numbered entries with hanging-indent geometry. Keep full citations editable and preserve supplied URLs without inventing missing bibliographic metadata.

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

## Acceptance

Reject the PPTX when:

- ordinary text or CCNU chrome is rasterized;
- any frame is missing or reordered;
- titles, citations, counters, or section state differ;
- elements overlap or clip;
- the footer or smoothbars shift materially;
- tables or charts are no longer editable without justification;
- a full-slide background image is used to fake parity.

Font-antialiasing may differ among renderers. Geometry, color, hierarchy, wording, and object editability may not.
