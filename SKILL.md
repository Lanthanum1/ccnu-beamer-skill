---
name: ccnu-beamer-skill
description: Create, convert, or restyle academic presentations with the Central China Normal University CCNU-Beamer visual system across responsive HTML, Beamer/XeLaTeX PDF, and native editable PowerPoint. Use for CCNU or 华中师范大学 presentations, lab meetings, conference talks, lectures, thesis defenses, PDF-to-slides conversion, editable PPTX delivery, and requests that reference the local CCNU-Beamer template or ask for CCNU colors, logo, smoothbars navigation, circular progress markers, theorem blocks, two-level footers, or cross-format visual parity.
---

# CCNU Beamer Slides

Create academically authentic CCNU presentations from source material or an existing deck. Preserve the source meaning and render one canonical frame plan into HTML, XeLaTeX/PDF, or native editable PPTX.

## Required skills and references

Before generating or editing slides:

1. Read [references/theme-spec.md](references/theme-spec.md) for the canonical visual language.
2. Read [references/workflow-and-validation.md](references/workflow-and-validation.md) for content planning and acceptance checks.
3. Read [references/parity-matrix.md](references/parity-matrix.md) whenever multiple output formats or the HTML template are involved.
4. Read [references/component-library.md](references/component-library.md) before generating HTML or PowerPoint content frames.
5. Read [references/html-to-pptx-components.md](references/html-to-pptx-components.md) whenever converting approved HTML to editable PowerPoint.
6. Read [references/pptx-mode.md](references/pptx-mode.md) before producing PowerPoint.
7. Read [references/html-visual-routing.md](references/html-visual-routing.md) before generating HTML that may benefit from charts, diagrams, or illustrations.
8. Use the bundled assets rather than recreating the logo or theme from memory.

Apply these companion skills:

- Use `pdf` to extract, render, inspect, and compare source or XeLaTeX PDFs.
- Use `academic-pptx` for academic argument structure, action titles, citation discipline, and slide-pattern decisions.
- Use `presentations:Presentations` for native PPTX implementation, rendering, inspection, overflow checks, and export.

These are conditional execution dependencies. HTML and XeLaTeX generation remain self-contained after content has been acquired.

## Select the output mode

- **Responsive HTML**: Default for interactive previews or web delivery. Its default deliverable is the lightweight canonical presentation build: canonical model → physical `presentation`-profile HTML → external local asset directory → incremental visual QA. Start from `assets/html/ccnu-beamer-template.html` and reuse `assets/html/ccnu-components.css`. Generate `full`/appendix output, a Base64 standalone file, or any runtime-hidden-frame variant only on explicit request.
- **Beamer/XeLaTeX**: Use when the user requests `.tex`, Beamer, or PDF. Copy `assets/latex/CCNU.sty`, `assets/latex/slide-starter.tex`, `assets/latex/latexmkrc`, and `assets/logo/CCNU.jpg`.
- **Native editable PPTX**: Use when the user requests PowerPoint or an editable deck. Follow `references/pptx-mode.md`, copy `assets/pptx/ccnu-beamer-starter.mjs`, `assets/pptx/ccnu-components.mjs`, `assets/pptx/metrics-profile.mjs`, and `assets/pptx/metrics-profiles/` into the presentation workspace, and build with `@oai/artifact-tool`.
- **Multi-format parity**: Create one canonical frame map, then render every requested format from it. Treat the HTML/XeLaTeX rendering as the pixel-level visual target for PPTX. Do not author three independent decks and do not substitute another style.
- **Existing-deck restyle**: Retain the existing slide order and content unless the user authorizes restructuring; replace its theme layer with the CCNU system.

## Establish presentation intent

Reuse answers already supplied in the conversation. Ask only for missing decisions that materially affect the result:

- purpose and approximate frame count;
- audience expertise;
- one core takeaway;
- narrative arc;
- speaker-led versus document-like information density;
- output mode if it is not inferable.

