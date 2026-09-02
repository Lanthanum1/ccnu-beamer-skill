# Frame-scoped HTML-to-PPTX triage

This CLI is the required reader for HTML→PPTX IR. Do not `cat` layout.json /
paint-ir.json in agent context.

After `extract_html_pptx_layout_incremental.mjs` creates a new artifacts
directory, inspect it without loading the complete layout IR:

```bash
node scripts/inspect_html_pptx_frame_workspace.mjs layout.json.artifacts
node scripts/inspect_html_pptx_frame_workspace.mjs layout.json.artifacts \
  --frame frame-12 --neighbors 1 --parity parity/triage.json --json
```

The first command is bounded to focused frames (changed/recommended frames, or
the first six when neither is present). The second reads only the named slice,
plus compact neighbour metadata. It is read-only and rejects slice paths that
escape the artifacts directory. Use the `changedFrameIds` / recommended ids
from the first command when selecting a frame; do not load the full layout JSON
for routine parity diagnosis.
