# HTML to editable PPTX component contract

Use this contract whenever an approved CCNU HTML deck is the PowerPoint visual reference. Preserve component identity, hierarchy, geometry, and wording. Never choose a new PowerPoint layout from extracted plain text.

## Required process

1. Inspect the HTML classes used by every `.frame`.
2. Run `scripts/extract_html_layout.mjs` at 1280×720.
3. Create a component ledger keyed by stable frame id.
4. Import `renderMeasuredHtmlLayout()` from `assets/pptx/ccnu-components.mjs` and rebuild every measured background, border, text line, image rectangle, table cell, and caption with native editable PowerPoint objects.
5. Compare all corresponding HTML and PPTX frames at 1280×720.
6. Reject the PPTX if any rich component becomes a generic bullet list, plain paragraph, unrelated layout, or full-frame screenshot.

## One-to-one mappings

| HTML component | Required editable PowerPoint treatment | Forbidden substitution |
|---|---|---|
| `card-grid`, `card-grid cols-1/2/3` | Preserve grid columns, rows, gaps, card fills, borders, label/body hierarchy, and emphasis state. Create one shape per card plus separate label and body textboxes. | One bullet list, one merged textbox, SmartArt, or a different card layout |
| `card`, `card positive`, `card warning` | Preserve each card rectangle, semantic fill/border, title, body, and relative size. | Plain paragraph or bullet |
| `callout`, `callout takeaway`, `callout definition`, `callout warning` | Preserve the callout background, accent rule, label, body, padding, and position as separate editable objects. | Bullet, quote style, generic banner, or flattened image |
| `stats`, `stat` | Preserve the metric grid and create separate editable value, label, and note textboxes for every statistic. | Bulleted metrics, ordinary table, or merged paragraph |
| `code-box`, `code-label` | Preserve the code background, border, label, monospace text, line structure, and syntax emphasis where present. | Screenshot, proportional-font paragraph, or summarized bullets |
| `step-stack` | Preserve ordered step containers, number/label hierarchy, connectors or spacing, and step order. | Numbered bullet list or timeline with different geometry |
| `constraint-map` | Preserve the complete matrix/grid, central emphasized node, surrounding nodes, fills, borders, and exact coordinates. | Bullets, generic matrix, SmartArt, or simplified diagram |
| `decision` | Preserve the decision rows and columns, label/value roles, cell boundaries, and emphasis. | Bullets or unrelated comparison table |
| `formula-flow` | Preserve every stage, operator, arrow/connector, formula label, and alignment. Use native text and shapes; retain equation source. | Single equation textbox or prose summary |
| `big-method` | Preserve each numbered method step as its own editable number marker and text object with the same geometry. | Numbered list |
| `columns two-col`, `text-image` | Preserve column widths, gutter, vertical alignment, image fit, caption, and any nested components. | Reversed columns, resized generic two-column template, or bullets beside a thumbnail |
| `table-wrap`, `compact-table` | Preserve row/column geometry, header fill, borders, alignment, and cell text as a native table or editable cell shapes. | Screenshot, plain text, or reformatted table |
| `image-panel`, `image-panel mini` | Preserve the source image, `contain`/`cover` behavior, frame size, caption, and fallback-free placement. | Cropped replacement, decorative image frame, or omitted caption |
| `reference-list` | Preserve IEEE numbering, two-column pagination, hanging-indent geometry, wording, URLs, and visible order. | Bullets, shortened citations, or different pagination |
| `item-list`, `enum-list` | Use native editable list text only when the HTML itself is a list. Preserve marker type, indentation, line breaks, and spacing. | Applying bullet treatment to non-list components |

Nested components remain nested. For example, `columns two-col` containing `card-grid` and `callout` must remain a two-column layout containing native cards and a native callout; the outer column layout does not authorize flattening its children.

## Visual-line rule

PowerPoint may rewrap mixed Chinese and Latin text differently from the browser. When that happens:

- use the measured visual lines from `html-layout.json`;
- create one editable textbox per measured line;
- keep the original element bounds, font size, weight, color, and alignment;
- do not reduce font size or rewrite copy to force a fit.

## Component ledger

Record at least:

```json
{
  "frameId": "frame-39",
  "htmlComponents": [
    { "class": "constraint-map", "count": 1 },
    { "class": "callout takeaway", "count": 1 }
  ],
  "pptxObjects": [
    "html-box-*",
    "html-text-*-line-*"
  ],
  "status": "matched"
}
```

Reject the frame when:

- an HTML component has no PPTX counterpart;
- component counts differ without an explicit renderer-only reason;
- a component is represented by objects named `body-bullet`, `body-line`, or another generic fallback;
- the PPTX uses the right words but the wrong component silhouette.

## Required example inspection

Use `examples/deepseek-r1/` as the reference implementation:

- `EXAMPLE.md` identifies representative frames.
- `html-layout.json` demonstrates measured boxes, visual text lines, and image rectangles for all 81 frames.
- `build-pptx.mjs` demonstrates the shared `renderMeasuredHtmlLayout()` renderer and a document-specific image resolver.
- The paired HTML and PPTX files provide the visual regression baseline.

Study the example implementation before writing a new HTML-parity conversion. Reuse the bundled renderer; replace only document-specific content, assets, metadata, and section structure.