When the user provides a document, fetch or extract the complete content before outlining. Preserve wording, citations, figures, links, and section coverage unless the user explicitly permits rewriting or omission.

## Build the content architecture

1. Inventory headings, claims, equations, figures, tables, examples, and references.
2. Map the source to a teaching or research narrative. For technical non-specialists, introduce intuition before formalism.
3. Create a frame-level outline before styling.
   - For multi-format work, start from `assets/slide-model.example.json`, follow `references/slide-model.schema.json`, and run `node scripts/validate_slide_model.mjs <model.json>`.
4. Keep one communicative job per frame. Split content rather than shrinking text.
5. Derive the smoothbars navigation from the top-level sections. Use circular markers to show subsection or frame progress.
6. Include a title frame, contents frame, section transitions, and final synthesis. **Do not add end-of-deck reference or bibliography pages by default.** Put each slide's directly used sources in a small, editable **gray (`#6B7280`)** citation strip immediately above the two-level footer, using IEEE short form: `[n] 作者/机构, “标题,” 载体或来源, 年份。` Use `[Online]` for web sources and retain the supplied URL as a hyperlink in HTML/PPTX rather than displaying it. Keep the source numbering stable across formats. Create standalone reference pages only when the user explicitly asks for them or when full per-slide entries cannot fit even after splitting the content slide.
7. Run the academic `ghost deck` test: the frame titles alone must communicate the argument.

For a speaker-led deck, prefer one claim, one diagram, one equation group, or three short bullets per frame. Do not turn source paragraphs into dense wall text.

## Generate responsive HTML

Before authoring frames, make a frame-level visual plan and apply
[references/html-visual-routing.md](references/html-visual-routing.md). Use a
specialized drawing skill only where a visual explains the claim more clearly
than prose, a table, or an existing source figure. Do not force every available
skill into a deck or add decorative filler merely to vary the pages.

1. Treat the canonical `presentation` build as the default HTML source of truth. Keep it lightweight: reference local image files instead of embedding Base64/data URIs, store assets beside the HTML in a dedicated asset directory, and preserve relative URLs. The default pipeline is canonical model → static profile filtering → lightweight HTML → incremental QA; it must not emit all frames and hide them afterwards.
   - Copy `assets/html/ccnu-beamer-template.html`, `assets/html/ccnu-components.css`, and `assets/logo/CCNU.jpg` beside the output when authoring from the starter.
   - Use the semantic markup in `assets/html/ccnu-component-gallery.html`; do not rewrite common cards, callouts, statistics, code blocks, process stacks, matrices, or method blocks from scratch.
   - For a canonical JSON frame model, generate the lightweight deck with `node scripts/build_html.mjs <model.json> <output.html> <logo>`. The builder copies the seal into `<output-name>.assets/` and rejects Base64/data URI content images.
   - Express a content frame's intended arrangement in `layout`: `auto`, `hero-visual`, `split`, `stacked`, or `two-up`. Omit it or use `auto` to preserve legacy composition inference. In a `split`, `layout.ratio` is the image-column share (0.25–0.75); the builder groups non-image components opposite images regardless of declaration order. Mark images `role: "primary"` or `"supporting"` so the primary evidence visual retains the larger responsive allowance. See `references/component-library.md` for the exact contract.
   - Do not read, regenerate, or use a Base64-heavy standalone HTML file as the model-editing source. Edit the canonical frame model or lightweight HTML instead.
   - Only when the user explicitly requests a portable single-file HTML deliverable, run `node scripts/embed_html_assets.mjs <input.html> <output-standalone.html>` after all figures are final. Keep the lightweight source beside it and do not overwrite it.
   - For iterative edits, follow [references/incremental-html-workflow.md](references/incremental-html-workflow.md): split the model into frame files, apply a frame-scoped patch into a new workspace, reassemble, and reuse dependency-hashed screenshots. Run the full visual gate before delivery or after any shared renderer/style/navigation change.
   - Record named output variants in canonical `profiles` and put page membership in each frame's `includeIn`. Select them with `build_html.mjs --profile <name>`; default to `--profile presentation` when it exists, and generate `full` only on explicit request. Never emit every frame and then delete or hide appendix frames at runtime.
   - When a legacy deck's approved HTML contains richer layout semantics than its old model, migrate profile membership into canonical data but compile the selected frames from the approved HTML with `build_html_profile_from_approved_html.mjs`. Do not redraw it with the simplified generic renderer merely to obtain canonical structure.
