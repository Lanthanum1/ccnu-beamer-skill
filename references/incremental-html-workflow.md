# Incremental HTML workflow

Use this workflow for iterative HTML deck edits. It reduces model context and
browser QA work without replacing the canonical model, the lightweight HTML
builder, or the final full-deck visual gate.

## 1. Split the model into a frame workspace

```bash
node scripts/split_slide_model.mjs slide-model.json deck-workspace
```

The output directory must not exist. For an ordinary single-frame edit, give the
model only `frame-index.json`, the target frame, its immediate neighbors, and the
small metadata/section context needed for the request. Do not load the complete
HTML or every frame by default.

## 2. Reassemble deterministically

```bash
node scripts/assemble_slide_model.mjs deck-workspace slide-model.reassembled.json
```

The output file must not exist. Validate the reassembled canonical model before
building HTML. A split followed by an unchanged reassembly must preserve JSON
semantics exactly.

## 3. Apply a frame-scoped JSON Patch

```bash
node scripts/apply_frame_patch.mjs \
  deck-workspace frame-id change.patch.json deck-workspace-patched
```

The patch tool supports the `add`, `replace`, and `remove` RFC 6902 operations,
rejects frame-id edits, and writes a new workspace. Never patch the source
workspace in place.

## 4. Run incremental HTML QA

```bash
node scripts/validate_html_incremental.mjs deck.html \
  --cache-dir deck.incremental-qa
```

One Chromium session checks the live frames and resources, computes shared and
per-frame dependency hashes, reuses unchanged screenshots, and captures only
cache misses. Pass `--changed-frames id-a,id-b` to force selected frames, or
`--full` for the complete regression gate.

For profile-aware models, give every long-lived source frame a stable id and
record membership with `includeIn`. When a `presentation` profile exists, make
it the default output and build `full` only on explicit request. Build each profile into a separate output
and QA cache. A profile build must physically omit unselected frames; runtime
JavaScript removal, CSS hiding, and commented-out frame markup are not valid
substitutes because they destabilize page counts, ids, and cache dependencies.

Shared shell, style, script, rail structure, frame-count, or renderer changes
must invalidate the complete deck. A content or local-image change should
invalidate only the frames that depend on it.

## 5. Keep terminal output compact

The validator prints only counts, changed frame ids when the list is short, and
the report paths. Detailed per-frame results belong in `report.json`; do not
paste a successful all-page report into model context. Inspect detailed entries
only for failed or intentionally changed frames.

## 6. Use the resource reverse index

`asset-index.json` maps each image to its SHA-256 when local, dimensions, and all
referencing frame ids. Use it to identify the affected frames instead of
searching or re-reading the complete HTML.

## Full-regression triggers

Always use `--full` and the normal full-deck visual review before delivery, and
after changes to shared CSS, fonts, scripts, chrome, navigation structure,
renderer behavior, frame order, or global metadata. Incremental QA accelerates
safe iteration; it does not weaken the delivery gate.
