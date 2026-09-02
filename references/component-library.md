# Reusable HTML and editable PPTX components

Use the bundled component code before authoring a layout from scratch:

- `assets/html/ccnu-components.css`: responsive HTML component styles.
- `assets/html/ccnu-component-gallery.html`: copyable semantic markup and a visual gallery.
- `assets/pptx/ccnu-components.mjs`: matching native editable PowerPoint components plus the full-frame approved-HTML renderer.
- `examples/deepseek-r1/`: 74-frame canonical presentation regression example using the exact renderer; the prior 81-frame implementation has been removed.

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

## Canonical frame layout contract

Use `frame.layout` when the communicative arrangement matters more than the
legacy composition heuristic. Omitting `layout`, or setting
`{"preset":"auto"}`, retains the existing automatic component-aware layout.

| Preset | Intended arrangement | Builder behavior |
|---|---|---|
| `auto` | Existing models and ordinary content | Preserves the composition-based image tiers. |
| `hero-visual` | One dominant evidence figure with brief supporting content | Gives an image with `role: "primary"` the largest visual allowance. |
| `split` | Explanatory content beside evidence | Groups all non-image components in the copy column and all images in the visual column, regardless of source order. `layout.ratio` (0.25–0.75, default 0.5) is the visual-column width share. |
| `stacked` | Sequential explanation and visual evidence | Keeps component order in a vertical composition. |
| `two-up` | Two peers such as figures, comparisons, or paired blocks | Uses two equal columns on wide screens. |

Use `stacked` for a short introduction followed by a directly related list or
callout. The group is vertically centered with intrinsic row heights. Do not
leave such frames on an equal-height automatic grid: that creates artificial
mid-slide whitespace while still passing a naive content-union occupancy gate.

Pure-text `auto` compositions also use intrinsic grid rows. Table wrappers hug
the measured table instead of creating a full-height bordered stage; decision
matrices derive `--decision-cols` from the actual canonical columns; and card
grids do not stretch short cards to the footer. Empty bordered area is not
useful whitespace and must not be counted as successful space utilization.

For an image component, set `role` to `primary` for the evidence visual that
must remain legible, or `supporting` for a secondary figure. Unspecified image
roles default to `primary` for compatibility. The responsive renderer collapses
explicit split and two-up layouts on narrow portrait screens. Its short-height
rules preserve a useful primary-image area; do not restore a blanket `22dvh`
mixed-image cap.

For `object-fit: contain`, distinguish the element box from the painted image
content. A wide primary image (natural aspect ratio at least 1.8) normally needs
60–66% of a desktop split; allocate the image first and fit only the necessary
copy beside it. The validator measures the contained painted rectangle and the
visual-column share rather than accepting a large but mostly empty `<img>` box.

Also measure the bitmap's visual-ink bounds: transparent and near-white outer
pixels do not count as evidence area. A diagram exported onto a wide white
canvas can fail image-use validation even when its `<img>` element fills the
column. Preserve the source and declare `fit: cover` with a safe `aspectRatio`
when the crop removes only non-semantic gutters. Never crop meaningful axes,
labels, annotations, photographic context, or evidence. The full-paint IR and
native PPTX renderer must reuse the same image-level crop.

`kind: "closing"` is a shared component, not a normal content layout. The HTML
builder emits `.closing-frame > .closing-body` with the official copied seal and
the frame title (`Thanks`), matching the DeepSeek-R1 baseline. Deck models keep
the closing `components` array empty unless a genuinely different closing has
been explicitly requested.

Desktop split layouts must preserve a cross-render safety gutter on the copy
side. At 1280×720, no visible copy line may enter the last 48 px before the copy
column boundary. This accounts for editable PowerPoint glyph metrics expanding
beyond Chromium's measured visual line. The gutter belongs to the copy column;
do not obtain it by covering text with the image column or by shrinking type.

Section-transition groups use the center of the usable field between the
smoothbars header and footer. Implement this with full-height grid/flex
centering, not a fixed `padding-top`, and keep the group center within 8% of the
usable-field center.

```json
{
  "layout": { "preset": "split", "ratio": 0.56 },
  "components": [
    { "type": "bullets", "items": ["解释证据", "说明结论"] },
    { "type": "image", "src": "assets/result.png", "alt": "实验结果", "role": "primary" },
    { "type": "image", "src": "assets/legend.png", "alt": "图例", "role": "supporting" }
  ]
}
```

### Approved HTML must be converted to editable PPTX

Do not rebuild an approved frame with high-level preset functions. Browser paint
is authoritative: nested geometry, pseudo-elements, navigation chrome, rail
state, and back-to-front layer order all belong to the source contract.

1. Run `scripts/extract_html_pptx_layout.mjs <deck.html> <new-full-layout.json>`.
2. Load its ordered per-frame `paint` items (`shape`, `text`, and `image`).
3. Call `renderMeasuredHtmlFrame(slide, frame, { resolveImage })`; it preserves native shapes, visual-line editable textboxes with rich script runs, image objects, and native tables when the paint IR contains `kind: "table"`.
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