2. Replace the sample metadata, navigation sections, frame content, and counters.
   - Do not store a fixed calendar date in the skill template.
   - If the user does not supply a date, use the current date from the execution environment in `YYYY年M月D日` form.
   - The standalone starter resolves `[data-presentation-date]` from the viewer's local date.
3. Retain the CCNU chrome:
   - dark smoothbars header;
   - active section highlight and circular progress markers;
   - CCNU-blue frame-title band;
   - two-level footer with author/institute and short title/frame count;
   - right-side overview rail with one clickable dot per frame, an orange current-frame marker, and a distinct section marker;
   - circular bullet and theorem/block styling;
   - centered CCNU seal on the title frame.
4. Render equations with KaTeX. Keep the source TeX in `data-expr` attributes.
5. Use semantic HTML and meaningful image alt text.
6. Keep every `.frame` at exactly `100vh/100dvh` with `overflow:hidden`.
7. Keep the enlarged readable scale from the starter template. Do not reduce desktop body text below `1.25rem` merely to fit content.
   - Do not use equal-height grid rows to distribute a short introduction and its related bullet list across the full slide height. Declare a compact `stacked` layout and center the group as one semantic unit. Occupancy alone is not proof of balance: reject pure-text siblings whose intervening gap exceeds 12% of the usable content height.
   - Do not stretch semantic containers merely to raise slide occupancy. A table wrapper must hug its table, a decision matrix must derive its track count from the supplied columns, and short cards must use intrinsic height. Reject a wrapper whose visible child uses less than 80% of the relevant axis, and reject tall cards whose painted text uses less than 30% of their height.
   - Measure `object-fit:contain` images by their painted content rectangle, not the CSS `<img>` box. For a wide primary image (aspect ratio at least 1.8) in a desktop split, reserve at least 60% of the split width for the visual column unless the frame is explicitly exempted with evidence.
   - Treat transparent or near-white outer pixels as empty canvas rather than visual evidence. Validate the transformed non-empty-pixel (visual-ink) bounds after `contain` or `cover` fitting and require at least 72% use of one allocated-region axis; retain the stricter 80% gate for the full painted bitmap. When a source diagram has large non-semantic gutters, keep the original asset and declare an intentional image-level `fit: cover` plus `aspectRatio` crop that removes only those gutters; HTML and editable PPTX must share the crop.
   - Render every canonical `kind: "closing"` frame with the shared CCNU closing component: centered official seal followed by `Thanks`, no frame-title band, and the standard smoothbars/footer chrome. Do not rebuild an identical closing slide as deck-specific ordinary content.
   - Center section-transition content against the actual usable field between smoothbars and footer. Do not approximate vertical centering with a fixed top padding; validate the content-union center and keep its normalized vertical offset within 8% of the usable field.
   - On desktop `split` frames, reserve a real text-side safety gutter before the visual column (48 px at 1280×720). This is cross-render headroom for editable PowerPoint text metrics, not decorative whitespace. Reject a split when any rendered text line enters that gutter.
8. Implement arrow-key and Space navigation and respect `prefers-reduced-motion`.
9. Include the Beamer components listed in `references/parity-matrix.md`: contents, section overview, example/proof blocks, booktabs tables, numbered captions, per-slide citation strips, and navigation controls.
10. Generate the overview rail from the final frame list and keep it synchronized with keyboard navigation, scrolling, touch navigation, and direct dot clicks.

