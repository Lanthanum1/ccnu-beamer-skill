# DeepSeek-R1 CCNU-Beamer example

This directory contains the completed 81-slide example produced with
`ccnu-beamer-skill`.

The example uses IEEE numbered references for the 95 supplied online sources.
Its editable PPTX preserves the HTML deck's card/callout hierarchy, figure
proportions, captions, CCNU chrome, and navigation rather than reducing content
frames to generic bullet lists.

## Reference cases

Inspect these paired HTML/PPTX frames when implementing a new conversion:

- Frame 2: three-column `card-grid`.
- Frame 25: `stats` plus a definition callout.
- Frame 26: editable `decision` matrix.
- Frame 36 and frame 58: compact editable tables.
- Frame 39: `constraint-map` plus takeaway callout.
- Frame 70: `big-method`, `stats`, and warning callout on one frame.
- Frame 72: nested one-column cards, takeaway callout, and a source figure.
- Frames 75–80: IEEE two-column `reference-list`.

These are implementation references, not content templates. Preserve the same
component-to-object method while replacing the document-specific material.

## Deliverables

- `deepseek-r1-ccnu-academic-slides.html`: responsive interactive deck.
- `deepseek-r1-ccnu-academic-slides.pptx`: native editable PowerPoint deck.
- `slide-model.json`: canonical frame model used for PPTX generation.
- `html-layout.json`: measured 1280×720 HTML component geometry and visual line breaks used by the editable PPTX renderer.
- `assets/`: source figures and CCNU seal used by the frame model.
- `build-pptx.mjs`: editable PPTX generator and validation exporter.

## Export the HTML example to PDF

From the repository root, run:

```bash
node scripts/render_html_pdf.mjs \
  examples/deepseek-r1/deepseek-r1-ccnu-academic-slides.html \
  examples/deepseek-r1/deepseek-r1-ccnu-academic-slides.pdf
```

The regression passes only when the resulting 16:9 PDF page count equals the
live `.frame` count reported by the exporter and rendered page images preserve
the HTML content without clipping, missing figures, or an extra blank final
page. Count the live DOM because this example can intentionally filter appendix
or reference frames at runtime.

New decks should start from the reusable skill-root resources rather than
copying document-specific constants from this example:

- `../../scripts/build_html.mjs`
- `../../scripts/embed_html_assets.mjs`
- `../../scripts/validate_slide_model.mjs`
- `../../scripts/extract_html_layout.mjs`
- `../../assets/pptx/ccnu-beamer-starter.mjs`
- `../../assets/pptx/ccnu-components.mjs`
- `../../assets/html/ccnu-components.css`

`build-pptx.mjs` imports `renderMeasuredHtmlLayout()` from the shared PPTX
component library. This example therefore doubles as a regression test for the
reusable conversion path; it does not carry a private copy of the renderer.

## Rebuild the editable PPTX

Run the script in an environment that provides `@oai/artifact-tool`, as required
by the skill's `presentations:Presentations` workflow:

```bash
node build-pptx.mjs
```

The script writes the PPTX beside itself and generates temporary `preview/`,
`layout/`, and `qa/` validation directories. Those validation directories are
ignored by Git.

The standalone HTML file is both the delivered artifact and inspectable HTML
source. Its original Feishu input is not duplicated in this repository. Use the
canonical frame model and reusable builders for new decks rather than copying
its document-specific 81-frame content.
