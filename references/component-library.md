# Reusable HTML and editable PPTX components

Use the bundled component code before authoring a layout from scratch:

- `assets/html/ccnu-components.css`: responsive HTML component styles.
- `assets/html/ccnu-component-gallery.html`: copyable semantic markup and a visual gallery.
- `assets/pptx/ccnu-components.mjs`: matching native editable PowerPoint components plus the exact HTML-layout renderer.
- `examples/deepseek-r1/`: 81-frame regression example using the exact renderer.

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

Do not rebuild the frame with the high-level preset functions. Browser layout is
authoritative, including nested components and responsive geometry:

1. Run `scripts/extract_html_layout.mjs` at 1280×720.
2. Load the resulting `html-layout.json`.
3. Call `renderMeasuredHtmlLayout(slide, layout, { resolveImage })`.
4. Add the common deck chrome from the starter.
5. Compare rendered HTML and PPTX frames at the same dimensions.

Example:

```js
import { renderMeasuredHtmlLayout } from "./ccnu-components.mjs";

await renderMeasuredHtmlLayout(slide, htmlLayouts[index], {
  resolveImage: async (image, imageIndex) => {
    const source = model.images.find(candidate => candidate.alt === image.alt)
      || model.images[imageIndex];
    return {
      blob: await readImageBlob(source.path),
      contentType: source.contentType,
      alt: image.alt,
      fit: image.fit,
    };
  },
});
```

This path creates editable rectangles, border rules, textboxes for measured
visual lines, and ordinary PowerPoint image objects. It does not use a
full-frame screenshot or generic bullet fallback.

## Accuracy rules

- Reuse design tokens; do not restyle a component independently in HTML and PPTX.
- Preserve component identity, order, nesting, count, and semantic variants.
- Preserve HTML visual line breaks when PowerPoint reflow differs.
- Use the high-level PPTX functions for new content; use the measured renderer
  for approved HTML parity.
- Treat the DeepSeek example as the regression baseline. A component-library
  change is incomplete until that example regenerates without overflow or loss
  of editability.