Do not add gradients, glass effects, neon colors, decorative grids, generic corporate cards, or unapproved university branding.

## Generate Beamer/XeLaTeX

1. Copy the bundled LaTeX assets into a new deck directory.
2. Edit `slide-starter.tex`; keep `aspectratio=169`, `\usepackage{CCNU}`, serif Latin typography, and `xeCJK`.
3. Put the logo at `pic/logo/CCNU.jpg`, or update the path consistently.
4. Organize long decks into section files only when that improves maintainability.
5. Compile with:

```bash
latexmk -xelatex -interaction=nonstopmode -halt-on-error slide-starter.tex
```

6. Inspect the rendered PDF title frame, representative content frames, equations, figures, and final frame.

## Export responsive HTML to PDF

Use this route when an existing HTML deck is the approved source and the user
requests a static PDF of that browser rendering. It is distinct from compiling
the native Beamer/XeLaTeX source.

```bash
node scripts/render_html_pdf.mjs <deck.html> <output.pdf> [chrome-executable]
```

The exporter prints one 1280×720 frame per 16:9 PDF page with backgrounds
enabled. It waits for fonts and images, removes interactive-only overview and
navigation controls, and preserves the HTML frame content and CCNU chrome. Do
not use a generic browser Print command: the responsive deck has no inherent
print pagination contract without this export stylesheet.

After export, require the PDF page count to equal the live HTML `.frame` count
and render every PDF page to PNG. Build a numbered contact sheet that includes
every page and inspect that overview in one visual pass. If one sheet would make
the thumbnails too small to judge layout, split the deck into the fewest
readable, consecutive numbered sheets instead of omitting pages. Flag suspicious
pages from the overview, then open only those pages at original resolution for
text-, equation-, crop-, overlap-, or pixel-level diagnosis. For regression
changes, use `examples/deepseek-r1/presentation/deck.html` and compare its 74
physical HTML frames with the exported PDF page count. The default presentation
profile is filtered during the build, never at runtime.

## Generate native editable PPTX

1. Read `academic-pptx` and `presentations:Presentations` completely, including their required references.
2. Use `@oai/artifact-tool`; do not use `python-pptx`, a screenshot-only conversion, or PDF pages as slide backgrounds.
3. Recreate CCNU chrome, text, tables, charts, blocks, progress markers, and simple diagrams as native editable PowerPoint objects.
   - For new content, import the matching high-level functions from `assets/pptx/ccnu-components.mjs`.
   - For an approved HTML source, use the ordered full-frame paint route in `references/pptx-mode.md`; call `renderMeasuredHtmlFrame()` rather than approximating its component layout with a high-level preset.
4. Keep source photographs, the official logo, and source raster figures as image objects. Do not rasterize ordinary text, bars, bullets, tables, or navigation.
5. Use the same frame map, token values, coordinates, wording, counters, and assets as the HTML and XeLaTeX outputs.
   - When HTML is the approved visual reference, use this route at the source canvas size (normally 1280×720): approved HTML → `node scripts/extract_html_pptx_layout.mjs` or `extract_html_pptx_layout_incremental.mjs` → on-disk full-frame paint IR plus `index.json` / `triage.json` / per-frame slices → optional `node scripts/build_html_equation_layout_assets.mjs ...` display-equation asset pass → `renderMeasuredHtmlFrame()` → export and re-import QA. Do not read the complete paint IR or layout JSON into model context. Inspect with `node scripts/inspect_html_pptx_frame_workspace.mjs <artifacts-dir>`, then `--frame <id> --neighbors 1` for the failing slice only.
   - Do not infer the PPTX layout from extracted plain text, line counts, or image presence. The browser's ordered paint records, visual lines, computed styles, and measured geometry are authoritative.
