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

Choose the frame layout while making this map. Leave `layout` absent (or use
`preset: auto`) for backwards-compatible composition inference. Use
`hero-visual`, `split`, `stacked`, or `two-up` when the relationship is part of
the frame's meaning. For `split`, `layout.ratio` is the 0.25–0.75 share reserved
for the visual column; mark the key evidence image as `role: primary` and
secondary images as `role: supporting`. The HTML builder groups all non-image
components and all images into the two split columns, so input order cannot
silently shrink or strand the evidence visual.

For 40+ speaker-led frames, distribute content across section dividers, concept frames, mechanism frames, examples, deployment/practice, synthesis, and references. Do not increase density just to reduce frame count.

### 4. Preserve

When converting a source document without permission to rewrite:

- do not delete or summarize away substantive content;
- do not invent claims, metrics, citations, or figure meanings;
- preserve links and source attribution;
- split material across additional frames;
- use layout changes, callouts, diagrams, and progressive disclosure without changing semantics.

### 5. Format references

- By default, do **not** add a final bibliography/appendix section. Put only the sources used by each frame in a small citation strip directly above the two-level footer.
- Use IEEE short form: `[n] 作者/机构, “标题,” 载体或来源, 年份。` For a web source, append `[Online]` and retain its supplied URL as a hyperlink in HTML and PPTX rather than visible text. Do not invent authors, dates, venues, identifiers, or other bibliographic metadata absent from the source.
- Keep the numbering, wording, and URLs stable across HTML, XeLaTeX, and PPTX. The citation strip must be readable but visually subordinate, set in gray `#6B7280` (normally 9–11 pt in PPTX), and remain native editable text in PPTX.
- If a frame has too many sources for one or two citation lines, split the substantive content into additional frames. Create dedicated reference pages only when the user explicitly requests them.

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

For every explicit `split`, `hero-visual`, `stacked`, or `two-up` frame, also
inspect the declared primary image at 1280×720 and the short-height phone
viewport. It must retain a materially larger usable area than supporting images
and must not be forced into a global mixed-image `22dvh` cap. At narrow portrait
widths, verify the renderer's single-column split/two-up fallback still keeps
copy, images, captions, footer, and navigation inside the frame.

At 1280×720, measure the client rects of the actual rendered text lines inside
each explicit split copy column. Require at least 48 px between the rightmost
line pixel and the copy-column boundary. This is an editable-PPTX safety gate:
HTML scroll bounds alone cannot detect a PowerPoint glyph run painting into the
adjacent visual column. After import, also reject any text-box paint that
intersects the visual-column guard rectangle.

For section-transition frames, compare the union center of the visible section
number, title, and subtitle with the center of the usable frame-content region.
The normalized vertical offset must not exceed 0.08 in either direction. A
fixed top padding is not vertical centering and must fail this gate.

For visual-free frames whose direct semantic components are an introduction and
a related list, measure the gaps between consecutive component rectangles. A
gap greater than 12% of the usable content height is a fragmented text stack and
must fail, even if the union of the separated components satisfies the overall
height-occupancy threshold. A declared compact `stacked` text group may use a
lower 22% height-occupancy floor because its balance is established by grouping
and centering rather than artificial row stretching.

Inspect the utilization inside visible semantic containers, not only their
outer union. Require a table to use at least 80% of its wrapper height and a
decision matrix's real columns to use at least 80% of its width. For cards taller
than 160 px, reject painted text occupying less than 30% of the card height.
These gates prevent empty bordered stages from passing density checks.

For `object-fit: contain` images, calculate the actual painted content rectangle
from the element box and natural aspect ratio. On desktop splits, a primary
image with natural aspect ratio at least 1.8 must receive at least 60% of the
split width. A 100%-wide `<img>` element whose contained bitmap is still small
does not satisfy the image-utilization requirement.

For local raster/SVG images, also compute a visual-ink bounding box by ignoring
transparent and near-white outer pixels. Apply the declared `contain`/`cover`
transform to that ink box and require the transformed ink—not the source file
canvas—to fill an allocated-region axis by at least 72%, while the full painted
bitmap retains the 80% axis gate. Emit
`primary-visual-ink-underused` when a large empty canvas hides a small diagram.
Encode an approved whitespace-only crop as image-level `fit: cover` plus
`aspectRatio` so HTML and editable PPTX stay synchronized.

Verify the closing frame against the shared DeepSeek-R1 baseline: smoothbars,
centered official seal, `Thanks`, and the two-level footer, with no ordinary
frame-title band or deck-specific prose panel. This is emitted from
`kind: closing`; do not reproduce it manually in each model.

