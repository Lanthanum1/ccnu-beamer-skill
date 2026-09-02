# Incremental HTML workflow

Use this workflow for iterative HTML deck edits. It reduces model context and
browser QA work without replacing the canonical model, the lightweight HTML
builder, or the final full-deck visual gate.

## 1. Split the model into a frame workspace

```bash
node scripts/split_slide_model.mjs slide-model.json deck-workspace
```

The output directory must not exist. `frame-index.json` now carries a compact
`summary` per frame (`kind`, `title`, `section`, `includeIn`, component types,
and image/table/equation/reference counts) so the index can be the default skim.
For an ordinary single-frame edit, give the model only `frame-index.json`, the
target frame, its immediate neighbors, and the small metadata/section context
needed for the request. Do not load the complete HTML or every frame by default.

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
cache misses. It also always runs the machine overflow gate at the five required
viewports; screenshot cache hits do not skip overflow. Failures are listed in
`report.json` under `overflow.failures` and make the process exit 1. Pass
`--changed-frames id-a,id-b` to force selected frames, or `--full` for the
complete regression gate.

After QA, build a numbered contact sheet from the cached screenshots:

```bash
node scripts/build_html_contact_sheet.mjs deck.incremental-qa --only-miss
```

Stdout lists only miss / overflow-failed frame ids. Omit `--only-miss` for the
full delivery sheet.

For profile-aware models, give every long-lived source frame a stable id and
record membership with `includeIn`. When a `presentation` profile exists, make
it the default output and build `full` only on explicit request. Build each profile into a separate output
and QA cache. A profile build must physically omit unselected frames; runtime
JavaScript removal, CSS hiding, and commented-out frame markup are not valid
substitutes because they destabilize page counts, ids, and cache dependencies.

Shared shell, style, script, rail structure, profile membership/selection,
frame-count, or renderer changes
must invalidate the complete deck. A content or local-image change should
invalidate only the frames that depend on it.

## 5. Keep terminal output compact

The validator prints only counts, changed frame ids when the list is short, overflow
failure counts, and the report paths. Detailed per-frame results belong in
`report.json`; do not paste a successful all-page report into model context.
Inspect detailed entries only for failed, overflowing, or intentionally changed frames.

## 6. Use the resource reverse index

`asset-index.json` maps each image to its SHA-256 when local, dimensions, and all
referencing frame ids. Use it to identify the affected frames instead of
searching or re-reading the complete HTML.

## Full-regression triggers

Always use `--full` and the normal full-deck visual review before delivery, and
after changes to shared CSS, fonts, scripts, chrome, navigation structure,
renderer behavior, profile/`includeIn` membership, frame order, or global
metadata. Rebuild every affected profile into its own output and verify its
canonical selected frame IDs against the physical `.frame` IDs/order/count,
rail entries, counters, and any PDF/PPTX page count. Confirm excluded frames
are absent from DOM, navigation, and runtime filtering/removal hooks. Incremental QA accelerates
safe iteration; it does not weaken the delivery gate.

## HTML-to-PPTX fast iteration

Approved HTML parity may use caches only as a proof-preserving optimization.
The final release remains a full export, re-import, structural validation, and
uncropped raw-canvas visual comparison.

1. A remote dependency is an invalid cache input, even if it was successfully
   fetched during a previous run. Materialize the full CSS/script/font closure
   into a new local candidate first; do not alter the approved source:

   ```bash
   node scripts/materialize_deck_local_deps.mjs \
     approved/deck.html local-candidate
   ```

   The materializer must recursively localize CSS `@import`/`url()` resources,
   retain a source URL + byte-hash + integrity/provenance manifest, and reject
   output-directory overwrite. It must remove web-only CORS/SRI attributes when
   they would make `file:` resources fail, while retaining the source integrity
   verification result in the manifest. Verify the local candidate has zero
   missing local resources and zero browser request failures.

   Before promotion, render both source and candidate at the same viewport/DPR
   and compare every frame with raw RGBA metrics, no crop/alignment/mask. Run a
   second independent source render as a noise control. A candidate is eligible
   only when its differences are no greater than that repeat-render baseline
   and share the same documented dynamic region; visual/content/font/formula/
   image/chrome differences are blockers. Keep the full release diff/overlay
   evidence in a fresh directory.
2. Use `extract_html_pptx_layout_incremental.mjs` with a dedicated cache and a
   new output/artefact directory. It reuses only verbatim frame records whose
   frame DOM, shared DOM, order/profile, local resources, browser, viewport,
   and extractor fingerprint remain proven equal. An uncertain remote resource,
   shared CSS/script/font/chrome change, or `--full` forces complete extraction.
3. Read the emitted `index.json` and `triage.json` first. Load only the named
   frame slices plus neighbouring/shared-context slices needed to diagnose an
   issue; do not put a complete full-frame IR into model context.
4. Optional `--imported-layout-cache` may reuse previously exported imported-layout JSON when the IR frame hash and renderer hash still match. It never skips `exportPptx` / `importPptx`, structural validation, or release RGBA comparison.
4. During a frame-local PPTX iteration, use the builder's `--qa-tier iteration`
   together with verified `--changed-frames`. It still exports/imports and
   validates every slide, but retains large page images/layouts only for changed,
   failed, and sentinel pages. With no trusted changed-frame set, it must retain
   release-grade evidence.
5. For raw visual comparison, use `--evidence failures` or `--evidence worst:N`
   only for intermediate diagnosis. Metrics are always calculated for every
   equal-size PNG pair; release or shared-renderer changes use `--evidence all`.
6. Cache display-equation PNGs only through the equation asset pass's explicit
   cache option. Its key must include identity, TeX, geometry, browser/KaTeX,
   and font/rendering fingerprints; a hit still publishes a new output asset
   directory and IR.

Never use a cache hit to skip export/re-import, text/run/font/note validation,
or final raw RGBA comparison. A cache is invalid when its dependency proof is
incomplete, not merely when a file timestamp changes.
