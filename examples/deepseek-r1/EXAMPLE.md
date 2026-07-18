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
- `assets/`: source figures and CCNU seal used by the frame model.
- `build-pptx.mjs`: editable PPTX generator and validation exporter.

## Rebuild the editable PPTX

Run the script in an environment that provides `@oai/artifact-tool`, as required
by the skill's `presentations:Presentations` workflow:

```bash
node build-pptx.mjs
```

The script writes the PPTX beside itself and generates temporary `preview/`,
`layout/`, and `qa/` validation directories. Those validation directories are
ignored by Git.

The HTML file is preserved as the exact delivered artifact. Its source deck was
generated from the original Feishu document; that external source document is
not duplicated in this repository.