6. Render every slide, run layout/overflow checks, import the exported PPTX, and inspect that expected named textboxes, shapes, tables, charts, images, text runs, and speaker notes remain addressable.
7. Follow the detailed parity and editability gates in `references/pptx-mode.md`.
8. Reproduce the source renderer element by element. Match positions, dimensions, fills, borders, typography hierarchy, spacing, image fit/crop, captions, and component type at pixel-level geometry. Never replace a source card, callout, block, table, or diagram with a generic bullet list, unrelated layout, or visually similar template.
   - Preserve component identity one for one. Convert HTML `card-grid`, `callout`, `stats`, `code-box`, `step-stack`, `constraint-map`, `decision`, `formula-flow`, `big-method`, tables, figures, and references into their corresponding native editable PowerPoint elements.
   - Inspect the approved HTML together with the incremental artifacts triage (`index.json` / `triage.json`) and the current parity builder in the target workspace before implementing an HTML-parity PPTX. Use `scripts/inspect_html_pptx_frame_workspace.mjs --frame <id>` to load only the affected slice and compact neighbour metadata. Do not open the full-frame paint IR, full layout JSON, or every slice. Do not revive legacy grouped-layout manifests when the full-frame paint route is available.
9. If a source treatment cannot be reproduced with native editable PowerPoint objects, stop and disclose the exact blocker. Do not silently use another style as a fallback.
10. Copy `assets/pptx/ccnu-beamer-starter.mjs`, `assets/pptx/ccnu-components.mjs`, `assets/pptx/metrics-profile.mjs`, `assets/pptx/metrics-profiles/`, and `assets/pptx/ccnu-beamer-config.json`. Put title, subtitle, author, institute, short title, date, and section labels in the JSON configuration; leave `date` empty to resolve the execution date.
11. Reuse the starter's `addSideRail`, `addCardStack`, and `formatIEEEReference` implementations. Render references as a small gray (`#6B7280`) native editable citation strip immediately above the footer, not as default end pages. Use IEEE short form—`[n] 作者/机构, “标题,” 载体或来源, 年份。`—and retain a web URL as a hyperlink rather than visible text; add dedicated bibliography frames only on explicit request.
12. Treat typography as measured source data, not a theme-level guess. Keep the declared CSS font stack as provenance, then inspect both the fonts Chromium actually loaded for the approved HTML and the fonts available to the target PowerPoint editor. Preserve each measured visual line in one editable textbox and use native rich-text runs for its actual glyph/script or semantic spans: ordinary CJK, Latin/digits/punctuation, monospaced code, and native/simple math may legitimately use different faces. A CDP element-level `fontFamilyActual` can describe only dominant glyph usage; never apply it to an entire mixed line. Preserve exact concatenated run text and UTF-16 source ranges. Do not accept substitution, shrink-to-fit, or reflow silently: an unavailable source face requires an approved installed equivalent, a fresh browser→export→import measurement/render-diff pass, and a documented exception; otherwise block delivery.
   - Do not equate “single script” with “single visual line.” When a CJK-only text node returns multiple range client rects, segment it by painted line before creating native textboxes. A union-box shortcut is permitted only when the node has exactly one client rect.
13. Build a component/scene ledger before export. For every HTML frame, record each rich component class and the corresponding named PPTX objects, text runs, images, equation-note fallback, ownership tree, paint ordinal, owner bounds, image-caption pair, authorized overlap, and native primitive semantics where applicable. Require every visible source text fragment exactly once; reject parent/child aggregate duplication, lost direct text, unapproved MathML/accessibility text, non-authorized occlusion, containment failure, paint-order drift, or a shape/border primitive substituted with a visually similar but semantically different construction.
14. For iteration speed, use dependency-hashed frame caches and evidence tiers only under the rules in `references/incremental-html-workflow.md`: reuse a frame only when its full dependency proof matches; preserve full machine validation on every export/import; reserve complete page-level visual evidence and raw RGBA artifacts for release, shared-renderer/style/font/profile changes, or an explicit forensic run. Keep full paint IR and inspection artifacts out of model context; use their compact index, triage summary, and affected frame slices. Routine HTML-parity diagnosis must go through `inspect_html_pptx_frame_workspace.mjs`; a full IR dump is a forensic last resort, not a default read.
    - An approved HTML deck with remote CSS, scripts, or font binaries is not cacheable merely because it happens to render today. First materialize the complete dependency closure into a new local candidate with `scripts/materialize_deck_local_deps.mjs`; preserve source URL, byte hash, integrity result, and license/notice provenance. Do not overwrite the approved source or treat a browser cache as a build input.
    - Before using that candidate for cache hits, render both the approved source and candidate in the same browser, viewport, DPR, and final-frame state. Compare every equal-size frame with an uncropped, unaligned, unmasked raw RGBA diff. Also render the approved source twice: only differences no larger than the source renderer's own repeat-run noise, and confined to the same documented dynamic region, may be accepted. Any content, font, formula, image, or chrome regression blocks promotion.