Use external local assets for the default editable HTML. Require zero Base64/data URI images in the lightweight build, keep its relative resource paths valid, and use that lightweight file for subsequent model-assisted edits. When a single-file deliverable is explicitly requested, run `scripts/embed_html_assets.mjs` into a separate standalone output, verify that no required local `<img src>` path remains, and retain the lightweight source without overwriting it.

For the HTML overview rail, also require:

- the number of rail dots equals the number of `.frame` elements;
- exactly one dot has `aria-current="page"`;
- section frames receive the section-marker style;
- clicking a dot, keyboard navigation, and manual scrolling all update the same active dot;
- all dots remain visible at the required desktop and phone viewports.

## Visible-scene and ownership checks

Scroll bounds alone do not prove that a slide is readable. For every visible
semantic component, collect its source node, role, rectangle, parent owner,
and final paint ordinal. Require a source-to-scene ledger with these gates:

- each required visible glyph range/visual fragment has exactly one text owner;
  aggregate parents may not duplicate a leaf child, and direct fragments around
  inline content must retain their source order and measured gaps;
- accessibility-only nodes, speaker notes, hidden fallbacks, and nonvisual
  MathML are excluded unless separately declared as a visible source;
- backgrounds contain their own content with the source padding relationship;
  images and captions remain associated and non-intersecting unless the source
  explicitly overlays them;
- inspect positive-area intersections in final paint order. Text inside its own
  background, a border on its own panel, and an explicitly declared overlay are
  allowed only when both owners, order, and reason are recorded. An opaque later
  object covering required text, caption, navigation control, or evidence image
  is a blocking occlusion;
- visible pseudo-element text/icons require a semantic extraction path. A
  pseudo-element that can only be treated as an unexplained background is a
  blocker, not a reason to omit it.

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

For an approved HTML source, additionally require the following evidence chain:

1. Extract a fresh 1280×720 full-frame paint manifest after fonts and images
   are ready. Capture native shapes, text, images, pseudo-elements, and fixed
   chrome in browser paint order; exclude hidden accessibility/notes subtrees.
2. Use one native textbox per measured visual line with fitting and wrapping
   disabled. Retain measured rich-text script runs inside that textbox, rather
   than applying an element-level dominant font to a mixed-script line. First
   inventory actual browser-loaded faces and target-editor availability; verify
   exact run concatenation, UTF-16 ranges, and typefaces for ordinary CJK,
   Latin/digits/punctuation, monospaced code, and native/simple math as
   applicable.
   A single-script text node is not necessarily a single visual line. If its
   DOM range returns multiple client rects, measure character positions and
   emit one textbox per painted line; do not collapse the rect union into one
   nowrap textbox.
3. Use a local transparent image only for a complex display equation that has
   no faithful native representation. Retain its TeX in speaker notes and do
   not replace full frames, inline equations, or adjacent prose with an image.
4. Write a fresh PPTX and a fresh QA directory; never overwrite a prior
   candidate or its evidence. Produce authoring and re-imported per-slide PNGs,
   layouts, and a montage.
5. Re-import the exported PPTX and reject it unless named shapes, images,
   visual-line textboxes, rich-text run text/typefaces, and speaker notes all
   match the source manifest. Detect missing/substituted fonts explicitly.
   Any approved substitute must have a documented exception plus a fresh
   per-face/weight/size Chromium→export→import metric probe and raw render diff;
   otherwise block delivery. Never reuse a global baseline correction across
   faces or renderers.
6. Treat every local output-side geometry repair as reusable calibration data,
   not a hidden renderer heuristic. Record its versioned metrics-profile key,
   source/target renderer fingerprints, probe evidence, tolerance, and explicit
   origin/frame envelope. Compare source-line, calibrated native-frame, and
   imported bounds; reject a correction that exceeds its envelope, triggers
   reflow, or intrudes into a guarded sibling, panel, image, caption, rail, or
   footer rectangle.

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
   Do not crop, translate, resize, or mask either render before comparison.
10. If exact native reconstruction is blocked, report the specific unsupported treatment and pause rather than delivering a stylistic substitute.
11. Run the PPTX starter from its JSON metadata configuration. Reject unresolved placeholders such as `所属院系`, `会议名称`, fixed years, or a hard-coded total-frame count.
12. Use the source/imported scene ledgers to compare text ownership, component
    containment, image-caption relations, authorized overlaps, paint order, and
    native primitive type. A raw image diff is final evidence, not a substitute
    for these attributable structural checks.

## Delivery

- Keep final deliverables separate from scratch screenshots.
- Open the resulting HTML or PDF.
- State output path, mode, frame count, and validation sizes.
- Mention any source resources that could not be accessed or preserved.
