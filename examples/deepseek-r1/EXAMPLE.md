# DeepSeek-R1 CCNU-Beamer example

This directory contains the completed 81-slide example produced with
`ccnu-beamer-skill`.

The example uses IEEE numbered references for the 95 supplied online sources.
Its editable PPTX preserves the HTML deck's card/callout hierarchy, figure
proportions, captions, CCNU chrome, and navigation rather than reducing content
frames to generic bullet lists.

## Deliverables

- `deepseek-r1-ccnu-academic-slides.html`: responsive interactive deck.
- `deepseek-r1-ccnu-academic-slides.pptx`: native editable PowerPoint deck.
- `slide-model.json`: canonical frame model used for PPTX generation.
- `html-layout.json`: measured 1280×720 HTML component geometry and visual line breaks used by the editable PPTX renderer.
- `assets/`: source figures and CCNU seal used by the frame model.
- `build-pptx.mjs`: editable PPTX generator and validation exporter.

New decks should start from the reusable skill-root resources rather than
copying document-specific constants from this example:

- `../../scripts/build_html.mjs`
- `../../scripts/embed_html_assets.mjs`
- `../../scripts/validate_slide_model.mjs`
- `../../scripts/extract_html_layout.mjs`
- `../../assets/pptx/ccnu-beamer-starter.mjs`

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
