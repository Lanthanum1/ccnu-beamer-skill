# DeepSeek-R1 HTML to PPTX regression example

This is the single current DeepSeek-R1 example. Its approved visual source is
the 74-frame speaker-facing HTML deck. The editable canonical model has the
same 74 frames and ends with the closing discussion page; it intentionally has
no reference appendix.

## Current inputs

- `presentation/deck.html`: approved 74-frame HTML visual source. It uses
  physical build-time profile filtering, external local images, and no Base64
  image data URIs or runtime frame-removal code.
- `presentation/deck.assets/`: external images required by the HTML deck.
- `assets/`: original readable image paths retained for the canonical model and
  the legacy PPTX baseline.
- `presentation/previews/`: thumbnail resources used by the deck's thumbnail
  drawer; these are part of the interactive HTML, not QA cache.
- `slide-model.canonical.json`: the 74-frame canonical editing source. The
  per-frame workspace is derived, not committed; regenerate it on demand and it
  reassembles byte-identically:

  ```bash
  node scripts/split_slide_model.mjs \
    examples/deepseek-r1/slide-model.canonical.json \
    examples/deepseek-r1/frame-workspace
  node scripts/assemble_slide_model.mjs \
    examples/deepseek-r1/frame-workspace \
    examples/deepseek-r1/slide-model.reassembled.json
  ```
- `html-to-pptx/`: the current full-frame 1280×720 paint IR, display-equation
  assets, and native editable PPTX builder for this 74-frame presentation.

## HTML to editable PPTX

The current PPTX target is `presentation/deck.html`, not the former 81-frame
standalone deck. The builder consumes a full-frame paint IR rather than the old
boxes/texts-only layout manifest. Extract an IR into a fresh path:

```bash
node scripts/extract_html_pptx_layout.mjs \
  examples/deepseek-r1/presentation/deck.html \
  examples/deepseek-r1/html-to-pptx/full-frame-layout.next.json
```

Then run the display-equation pass into two additional fresh paths. It creates
only cropped transparent equation assets; all other page content remains native
and editable in PPTX. The original TeX is retained in the IR and speaker notes.

```bash
node scripts/build_html_equation_layout_assets.mjs \
  examples/deepseek-r1/presentation/deck.html \
  examples/deepseek-r1/html-to-pptx/full-frame-layout.next.json \
  examples/deepseek-r1/html-to-pptx/full-frame-layout.next-with-equations.json \
  examples/deepseek-r1/html-to-pptx/equation-assets-next
```

Build with the example builder, again choosing a fresh output and QA directory:

```bash
node examples/deepseek-r1/html-to-pptx/build-pptx.mjs \
  --output examples/deepseek-r1/html-to-pptx/deepseek-r1-html-parity-next.pptx \
  --qa-dir examples/deepseek-r1/html-to-pptx/deepseek-r1-html-parity-next.pptx.qa \
  --full-layout examples/deepseek-r1/html-to-pptx/full-frame-layout.next-with-equations.json
```

The builder measures visual lines and creates native editable text boxes. For a
mixed Chinese/Latin line, its rich text runs retain the browser-measured
script-specific fonts; the presence of English must not change the Chinese part
of that line to an English font. Export/import QA verifies named objects,
counts, speaker notes, and editable text-run fonts before image comparison.

The former 81-page baseline, its reference appendix, and rebuildable PPTX QA
outputs have been removed. The 74-page deck is the only supported source and
delivery target.
