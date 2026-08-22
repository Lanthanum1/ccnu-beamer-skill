# CCNU-Beamer theme specification

## Canonical source

This specification is derived from the bundled snapshot of:

- `CCNU.sty`
- `slide.tex`
- the rendered 16:9 `slide.pdf`
- `pic/logo/CCNU.jpg`

The original template uses Beamer `smoothbars`, the `circles` inner theme, a CCNU-blue structure color, a title-band frame title, and a two-level footer.

## Color system

| Token | Value | Use |
|---|---:|---|
| CCNU primary | `#398297` / RGB 57,130,151 | title band, block title, bullets |
| CCNU medium | `#398297` | upper footer row |
| CCNU dark | `#1D414B` | smoothbars header, lower footer row |
| CCNU active | `#2E6879` | active smoothbars section |
| CCNU pale | `#EAF3F5` | definition/theorem body |
| Ink | `#15262B` | primary body text |
| Muted | `#52676E` | dates and secondary labels |
| Paper | `#FFFFFF` | frame background |

Do not shift the primary hue without explicit user approval.

## Typography

- Prefer local `Latin Modern Roman` and `STKaiti` in HTML to match XeLaTeX; fall back to `Source Serif 4` and `Noto Serif SC`.
- Use Latin Modern plus `xeCJK` and `STKaiti` for the bundled XeLaTeX starter.
- Use bold sparingly: frame titles, author, environment labels, and key claims.
- Large-screen HTML targets:
  - deck title: up to `3.25rem`;
  - frame title: up to `2rem`;
  - body: up to `1.5rem`;
  - title metadata: up to `1.7rem`;
  - author: up to `2rem`;
  - display equations: up to `1.85rem`.
- Reduce typography only at short-height breakpoints. Never solve dense content by making desktop body text tiny.

## Header: smoothbars

- Divide the full width into equal top-level section regions.
- Use the dark CCNU tone as the base.
- Highlight the active section with a restrained translucent light overlay.
- Show small outlined circles for frame/subsection position and fill completed/current markers.
- Keep labels short. Prefer three to five top-level sections.
- On very short landscape screens, compact the header and place labels and markers on one line.

## Title frame

1. Keep the smoothbars header.
2. Place the presentation title inside an inset CCNU-blue band spanning 87.5% of the 16:9 canvas, below the white separation area.
3. Center author, institution, context/date, and the official seal in the remaining white area.
4. Make author and institution clearly readable at projection distance.
5. Keep the two-level footer.

Do not hard-code a repository-wide calendar date. Use a user-supplied date when present; otherwise resolve the current execution date. The reusable HTML starter may render the viewer's local date dynamically.

Do not place metadata in a tiny isolated card. Use whitespace and typographic scale for hierarchy.

## Content frame

1. Keep the smoothbars header.
2. Use a full-width CCNU-blue frame-title bar with white text.
3. Center the content vertically when density permits.
4. Use circular CCNU-blue bullets.
5. Use white space generously; split dense frames.
6. Keep the two-level footer on every normal frame.

## Contents and section overview

- Include a contents frame after the title frame when the deck has multiple sections.
- Render section numbers as filled CCNU circles and section names in primary blue.
- At each section and subsection boundary, include an overview frame that shows the active item and shades the remaining items.
- Keep the smoothbars header and two-level footer on these frames.

## Blocks and academic content

- Definition/theorem title: primary CCNU background with white bold text.
- Block body: pale CCNU background, thin muted border, dark ink text.
- Equations: centered and colored with the dark CCNU tone when emphasis is useful.
- Tables: restrained rules, no spreadsheet grid; emphasize headers with CCNU blue.
- Code: light neutral background, readable monospace, limited lines.
- Citations: place a small but readable, visually subordinate **gray (`#6B7280`)** citation strip immediately above the two-level footer. Use IEEE short form—`[n] 作者/机构, “标题,” 载体或来源, 年份。`—with web URLs retained as hyperlinks rather than visible text; do not append bibliography pages unless the user explicitly asks.
- Example blocks: white or near-white body with a CCNU title treatment, matching Beamer `exampleblock`.
- Proof blocks: restrained left rule, italic proof label, and a QED square when appropriate.
- Captions: numbered and centered beneath the figure or table.
- Code/listings: light neutral background, left line numbers where useful, and syntax colors limited to blue, gray, green, and purple.
- Algorithms: compact pseudocode with editable line labels and no screenshot rasterization in PPTX.

## Footer

The original `authorinstitutetitle` structure has two rows:

1. primary CCNU: author on the left, institute on the right;
2. dark CCNU: short title on the left, current/total frame count on the right.

Keep both rows visually thin but legible. Do not overlay keyboard hints on the page number.

## Navigation symbols

The source Beamer template leaves the bottom-right navigation symbols enabled. HTML should provide a small keyboard-accessible control cluster above the footer. PPTX should reproduce the visual cluster with native shapes when parity with the XeLaTeX reference is required; it need not implement slideshow hyperlinks unless requested.

## Right-side overview rail

Responsive HTML should also include a Frontend Slides-inspired vertical overview rail:

- generate one dot from each canonical frame rather than maintaining a manual list;
- use neutral gray for ordinary frames, muted CCNU blue-gray for section frames, and orange-red for the current frame;
- allow click-to-jump and expose page number plus frame title through accessible labels and hover text;
- synchronize the active dot after keyboard navigation, scrolling, touch movement, or direct jumps;
- scale dot size and spacing with viewport height so long decks remain fully visible.

## Logo

Use `assets/logo/CCNU.jpg`. Preserve its aspect ratio and render it as a contained circular seal. Do not recolor, crop, distort, or redraw it. Copy it into the output assets so the deck remains portable.

## Motion

Use motion only for navigation or progressive disclosure. Avoid decorative animation. Honor `prefers-reduced-motion`.
