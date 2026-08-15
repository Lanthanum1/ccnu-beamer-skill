# HTML to editable PPTX

This directory contains the current measured-DOM replication route for
`../presentation/deck.html`, the approved 74-frame speaker-facing HTML deck.
The authoritative input is a full-frame paint IR, not the old boxes/texts-only
`html-layout.json` manifest. Its `paint` list preserves the measured geometry,
computed paint, visual text lines, images, pseudo-elements, and deterministic
draw order needed to recreate the page as native editable PowerPoint objects.

## Rebuild a fresh candidate

All candidate evidence is write-once. Choose new paths for every layout JSON,
equation-asset directory, PPTX, and QA directory; none of these commands
overwrites an existing candidate.

```bash
node ../../../scripts/extract_html_pptx_layout.mjs \
  ../presentation/deck.html \
  full-frame-layout.next.json

node ../../../scripts/build_html_equation_layout_assets.mjs \
  ../presentation/deck.html \
  full-frame-layout.next.json \
  full-frame-layout.next-with-equations.json \
  equation-assets-next

node build-pptx.mjs \
  --output deepseek-r1-html-parity-next.pptx \
  --qa-dir deepseek-r1-html-parity-next.pptx.qa \
  --full-layout full-frame-layout.next-with-equations.json
```

The equation pass has a deliberately narrow fallback: it replaces complex
display KaTeX only with transparent, cropped formula images and puts original
TeX in the IR and PPTX speaker notes. It must never flatten a complete slide,
ordinary text, chrome, tables, cards, or inline prose.

`build-pptx.mjs` uses `renderMeasuredHtmlFrame()` to recreate shapes, images,
and text in paint order. Text remains editable. Mixed Chinese/Latin visual
lines use rich text runs based on browser-measured scripts, so an English token
does not force the complete line into an English typeface. Its QA exports and
re-imports the PPTX to check named native objects, object counts, notes, and
text-run fonts before per-slide rendered comparisons.

`legacy-81/` is retained solely as a historical before-improvement comparison.
Its model, layout, script, and PPTX represent the old 81-frame deck and must
not be used as input or delivery target for the current 74-frame presentation.
