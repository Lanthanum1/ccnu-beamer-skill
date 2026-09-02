#!/usr/bin/env node
/**
 * Build the approved 74-frame DeepSeek-R1 HTML deck as native editable PPTX.
 * The full-frame IR is authoritative: no legacy inputs, hand-authored chrome,
 * slide screenshots, or alternate title/section/closing implementation paths.
 */
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FileBlob, Presentation, PresentationFile } from "@oai/artifact-tool";
import { renderMeasuredHtmlFrame } from "../../../assets/pptx/ccnu-components.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const EXAMPLE_ROOT = path.resolve(HERE, "..");
const FULL_LAYOUT_SCHEMA = "ccnu-html-pptx-full-frame-layout/v1";
const DEFAULT_OUTPUT = path.join(HERE, "deepseek-r1-html-parity-74.pptx");
// This is the promoted, current full-frame paint IR for the approved
// presentation HTML. Historical extraction attempts deliberately use versioned
// names and are removed during candidate cleanup; never silently fall back to
// the old boxes/texts-only manifest.
const DEFAULT_LAYOUT = path.join(HERE, "full-layout-v27-script-runs-trimmed-equations.json");
const DEFAULT_MODEL = path.join(EXAMPLE_ROOT, "slide-model.canonical.json");

function usage(exitCode = 0) {
  const message = `Usage: node build-pptx.mjs [options]\n\n`
    + `Build the current 74-slide presentation profile from the promoted full-frame paint IR.\n\n`
    + `Options:\n`
    + `  -o, --output <file>       Fresh PPTX path (default: ./deepseek-r1-html-parity-74.pptx)\n`
    + `      --qa-dir <directory>  Fresh QA directory (default: sibling <output>.qa)\n`
    + `      --profile <name>      Canonical profile (default: presentation)\n`
    + `      --full-layout <file>  Full-frame layout IR (default: ./full-layout-v27-script-runs-trimmed-equations.json)\n`
    + `      --model <file>        Canonical model (default: ../slide-model.canonical.json)\n`
    + `      --qa-tier <tier>      Evidence persistence: release (default), forensic, or iteration\n`
    + `      --changed-frames <ids> Comma-separated visible slide numbers or frame ids for iteration evidence\n      --imported-layout-cache <dir> Optional cache of imported layout JSON keyed by IR frame + renderer hash\n`
    + `  -h, --help                Show this help\n\n`
    + `release and forensic retain complete QA evidence. iteration still exports, imports, and validates every slide,\n`
    + `but persists full evidence only for changed, failing, and complexity-sentinel slides. Without --changed-frames,\n`
    + `iteration conservatively retains complete evidence. Existing output files and QA directories are never overwritten.`;
  console[exitCode ? "error" : "log"](message);
  process.exitCode = exitCode;
}

function parseArgs(argv) {
  const options = { output: DEFAULT_OUTPUT, qaDir: null, profile: "presentation", fullLayout: DEFAULT_LAYOUT, model: DEFAULT_MODEL, qaTier: "release", changedFrames: null, importedLayoutCache: null };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "-h" || arg === "--help") return { help: true };
    if (arg === "--force") throw new Error("--force is intentionally unsupported: this builder never overwrites output or QA evidence.");
    const field = arg === "-o" || arg === "--output" ? "output"
      : arg === "--qa-dir" ? "qaDir"
        : arg === "--profile" ? "profile"
          : arg === "--full-layout" ? "fullLayout"
            : arg === "--model" ? "model"
              : arg === "--qa-tier" ? "qaTier"
                : arg === "--changed-frames" ? "changedFrames"
                  : arg === "--imported-layout-cache" ? "importedLayoutCache" : null;
    if (!field) throw new Error(`Unknown option: ${arg}`);
    const value = argv[++index];
    if (!value || value.startsWith("-")) throw new Error(`Missing value for ${arg}`);
    options[field] = field === "profile" || field === "qaTier" || field === "changedFrames" ? value : path.resolve(process.cwd(), value);
  }
  if (!options.qaDir) options.qaDir = `${options.output}.qa`;
  if (!["iteration", "release", "forensic"].includes(options.qaTier)) throw new Error(`Unsupported --qa-tier: ${options.qaTier}. Use iteration, release, or forensic.`);
  return options;
}

async function assertMissing(target, kind) {
  try { await fs.lstat(target); } catch (error) { if (error.code === "ENOENT") return; throw error; }
  throw new Error(`Refusing to overwrite existing ${kind}: ${target}`);
}

