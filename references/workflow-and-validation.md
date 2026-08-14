# Workflow and validation

## Content workflow

### 1. Extract

- Read the entire source rather than only the first screen or summary.
- Inventory headings, paragraphs, images, equations, tables, code, links, and citations.
- Record inaccessible resources explicitly.

### 2. Calibrate

Use the user's audience, takeaway, narrative, purpose, length, and density choices. For a technical but non-specialist audience:

- give motivation and vocabulary before detailed mechanisms;
- show intuition before equations;
- define acronyms on first use;
- use recap or synthesis frames after dense sections.

### 3. Outline

Apply the academic-pptx narrative rules, then create one canonical frame map with:

- frame number;
- section;
- frame title;
- one-sentence purpose;
- source elements used;
- proposed visual;
- speaker note or transition when useful.
- an action title or explicit section/contents role;
- a stable frame id shared by HTML, XeLaTeX, and PPTX.

For multi-format work:

1. Copy `assets/slide-model.example.json`.
2. Follow `references/slide-model.schema.json`.
3. Validate with `node scripts/validate_slide_model.mjs <model.json>`.
4. Keep metadata and section ids in the model; do not repeat fixed author, institute, date, or total-frame constants in renderer code.

For 40+ speaker-led frames, distribute content across section dividers, concept frames, mechanism frames, examples, deployment/practice, synthesis, and references. Do not increase density just to reduce frame count.

### 4. Preserve

When converting a source document without permission to rewrite:

- do not delete or summarize away substantive content;
- do not invent claims, metrics, citations, or figure meanings;
- preserve links and source attribution;
- split material across additional frames;
- use layout changes, callouts, diagrams, and progressive disclosure without changing semantics.

### 5. Format references

- Use IEEE numbered references by default for computer-science and engineering decks unless the user requests another style.
- For online sources with incomplete metadata, do not invent authors, dates, venues, or identifiers. Preserve the supplied title, source label, and URL, then use `[Online]. Available:` and the actual access date.
- Keep the same reference numbering, wording, URLs, and pagination across HTML, XeLaTeX, and PPTX.
- Use a hanging indent and make URLs clickable in HTML; keep the full visible citation editable in PPTX.
- Paginate by measured fit. The DeepSeek example used up to 16 short references per 1280×720 frame in two columns; treat that as a density ceiling, not a mandatory count.

## HTML viewport contract

Every frame must use:

```css
.frame {
  width: 100vw;
  height: 100vh;
  height: 100dvh;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.frame-content {
  flex: 1;
  min-height: 0;
  max-height: 100%;
  overflow: hidden;
}
```

Use `clamp()` for typography, padding, gaps, header height, title-bar height, footer height, images, and equations.

Required height breakpoints:

- below 700 px: reduce chrome and spacing;
- below 600 px: compact title frame and hide nonessential hints;
- below 500 px: use landscape-phone typography and a one-line navigation layout.

## Readability targets

At normal desktop presentation sizes:

- body text should generally resolve to 20–24 px;
- title metadata should resolve to 24–27 px;
- author should resolve to 28–32 px;
- frame titles should resolve to roughly 30–36 px;
- display equations should resolve to 26–30 px.

If content does not fit, use this order:

1. split the frame;
2. shorten labels without changing meaning;
3. replace prose with an accurate diagram or table;
4. move secondary detail to a continuation frame;
5. reduce nonessential spacing;
6. only then adjust type within the declared lower bounds.

## Automated HTML checks

At each required viewport, inspect each `.frame` and `.frame-content`:

```js
({
  clientWidth: el.clientWidth,
  clientHeight: el.clientHeight,
  scrollWidth: el.scrollWidth,
  scrollHeight: el.scrollHeight
})
```

Require equal client and scroll dimensions. A one-pixel frame-level discrepancy caused solely by fractional browser rounding may be accepted only if:

- `.frame-content` dimensions match;
- no visible descendant crosses the frame bounds;
- screenshots show no clipping;
- navigation and footer remain fully visible.

Ignore nonvisual MathML `annotation` nodes when checking descendant bounds.

For equation-bearing split layouts, check the visible KaTeX glyph layer rather than only the `.equation` container: `scrollWidth` must not exceed `clientWidth`, and no visible formula glyph may intersect a primary image in the neighboring column. A formula that paints outside its narrow column must be resized, reflowed, or moved to a separate line before delivery.

