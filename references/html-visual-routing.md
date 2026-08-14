# HTML visual routing

Use this guide when planning visuals for a requested HTML deck. The goal is not
to maximize the number of generated images. The goal is to choose the smallest,
most accurate visual form that makes a frame's claim easier to understand.

## Decide whether to draw

For each content frame, record the claim, source evidence, proposed visual, and
why the visual is better than prose or a table. Prefer, in order:

1. an existing source figure that already carries the evidence;
2. a native CCNU HTML component for simple cards, tables, equations, and short
   processes;
3. a purpose-built chart, diagram, or illustration selected from the routing
   table below;
4. concise prose when drawing would add no explanatory value.

Do not invent data, relationships, labels, citations, or visual evidence. Do not
redraw an adequate source figure merely for stylistic variety. Split a dense
visual into overview and detail frames instead of shrinking it until its labels
are unreadable.

## Choose the drawing skill by visual grammar

| Need | Preferred skill | Use it for | Do not use it for |
|---|---|---|---|
| Quantitative or statistical evidence | `academic-figures` | Bar/line/scatter plots, heatmaps, distributions, forest plots, ROC/KM curves, multi-panel scientific figures, and other data-backed charts | Invented values or conceptual relationships without data |
| Academic mechanism or research framework | `diagram-drawing` | Causal mechanisms, conceptual frameworks, research designs, feedback loops, hierarchical frameworks, and Chinese-labelled scholarly SVG figures | Ordinary statistical charts |
| Technical or product schematic | `diagram-design` | Architecture, flowchart, sequence, state, ER/data model, timeline, swimlane, layer stack, system/data-flow, and other structured technical diagrams | Decorative illustrations or a list that is clearer as a table |
| Mathematical or formal scientific figure | `opentikz:using-opentikz` | Geometry, graphs, commutative diagrams, formal constructions, precise scientific schematics, or a figure that should remain native to a LaTeX/TikZ workflow | Photorealistic or painterly imagery |
| Conceptual illustration | `imagegen` | Metaphorical hero visuals, explanatory scenes, objects, environments, and other imagery where spatial precision and exact text labels are not the main requirement | Data charts, exact topology, equations, or label-heavy diagrams |
| Editable whiteboard or sketch | `tldraw-offline` | Hand-drawn explanations, workshop maps, exploratory canvases, and visuals whose tldraw editability or durable canvas behavior is useful | A flattened asset when no whiteboard/editable-canvas value is needed |
| Editable design artifact | `figma:figma-use` plus the relevant Figma creation skill | Design-system-aware diagrams, interface/system visuals, or collaborative assets that the user needs to continue editing in Figma | A routine HTML-only figure when Figma source/editability was not requested and adds no value |

`diagram` in a user request may refer generically to a diagram; resolve the
visual grammar before choosing between `diagram-drawing`, `diagram-design`,
OpenTikZ, tldraw, or Figma. Use one primary skill per figure. Combine skills only
when their outputs have distinct roles, such as an `academic-figures` chart with
a separately authored `diagram-drawing` mechanism overview.

## Integrate the result into CCNU HTML

- Plan the figure's final slide region and aspect ratio before drawing. For a
  16:9 presentation, request slide-sized or wide output rather than placing a
  portrait document figure into a narrow card.
- Prefer SVG for charts and structured diagrams when the producing skill
  supports it; use PNG for raster illustration. Browser HTML cannot execute
  TikZ directly, so compile/export OpenTikZ output to SVG or a high-resolution
  raster asset before embedding it.
- Adapt colors, typography, and line weight to the CCNU theme without changing
  the figure's meaning or violating the producing skill's accessibility rules.
- Give the visual the largest useful region first, then fit only necessary
  explanatory copy around it. If labels are not readable at the target viewport,
  crop, redraw, simplify, or split the frame.
- Add a meaningful `alt` description that states the takeaway and important
  relationships or trends. Keep a visible source/citation when the visual is
  derived from external evidence.
- Store local assets beside the deck, use stable relative paths during authoring,
  and run `scripts/embed_html_assets.mjs` after every figure is final when a
  single self-contained HTML deliverable is required.
- If the approved HTML will drive editable PPTX reconstruction, preserve each
  figure's semantic role, bounds, caption, and source in the canonical frame
  model/component ledger. Do not claim that a raster illustration becomes
  editable merely because it is embedded in PowerPoint.

## Visual acceptance gate

Render every figure-bearing frame at the required desktop and mobile viewports.
Check the actual pixels, not only file existence or DOM bounds. Require:

- no clipped labels, legends, arrows, equations, captions, or source lines;
- legible text and evidence at normal presentation zoom;
- no stretched raster images or distorted SVG aspect ratios;
- sufficient contrast and color-independent encoding where applicable;
- no unintended mismatch between the figure palette and CCNU chrome;
- accurate alt text, caption, and source attribution;
- a clear reason for every generated visual in the frame-level visual plan.

When the selected drawing skill has its own rendering or visual-review loop,
complete that loop before embedding the asset, then repeat the deck-level HTML
checks after integration.