async function readBlob(file) {
  const bytes = await fs.readFile(file);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

async function writeBlob(file, blob) {
  await fs.writeFile(file, new Uint8Array(await blob.arrayBuffer()));
}

function contentTypeFor(file) {
  return /\.jpe?g$/i.test(file) ? "image/jpeg" : /\.webp$/i.test(file) ? "image/webp" : "image/png";
}

function imageSourcesFromHtml(html) {
  const sources = new Map();
  for (const match of html.matchAll(/<img\b([^>]*)>/g)) {
    const attrs = match[1];
    const src = attrs.match(/\bsrc=["']([^"']+)["']/i)?.[1];
    const alt = attrs.match(/\balt=["']([^"']*)["']/i)?.[1] || "";
    if (src && alt) sources.set(alt, src);
  }
  return sources;
}

async function createImageResolver(deckHtml, assetDir, equationAssets = null) {
  const [html, manifestText] = await Promise.all([fs.readFile(deckHtml, "utf8"), fs.readFile(path.join(assetDir, "asset-manifest.json"), "utf8")]);
  const sourceByAlt = imageSourcesFromHtml(html);
  const allowed = new Set(JSON.parse(manifestText).assets.map(asset => asset.file));
  return async (image) => {
    if (image.generatedEquation) {
      if (!equationAssets || !/^[A-Za-z0-9._-]+\.png$/i.test(String(image.localSrc || ""))) {
        throw new Error(`Generated equation image is not declared safely: ${image.name}.`);
      }
      const file = path.join(equationAssets, image.localSrc);
      const realRoot = await fs.realpath(equationAssets);
      const realFile = await fs.realpath(file);
      if (!realFile.startsWith(`${realRoot}${path.sep}`)) throw new Error(`Generated equation escapes its asset directory: ${image.name}.`);
      return { blob: await readBlob(realFile), contentType: "image/png", alt: image.alt || "公式", fit: "contain" };
    }
    // Prefer the extractor's document-relative field. It remains valid if the
    // checkout moves, unlike its diagnostic absolute file:// source field.
    const src = image.localSrc || image.source || image.src || sourceByAlt.get(image.alt);
    const filename = src ? path.basename(String(src)) : "";
    if (!filename || !allowed.has(filename)) throw new Error(`Full-frame IR image cannot be resolved from deck.assets: ${image.name} (${image.alt || "no alt"}).`);
    const file = path.join(assetDir, filename);
    return { blob: await readBlob(file), contentType: contentTypeFor(file), alt: image.alt || "演示配图", fit: image.fit === "cover" ? "cover" : "contain" };
  };
}

function speakerNotesFor(frame, layoutFrame) {
  const equations = layoutFrame.equations || [];
  if (!equations.length) return frame.notes || "";
  const appendix = equations.map((equation, index) => `[Equation ${index + 1} TeX]\n${equation.tex}`).join("\n\n");
  return [frame.notes || "", appendix].filter(Boolean).join("\n\n");
}

function componentLedger(frame, counts) {
  const htmlPaint = { shape: 0, text: 0, image: 0, table: 0 };
  for (const item of frame.paint || []) if (Object.hasOwn(htmlPaint, item.kind)) htmlPaint[item.kind] += 1;
  const expectedNative = {
    namedShapes: (frame.paint || []).filter(item => item.kind === "shape").map(item => item.name),
    images: htmlPaint.image,
    // A measured visual line is one native editable textbox.  Mixed-script
    // lines use rich text runs inside that textbox, rather than a collection
    // of adjacent boxes: this preserves the source line geometry and lets a
    // user edit the sentence as one object.
    textboxes: expectedTextBoxes(frame).length,
  };
  return {
    frameId: frame.id, sourceFrame: frame.sourceFrame, index: frame.index, kind: frame.kind,
    htmlPaint, expectedNative, pptxObjects: counts,
    tables: (frame.paint || []).filter(item => item.kind === "table").length,
    status: htmlPaint.shape === counts.shapes && htmlPaint.text === counts.texts && htmlPaint.image === counts.images && ((frame.paint || []).filter(item => item.kind === "table").length === (counts.tables || 0)) ? "matched" : "mismatch",
  };
}

function expectedTypeface(item, line) {
  // The full-frame extractor records Chromium's resolved platform face through
  // CDP. It is more precise than the CSS fallback chain, including pure
  // numerals such as the section marker "01" (STKaiti in this deck).
  if (item.style?.fontFamilyActual) return item.style.fontFamilyActual;
  if (/[\u3400-\u9fff]/.test(line.text)) return "STKaiti";
  const family = String(item.style?.fontFamily || "Latin Modern Roman");
  // Keep this fallback branch equivalent to htmlTypeface() in the shared
  // renderer. It validates what was actually authored, not an unavailable CSS
  // fallback face such as Times New Roman inside KaTeX's font stack.
  if (/mono|Typewriter|Consolas|Menlo/i.test(family)) return "Menlo";
  if (/Latin Modern|CMU Serif|Source Serif|Noto Serif|Georgia/i.test(family)) return "Latin Modern Roman";
  if (/STKaiti|KaiTi/i.test(family)) return "STKaiti";
  return "Latin Modern Roman";
}

function typefaceForScript(script) {
  if (script === "cjk") return "STKaiti";
  if (script === "latin") return "Times New Roman";
  return null;
}

function expectedTextRuns(item, line) {
  const scriptRuns = Array.isArray(line.scriptRuns) ? line.scriptRuns : [];
  const usableRuns = scriptRuns.filter(run => typeof run?.text === "string" && run.text.length > 0);
  // scriptRuns comes from the browser's character-level geometry measurement.
  // It is authoritative for script-level fonts, including a mixed Chinese /
  // English line.  Do not fall back to an element-level resolved face here:
  // Chromium can report Times New Roman for a mixed element even where the
  // Chinese glyphs were rendered by STKaiti.
  if (usableRuns.length && usableRuns.map(run => run.text).join("") === line.text) {
    return usableRuns.map(run => ({ text: run.text, typeface: typefaceForScript(run.script) || expectedTypeface(item, line) }));
  }
  return [{ text: line.text, typeface: expectedTypeface(item, line) }];
}

function expectedTextBoxes(frame) {
  return (frame.paint || []).flatMap(item => {
    if (item.kind !== "text") return [];
    const lines = item.lines?.length ? item.lines : [{ text: item.text || "" }];
    return lines.map((line, index) => ({
      name: `${item.name}-line-${index + 1}`,
      text: line.text,
      runs: expectedTextRuns(item, line),
    }));
  });
}

function importedTypeface(element) {
  // The imported-layout facade exposes a default Calibri style at the shape
  // level even when the actual editable paragraph/run retained its assigned
  // font. Prefer the concrete run, then paragraph, before falling back to the
  // shape-level default.
  for (const paragraph of element.paragraphs || []) {
    for (const run of paragraph.runs || []) if (run.typeface) return run.typeface;
    if (paragraph.resolvedTextStyle?.typeface) return paragraph.resolvedTextStyle.typeface;
  }
  return element.resolvedTextStyle?.typeface || "";
}

function importedTextRuns(element) {
  const runs = [];
  for (const paragraph of element.paragraphs || []) {
    const paragraphTypeface = paragraph.resolvedTextStyle?.typeface || element.resolvedTextStyle?.typeface || "";
    for (const run of paragraph.runs || []) {
      if (typeof run.text !== "string" || !run.text.length) continue;
      runs.push({ text: run.text, typeface: run.typeface || paragraphTypeface });
    }
  }
  // Older artifact-tool imports occasionally omit `paragraphs.runs` while
  // retaining the shape-level text style.  Preserve the old validation path
  // for those files, without weakening rich-run checks when runs are exposed.
  if (!runs.length && typeof element.text === "string") return [{ text: element.text, typeface: importedTypeface(element) }];
  return runs;
}

function coalesceTextRuns(runs) {
  return runs.reduce((merged, run) => {
    const last = merged.at(-1);
    if (last && last.typeface === run.typeface) last.text += run.text;
    else merged.push({ ...run });
    return merged;
  }, []);
}

function textRunMismatches(expected, element) {
  const actual = coalesceTextRuns(importedTextRuns(element));
  const expectedRuns = coalesceTextRuns(expected.runs);
  const expectedText = expectedRuns.map(run => run.text).join("");
  const actualText = actual.map(run => run.text).join("");
  if (actualText !== expectedText) return [{ reason: "text", expected: expectedText, actual: actualText || null }];
  const mismatch = [];
  let expectedOffset = 0;
  let actualIndex = 0;
  let actualOffset = 0;
  // Compare typeface at each expected script-run boundary.  The importer may
  // split a run into several pieces, so compare characters rather than the
  // raw run arrays.
  for (const expectedRun of expectedRuns) {
    let remaining = expectedRun.text.length;
    while (remaining > 0 && actualIndex < actual.length) {
      const actualRun = actual[actualIndex];
      const available = actualRun.text.length - actualOffset;
      const length = Math.min(remaining, available);
      if (actualRun.typeface !== expectedRun.typeface) {
        mismatch.push({
          range: [expectedOffset, expectedOffset + length],
          expected: expectedRun.typeface,
          actual: actualRun.typeface || null,
        });
      }
      expectedOffset += length;
      remaining -= length;
      actualOffset += length;
      if (actualOffset === actualRun.text.length) {
        actualIndex += 1;
        actualOffset = 0;
      }
    }
  }
  return mismatch;
}

function expectedRunLedger(expectedTextboxes) {
  return expectedTextboxes.map(expected => {
    let offset = 0;
    return {
      name: expected.name,
      runs: expected.runs.map(run => {
        const entry = { text: run.text, range: [offset, offset + run.text.length], typeface: run.typeface };
        offset += run.text.length;
        return entry;
      }),
    };
  });
}

function notesFromInspect(ndjson, slideCount) {
  const notes = Array(slideCount).fill(null);
  for (const line of String(ndjson || "").split("\n")) {
    if (!line.trim()) continue;
    try {
      const record = JSON.parse(line);
      if (record.kind === "notes" && Number.isInteger(record.slide) && record.slide >= 1 && record.slide <= slideCount) {
        notes[record.slide - 1] = record.text ?? "";
      }
    } catch {
      // Inspect output is a diagnostic stream; malformed/unrelated records do
      // not change the explicit missing-note result for their slide.
    }
  }
  return notes;
}

function validateImportedLayouts(layouts, ledger, layoutFrames, modelFrames, importedNotes) {
  for (const [index, entry] of ledger.entries()) {
    const layout = layouts[index];
    const elements = layout.elements || [];
    const names = new Set(elements.map(element => element.name).filter(Boolean));
    const textboxes = elements.filter(element => typeof element.text === "string");
    const images = elements.filter(element => element.kind === "image");
    const expectedTextboxes = expectedTextBoxes(layoutFrames[index]);
    const elementsByName = new Map(elements.filter(element => element.name).map(element => [element.name, element]));
    const missingShapes = entry.expectedNative.namedShapes.filter(name => !names.has(name));
    const missingTextboxes = expectedTextboxes.filter(expected => !names.has(expected.name)).map(expected => expected.name);
    const fontMismatches = expectedTextboxes.flatMap(expected => {
      const element = elementsByName.get(expected.name);
      if (!element) return [];
      return textRunMismatches(expected, element).map(mismatch => ({ name: expected.name, ...mismatch }));
    });
    const notes = importedNotes[index] ?? null;
    entry.importedQa = {
      textboxes: textboxes.length, images: images.length, notesMatch: notes === speakerNotesFor(modelFrames[index], layoutFrames[index]),
      missingNamedShapes: missingShapes, missingTextboxes,
      expectedTextRuns: expectedRunLedger(expectedTextboxes),
      fontMismatches,
      status: textboxes.length === entry.expectedNative.textboxes && images.length === entry.expectedNative.images && notes === speakerNotesFor(modelFrames[index], layoutFrames[index]) && missingShapes.length === 0 && missingTextboxes.length === 0 && fontMismatches.length === 0 ? "matched" : "mismatch",
    };
  }
  return ledger.every(entry => entry.importedQa.status === "matched");
}

function resolveChangedFrameIndexes(changedFrames, layoutFrames) {
  if (changedFrames == null) return null;
  const tokens = changedFrames.split(",").map(value => value.trim()).filter(Boolean);
  if (!tokens.length) throw new Error("--changed-frames must contain at least one visible slide number or frame id.");
  const indexes = new Set();
  for (const token of tokens) {
    const number = Number(token);
    if (Number.isInteger(number) && String(number) === token && number >= 1 && number <= layoutFrames.length) {
      indexes.add(number - 1);
      continue;
    }
    const index = layoutFrames.findIndex(frame => token === frame.id || token === frame.sourceFrame);
    if (index < 0) throw new Error(`Unknown --changed-frames entry: ${token}`);
    indexes.add(index);
  }
  return indexes;
}

function complexitySentinelIndexes(layoutFrames, limit = 3) {
  return layoutFrames
    .map((frame, index) => ({ index, complexity: (frame.paint || []).length + (frame.equations || []).length * 10 }))
    .sort((left, right) => right.complexity - left.complexity || left.index - right.index)
    .slice(0, limit)
    .map(entry => entry.index);
}

function evidenceFrameIndexes({ qaTier, changedIndexes, ledger, layoutFrames }) {
  // An omitted changed list is intentionally conservative: the caller has not
  // supplied trustworthy invalidation evidence, so iteration is observationally
  // identical to release evidence rather than silently hiding a regression.
  if (qaTier !== "iteration" || changedIndexes == null) return new Set(layoutFrames.map((_, index) => index));
  const selected = new Set([...changedIndexes, ...complexitySentinelIndexes(layoutFrames)]);
  for (const [index, entry] of ledger.entries()) if (entry.importedQa?.status !== "matched") selected.add(index);
  return selected;
}

function qaSummary({ options, layoutFrames, ledger, evidenceIndexes, importedQaPassed, importedLayoutCache }) {
  return {
    schema: "ccnu-html-pptx-qa-summary/v1",
    qaTier: options.qaTier,
    importedLayoutCache: importedLayoutCache || null,
    changedFrames: options.changedFrames ? options.changedFrames.split(",").map(value => value.trim()).filter(Boolean) : null,
    validation: {
      allSlidesExportedAndImported: true,
      allSlidesValidated: true,
      importedQaPassed,
      slideCount: layoutFrames.length,
      evidenceFrameCount: evidenceIndexes.size,
      evidencePolicy: options.qaTier === "iteration" && options.changedFrames ? "changed + failing + complexity sentinels" : "complete",
    },
    frames: ledger.map((entry, index) => ({
      index: index + 1,
      frameId: entry.frameId,
      sourceFrame: entry.sourceFrame,
      evidencePersisted: evidenceIndexes.has(index),
      status: entry.importedQa?.status || entry.status,
      missingNamedShapes: entry.importedQa?.missingNamedShapes?.length || 0,
      missingTextboxes: entry.importedQa?.missingTextboxes?.length || 0,
      fontMismatches: entry.importedQa?.fontMismatches?.length || 0,
      notesMatch: entry.importedQa?.notesMatch ?? false,
    })),
  };
}

async function writeAuthoringQa(presentation, qaDir, evidenceIndexes, writeMontage) {
  const pngDir = path.join(qaDir, "authoring-png");
  const layoutDir = path.join(qaDir, "authoring-layout");
  await Promise.all([fs.mkdir(pngDir, { recursive: true }), fs.mkdir(layoutDir, { recursive: true })]);
  for (const [index, slide] of presentation.slides.items.entries()) {
    if (!evidenceIndexes.has(index)) continue;
    const stem = `slide-${String(index + 1).padStart(2, "0")}`;
    await writeBlob(path.join(pngDir, `${stem}.png`), await presentation.export({ slide, format: "png", scale: 1 }));
    await fs.writeFile(path.join(layoutDir, `${stem}.layout.json`), await (await slide.export({ format: "layout" })).text());
  }
  if (writeMontage) await writeBlob(path.join(qaDir, "authoring-montage.webp"), await presentation.export({ format: "webp", montage: true, scale: 1 }));
}

function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function stableJSON(value) {
  return JSON.stringify(value);
}

async function rendererHash() {
  const files = [
    path.resolve(HERE, "../../../assets/pptx/ccnu-components.mjs"),
    path.resolve(HERE, "../../../assets/pptx/metrics-profile.mjs"),
    path.resolve(HERE, "../../../assets/pptx/metrics-profiles/ccnu-text-metrics.v1.json"),
    path.resolve(HERE, "build-pptx.mjs"),
  ];
  const bytes = await Promise.all(files.map(file => fs.readFile(file)));
  return sha256(stableJSON({ files: files.map((file, index) => ({ file: path.basename(file), sha256: sha256(bytes[index]) })), slideSize: [1280, 720], schema: FULL_LAYOUT_SCHEMA }));
}

function framePaintHash(frame) {
  return sha256(stableJSON({ id: frame.id, index: frame.index, sourceFrame: frame.sourceFrame, paint: frame.paint, displayEquations: frame.displayEquations || [] }));
}

async function collectImportedLayouts(imported, layoutFrames, cacheDir, hash) {
  const layouts = [];
  const stats = { hits: 0, misses: 0, rendererHash: hash };
  if (cacheDir) await fs.mkdir(cacheDir, { recursive: true });
  for (const [index, slide] of imported.slides.items.entries()) {
    const key = sha256(stableJSON({ renderer: hash, frame: framePaintHash(layoutFrames[index]) }));
    const cached = cacheDir ? path.join(cacheDir, "v1", key, "layout.json") : null;
    if (cached) {
      try {
        const text = await fs.readFile(cached, "utf8");
        layouts.push(JSON.parse(text));
        stats.hits += 1;
        continue;
      } catch {
        stats.misses += 1;
      }
    } else {
      stats.misses += 1;
    }
    const layout = JSON.parse(await (await slide.export({ format: "layout" })).text());
    layouts.push(layout);
    if (cached) {
      await fs.mkdir(path.dirname(cached), { recursive: true });
      try { await fs.writeFile(cached, `${JSON.stringify(layout)}\n`, { flag: "wx" }); } catch {}
    }
  }
  return { layouts, stats };
}

async function writeImportedQa(imported, qaDir, layouts, evidenceIndexes, writeMontage) {
  const pngDir = path.join(qaDir, "imported-png");
  const layoutDir = path.join(qaDir, "imported-layout");
  await Promise.all([fs.mkdir(pngDir, { recursive: true }), fs.mkdir(layoutDir, { recursive: true })]);
  for (const [index, slide] of imported.slides.items.entries()) {
    if (!evidenceIndexes.has(index)) continue;
    const stem = `slide-${String(index + 1).padStart(2, "0")}`;
    await writeBlob(path.join(pngDir, `${stem}.png`), await imported.export({ slide, format: "png", scale: 1 }));
    await fs.writeFile(path.join(layoutDir, `${stem}.layout.json`), JSON.stringify(layouts[index], null, 2));
  }
  if (writeMontage) await writeBlob(path.join(qaDir, "imported-montage.webp"), await imported.export({ format: "webp", montage: true, scale: 1 }));
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) return usage();
  if (!options.output.toLowerCase().endsWith(".pptx")) throw new Error(`Output must end in .pptx: ${options.output}`);
  await Promise.all([assertMissing(options.output, "output PPTX"), assertMissing(options.qaDir, "QA directory")]);
  const [model, fullLayout] = await Promise.all([fs.readFile(options.model, "utf8").then(JSON.parse), fs.readFile(options.fullLayout, "utf8").then(JSON.parse)]);
  if (fullLayout.schema !== FULL_LAYOUT_SCHEMA) throw new Error(`Unsupported full-frame schema: ${fullLayout.schema || "missing"}`);
  const frames = model.frames.filter(frame => frame.includeIn?.includes(options.profile));
  const layoutFrames = fullLayout.frames;
  if (frames.length !== 74 || layoutFrames.length !== 74 || frames.length !== layoutFrames.length) throw new Error(`Current source contract requires 74 frames; profile=${frames.length}, full-layout=${layoutFrames.length}.`);
  for (const [index, frame] of layoutFrames.entries()) {
    if (frame.index !== index + 1 || !Array.isArray(frame.paint)) throw new Error(`Invalid full-frame IR at position ${index + 1}.`);
    if (frame.sourceFrame !== frames[index].id) throw new Error(`Canonical/full-layout mismatch at slide ${index + 1}: ${frame.sourceFrame} !== ${frames[index].id}.`);
  }
  const changedIndexes = resolveChangedFrameIndexes(options.changedFrames, layoutFrames);
  await Promise.all([fs.mkdir(path.dirname(options.output), { recursive: true }), fs.mkdir(options.qaDir, { recursive: false })]);
  const assetDir = path.join(EXAMPLE_ROOT, "presentation", "deck.assets");
  const resolveImage = await createImageResolver(path.join(EXAMPLE_ROOT, "presentation", "deck.html"), assetDir, fullLayout.source?.equationAssets || null);
  const presentation = Presentation.create({ slideSize: { width: 1280, height: 720 } });
  const ledger = [];
  for (const frame of layoutFrames) {
    const slide = presentation.slides.add();
    const counts = await renderMeasuredHtmlFrame(slide, frame, { resolveImage });
    ledger.push(componentLedger(frame, counts));
    slide.speakerNotes.textFrame.setText(speakerNotesFor(frames[frame.index - 1], frame));
  }
  if (ledger.some(entry => entry.status !== "matched")) throw new Error("Full-frame IR/PPTX object count mismatch; export aborted.");
  // Always perform whole-deck inspection. In iteration mode we may omit its
  // large diagnostic stream from disk, but never omit the export/import work
  // or replace it with a selected-slide validation.
  const authoringInspect = await presentation.inspect({ kind: "slide,textbox,shape,image,table,chart,notes", maxChars: 250000 });
  const pptx = await PresentationFile.exportPptx(presentation);
  await pptx.save(options.output);
  const imported = await PresentationFile.importPptx(await FileBlob.load(options.output));
  if (imported.slides.items.length !== layoutFrames.length) throw new Error(`Imported PPTX slide count ${imported.slides.items.length} differs from expected ${layoutFrames.length}.`);
  // Layout export is deliberately full-deck even in iteration mode: the
  // imported object/rich-run gate below must see every slide before any
  // evidence filtering decision is made.
  const rendererFingerprint = await rendererHash();
  const importedLayoutResult = await collectImportedLayouts(imported, layoutFrames, options.importedLayoutCache, rendererFingerprint);
  const importedLayouts = importedLayoutResult.layouts;
  const importedInspect = await imported.inspect({ kind: "slide,textbox,shape,image,table,chart,notes", maxChars: 250000 });
  // The mixed object inspection is intentionally capped and can truncate on a
  // 74-slide deck. Request notes separately so every slide's speaker notes
  // are checked rather than treating a diagnostic truncation as data loss.
  const importedNotesInspect = await imported.inspect({ kind: "notes", maxChars: 100000 });
  const importedNotes = notesFromInspect(importedNotesInspect.ndjson, layoutFrames.length);
  const importedQaPassed = validateImportedLayouts(importedLayouts, ledger, layoutFrames, frames, importedNotes);
  const evidenceIndexes = evidenceFrameIndexes({ qaTier: options.qaTier, changedIndexes, ledger, layoutFrames });
  const completeEvidence = options.qaTier !== "iteration" || changedIndexes == null;
  await Promise.all([
    writeAuthoringQa(presentation, options.qaDir, evidenceIndexes, completeEvidence),
    writeImportedQa(imported, options.qaDir, importedLayouts, evidenceIndexes, completeEvidence),
  ]);
  if (completeEvidence) {
    await Promise.all([
      fs.writeFile(path.join(options.qaDir, "authoring-inspect.ndjson"), authoringInspect.ndjson),
      fs.writeFile(path.join(options.qaDir, "imported-inspect.ndjson"), importedInspect.ndjson),
      fs.writeFile(path.join(options.qaDir, "imported-notes-inspect.ndjson"), importedNotesInspect.ndjson),
    ]);
  }
  const summary = qaSummary({ options, layoutFrames, ledger, evidenceIndexes, importedQaPassed, importedLayoutCache: importedLayoutResult.stats });
  await fs.writeFile(path.join(options.qaDir, "qa-summary.json"), JSON.stringify(summary, null, 2));
  // Persist the frame-by-frame diagnosis even for a rejected build, so the
  // exception is actionable and cannot hide a real import regression.
  const persistedLedger = completeEvidence ? ledger : ledger.filter((_, index) => evidenceIndexes.has(index));
  await fs.writeFile(path.join(options.qaDir, "component-ledger.json"), JSON.stringify(persistedLedger, null, 2));
  if (!importedQaPassed) throw new Error("Imported PPTX lost editable shapes, images, text boxes, typefaces, or speaker notes; QA failed. See component-ledger.json for the frame-level diagnosis.");
  await fs.writeFile(path.join(options.qaDir, "build-summary.json"), JSON.stringify({ output: options.output, qaDir: options.qaDir, slides: layoutFrames.length, schema: fullLayout.schema, profile: options.profile, qaTier: options.qaTier, fullFrameOnly: true }, null, 2));
  console.log(JSON.stringify({ output: options.output, qaDir: options.qaDir, slides: layoutFrames.length, profile: options.profile, qaTier: options.qaTier, evidenceFrames: evidenceIndexes.size, importedLayoutCache: importedLayoutResult.stats }, null, 2));
}

main().catch(error => { console.error(error.stack || error); process.exitCode = 1; });