Use external local assets for the default editable HTML. Require zero Base64/data URI images in the lightweight build, keep its relative resource paths valid, and use that lightweight file for subsequent model-assisted edits. When a single-file deliverable is explicitly requested, run `scripts/embed_html_assets.mjs` into a separate standalone output, verify that no required local `<img src>` path remains, and retain the lightweight source without overwriting it.

For the HTML overview rail, also require:

- the number of rail dots equals the number of `.frame` elements;
- exactly one dot has `aria-current="page"`;
- section frames receive the section-marker style;
- clicking a dot, keyboard navigation, and manual scrolling all update the same active dot;
- all dots remain visible at the required desktop and phone viewports.

## Visual checks

Render and inspect:

- title frame;
- one text frame;
- one theorem/definition frame;
- one equation frame;
- one figure/table frame;
- one short landscape-phone frame;
- final references or closing frame.

Verify:

- metadata is readable and not lost in whitespace;
- the title date comes from user input or the current execution date, not a fixed date stored in the skill;
- title bands do not wrap awkwardly;
- Chinese and Latin fonts render;
- KaTeX equations appear exactly once;
- logo is sharp, proportional, and portable;
- top progress matches the current section;
- footer author, institute, title, and counter are correct;
- keyboard hints do not overlap the footer.
- contents and section-overview frames match the original Beamer behavior;
- example/proof blocks, tables, captions, references, code, and algorithms use the CCNU component rules.

## Beamer checks

Compile with XeLaTeX through `latexmk`. Stop on errors. Then inspect:

- missing fonts or glyphs;
- overfull boxes;
- clipped equations and code;
- broken image paths;
- navigation dots and section transitions;
- correct current/total frame count;
- title and footer metadata.

## HTML-to-PDF checks

- Export with `scripts/render_html_pdf.mjs`; do not rely on an unconfigured browser Print command.
- Require one 16:9 PDF page per HTML `.frame`, with identical order and frame count.
- Render every resulting PDF page to PNG and assemble a numbered contact sheet covering the complete deck.
- Inspect the complete thumbnail overview first. Prefer one readable sheet; if the page count would make thumbnails too small to judge layout, split it into the fewest readable, consecutive numbered sheets. Do not omit pages merely to keep a single sheet.
- Flag pages with suspicious density, clipping, overlap, whitespace, image scale/crop, equation width, missing glyphs, broken assets, inconsistent chrome, or incorrect counters, then inspect only those pages at original resolution. Also open a page at full resolution whenever the thumbnail cannot prove a text- or equation-level claim.
- Verify that backgrounds, Chinese and Latin glyphs, images, CCNU chrome, counters, and links are present, and that no extra blank page was added.
- Interactive-only controls such as the overview rail and navigation buttons should not appear in the static PDF.

## PowerPoint checks

Use `presentations:Presentations` and its bundled tools:

- render all slides to PNG;
- run the slide overflow test;
- inspect the exported deck for native textboxes, shapes, tables, charts, and images;
- verify that ordinary text and chrome were not flattened;
- open the PPTX in a compatible editor when available and confirm text can be selected.

Use the CCNU template as the sole visual source. Do not mix in another template library.

## Cross-format parity

When two or more formats are requested:

1. Use the same stable frame ids and frame order.
2. Render XeLaTeX PDF pages, HTML frames at 1280x720, and PPTX slides at 1280x720.
3. Run `scripts/compare_renders.py` for diagnostic image differences.
4. Inspect every frame pair visually at full size.
5. Record intentional deviations in a parity ledger.
6. Reject delivery for mismatched content, counters, section state, missing chrome, clipped elements, or unexplained layout drift.
7. Preserve component semantics across renderers: an HTML card, callout, theorem block, comparison row, or caption must remain the corresponding native editable component in PPTX rather than degrading into a generic bullet list.
8. Treat the reference render as a pixel-level specification. Do not use a different theme, generic layout, substitute component, or approximate visual treatment.
9. Overlay equal-size renders and inspect both the composite and difference image. Fixed chrome should align within 1 px and content geometry within 2 px, apart from documented glyph antialiasing or equation-engine differences.
10. If exact native reconstruction is blocked, report the specific unsupported treatment and pause rather than delivering a stylistic substitute.
11. Run the PPTX starter from its JSON metadata configuration. Reject unresolved placeholders such as `所属院系`, `会议名称`, fixed years, or a hard-coded total-frame count.

## Delivery

- Keep final deliverables separate from scratch screenshots.
- Open the resulting HTML or PDF.
- State output path, mode, frame count, and validation sizes.
- Mention any source resources that could not be accessed or preserved.
