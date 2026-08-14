# DeepSeek-R1 canonical profile comparison

This non-destructive v2 example preserves the existing approved DeepSeek HTML
visuals while moving page selection into the canonical model.

## Outputs

- `slide-model.canonical.json`: 81 stable source frames with `presentation` and
  optional `full` profiles.
- `frame-workspace/`: one independently editable JSON file per source frame.
- `presentation/deck.html`: a physically generated 74-frame talk deck. It does
  not contain the reference appendix or runtime frame-removal JavaScript.
- The delivered output is the 74-frame `presentation/deck.html`. Generate an
  81-frame `full` deck only when it is explicitly requested.

Both delivered HTML files are lightweight: images are local external assets and
the HTML contains no Base64 data URI.

## Profile mapping

| Stable source frames | presentation | full |
|---|---:|---:|
| `source-001`–`source-073` | included | included |
| `source-074` appendix divider | excluded | included |
| `source-075`–`source-080` references | excluded | included |
| `source-081` closing | included as visible page 74 | included as page 81 |

The stable `source-*` id lives in the canonical model and is emitted as
`data-source-frame`. Visible HTML ids and counters are profile-local.

## Validation result for the delivered presentation profile

- The presentation build has 74 physical frames, 74 rail dots, no appendix
  entry, no reference frames, and counters `1 / 74` through `74 / 74`.
- The delivered build contains neither `prepareHtmlDeck` nor Base64 images.
- The delivered build reports zero broken frame images and zero failed browser requests.
- Against a fresh render of the approved current 74-frame HTML, all 74 content
  regions are pixel-identical. The fixed right rail can differ by a few pixels
  because its active dot is updated asynchronously by the intersection observer;
  this is interactive state, not page-content or layout drift.
- See `validation-summary.json` for machine-readable evidence.

## Rebuild without overwriting

Choose new output paths each time:

```bash
node ../../scripts/migrate_deepseek_legacy_to_canonical.mjs \
  ../deepseek-r1/slide-model.json next-model.canonical.json

node ../../scripts/build_html_profile_from_approved_html.mjs \
  slide-model.canonical.json \
  ../deepseek-r1/deepseek-r1-ccnu-academic-slides.html \
  next-presentation.embedded.html \
  --profile presentation

node ../../scripts/extract_html_assets.mjs \
  next-presentation.embedded.html \
  next-presentation.html \
  next-presentation.assets
```

The approved-HTML compiler is intentionally separate from the generic component
renderer. The legacy model does not encode the existing deck's cards, columns,
equations, code blocks, and exact geometry, so using it with the generic renderer
would not preserve the approved visual result.
