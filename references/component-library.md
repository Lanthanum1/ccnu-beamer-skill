# Reusable HTML and editable PPTX components

Use the bundled component code before authoring a layout from scratch:

- `assets/html/ccnu-components.css`: responsive HTML component styles.
- `assets/html/ccnu-component-gallery.html`: copyable semantic markup and a visual gallery.
- `assets/pptx/ccnu-components.mjs`: matching native editable PowerPoint components plus the full-frame approved-HTML renderer.
- `examples/deepseek-r1/`: 74-frame canonical presentation regression example using the exact renderer; its prior 81-frame implementation is retained only as `html-to-pptx/legacy-81/`.

## Choose the correct reuse path

### New presentation without an approved HTML reference

Create one component-aware content model, then render the same component names in both formats:

| Semantic component | HTML | Editable PPTX |
|---|---|---|
| cards | `.card-grid` and `.card` | `addCardGrid()` |
| definition or conclusion | `.callout` | `addCallout()` |
| metrics | `.stats` and `.stat` | `addStats()` |
| code | `.code-box` | `addCodeBox()` |
| ordered process | `.step-stack` | `addStepStack()` |
| constraint matrix | `.constraint-map` | `addConstraintMap()` |
| decision matrix | `.decision` | `addDecision()` |
| staged formula/process | `.formula-flow` | `addFormulaFlow()` |
| three-part method | `.big-method` | `addBigMethod()` |

Import the PPTX functions:

```js
import {
  addCardGrid,
  addCallout,
  addStats,
  addCodeBox,
  addStepStack,
  addConstraintMap,
  addDecision,
  addFormulaFlow,
  addBigMethod,
} from "./ccnu-components.mjs";
```

Use stable component names in the canonical content model. Do not infer a
component from string length when the source already identifies its semantics.

### Approved HTML must be converted to editable PPTX

Do not rebuild an approved frame with high-level preset functions. Browser paint
is authoritative: nested geometry, pseudo-elements, navigation chrome, rail
state, and back-to-front layer order all belong to the source contract.

1. Run `scripts/extract_html_pptx_layout.mjs <deck.html> <new-full-layout.json>`.
2. Load its ordered per-frame `paint` items (`shape`, `text`, and `image`).
3. Call `renderMeasuredHtmlFrame(slide, frame, { resolveImage })`; it preserves native shapes, visual-line editable textboxes with rich script runs, and image objects.
4. Add nothing that duplicates extracted chrome or changes the recorded paint order.
5. Export, re-import, and compare raw-size HTML and imported-PPTX renders at the same dimensions. Keep fresh candidate/QA paths rather than overwriting an earlier result.

Example:

```js
import { renderMeasuredHtmlFrame } from "./ccnu-components.mjs";

await renderMeasuredHtmlFrame(slide, fullLayout.frames[index], {
  resolveImage: async (image) => {
    const source = resolveDocumentImage(image);
    return {
      blob: await readImageBlob(source.path),
      contentType: source.contentType,
      alt: image.alt,
      fit: image.fit,
    };
  },
});
```

This path creates native shapes/lines, editable visual-line textboxes with
script-level rich text, and ordinary PowerPoint image objects in the source
paint order. Complex display equations may use documented local transparent
image fallbacks with TeX retained in notes; it never uses a full-frame
screenshot or generic bullet fallback.

## Accuracy rules

- Reuse design tokens; do not restyle a component independently in HTML and PPTX.
- Preserve component identity, order, nesting, count, and semantic variants.
- Preserve HTML visual line breaks when PowerPoint reflow differs. For mixed
  scripts, retain per-run fonts inside the same editable textbox; never assign
  one element-level fallback face to the full line.
- Use the high-level PPTX functions for new content; use the measured renderer
  for approved HTML parity.
- Treat the DeepSeek example as the regression baseline. A component-library
  change is incomplete until that example regenerates without overflow or loss
  of editability, then passes export-and-import QA for shape/image/text/run
  counts, notes, and raw-size visual comparison.