## Validate and deliver

Follow the full checklist in `references/workflow-and-validation.md`.

### Name final deliverables

- Use a concise, filesystem-safe content title as the final basename, and keep
  that basename identical across requested formats: `<content-title>.html`,
  `<content-title>.pdf`, `<content-title>.pptx`, or `<content-title>.tex`.
- Do not append the theme, implementation property, completion state, or an
  unnecessary version label to a final filename. Avoid suffixes such as
  `CCNU`, `editable`, `可编辑`, `final`, `最终版`, `new`, `新版`, `v2`, or `v3`
  unless the user explicitly requests that qualifier or multiple deliverable
  variants must coexist and the distinction is meaningful.
- Technical suffixes for candidates, QA evidence, caches, layouts, and
  intermediate builds belong only in the scratch workspace; they must not leak
  into final delivery filenames.
- An explicit user-supplied filename or destination takes precedence.

For HTML, test at least:

- 1920×1080 or the user's actual large viewport;
- 1280×720;
- 375×667;
- 667×375;
- 896×414.

Require zero internal scrolling and no clipped text, equations, images, navigation, or footer content. Treat one-pixel browser rounding in `scrollHeight` as acceptable only when visual bounds and content-container dimensions show no clipping.

Also reject an ostensibly valid HTML split when its text lines end flush against the column boundary: PowerPoint's editable font engine may paint beyond the browser-measured line box even when the HTML has no DOM overflow. Require the 1280×720 split-text safety gutter and verify the imported PPTX scene against the visual-column guard rectangle.

For visual review, cover every page first through a numbered contact sheet. Prefer one readable all-page sheet; when the deck is too long for legible thumbnails, use the fewest consecutive sheets that preserve useful layout visibility. After incremental QA, build the sheet from cached screenshots with `node scripts/build_html_contact_sheet.mjs <cache-dir>`. Use `--only-miss` during iteration so stdout lists only cache-miss / overflow-failed frames; generate the full numbered sheet before delivery. Use the overview to identify suspicious pages, then open only those pages at original resolution for typography, equation, crop, overlap, or pixel-precise diagnosis. Do not serially open every full-resolution page in the normal review loop.

When multiple formats are requested, render them to equal-size PNGs and compare corresponding frames. Require:

- identical frame count, order, titles, section state, counters, wording, and assets;
- matching 16:9 geometry, colors, alignment, and component hierarchy;
- no unexplained visual deviation in the parity ledger;
- native editability for PowerPoint content, except source images and explicitly documented equation fallbacks.

Require pixel-level agreement in geometry, color, hierarchy, wording, and asset treatment. Compare fresh source and imported-PPTX renders on their original equal-size canvases with a raw RGBA diff and overlay; do not crop, align, or mask either image before comparison. The only acceptable renderer differences are unavoidable glyph antialiasing, font-hinting, or documented local display-equation rasterization; document them explicitly and never use them to justify a substitute style.

Open the final or preview deck after validation. Report the output mode, frame count, theme, equation support, and any intentionally preserved source constraints.
