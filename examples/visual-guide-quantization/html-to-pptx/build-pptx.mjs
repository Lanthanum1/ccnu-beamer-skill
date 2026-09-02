#!/usr/bin/env node
/** Build the approved 33-frame Visual-Guide HTML deck as native editable PPTX.
 * The full-frame IR is authoritative; no screenshots or alternate chrome paths. */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FileBlob, Presentation, PresentationFile } from "@oai/artifact-tool";
import { renderMeasuredHtmlFrame } from "../../../assets/pptx/ccnu-components.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const EXAMPLE_ROOT = path.resolve(HERE, "..");
const FULL_LAYOUT_SCHEMA = "ccnu-html-pptx-full-frame-layout/v1";

function usage(exitCode = 0) {
  console[exitCode ? "error" : "log"](`Usage: node build-pptx.mjs --output <file> --qa-dir <dir> --full-layout <ir> [--model <file>]`);
  process.exitCode = exitCode;
}

function parseArgs(argv) {
  const options = { output: null, qaDir: null, fullLayout: path.join(HERE, "full-frame-layout.json"), model: path.join(EXAMPLE_ROOT, "slide-model.canonical.json") };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") return { help: true };
    const field = arg === "-o" || arg === "--output" ? "output"
      : arg === "--qa-dir" ? "qaDir"
        : arg === "--full-layout" ? "fullLayout"
          : arg === "--model" ? "model" : null;
    if (!field) throw new Error(`Unknown option: ${arg}`);
    options[field] = path.resolve(process.cwd(), argv[++i]);
  }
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

async function createImageResolver(assetDir, equationAssets = null) {
  const allowed = new Set((await fs.readdir(assetDir)).filter(name => /^(image-|ccnu-logo)/.test(name)));
  return async (image) => {
    if (image.generatedEquation) {
      const file = path.join(equationAssets || path.join(HERE, "equation-assets-v1"), image.localSrc);
      return { blob: await readBlob(file), contentType: "image/png", alt: image.alt || "公式", fit: "contain" };
    }
    const src = image.localSrc || image.source || image.src || "";
    const filename = src ? path.basename(String(src)) : "";
    if (!filename || !allowed.has(filename)) throw new Error(`IR image cannot be resolved from assets/: ${image.name} (${filename})`);
    const file = path.join(assetDir, filename);
    return { blob: await readBlob(file), contentType: contentTypeFor(file), alt: image.alt || "演示配图", fit: image.fit === "cover" ? "cover" : "contain" };
  };
}

function expectedTypeface(item, line) {
  if (item.style?.fontFamilyActual) return item.style.fontFamilyActual;
  if (/[\u3400-\u9fff]/.test(line.text)) return "STKaiti";
  const family = String(item.style?.fontFamily || "Latin Modern Roman");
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

function importedTextRuns(element) {
  const runs = [];
  for (const paragraph of element.paragraphs || []) {
    const paragraphTypeface = paragraph.resolvedTextStyle?.typeface || element.resolvedTextStyle?.typeface || "";
    for (const run of paragraph.runs || []) {
      if (typeof run.text !== "string" || !run.text.length) continue;
      runs.push({ text: run.text, typeface: run.typeface || paragraphTypeface });
    }
  }
  if (!runs.length && typeof element.text === "string") {
    let fallback = element.resolvedTextStyle?.typeface || "";
    for (const paragraph of element.paragraphs || []) {
      if (paragraph.resolvedTextStyle?.typeface) { fallback = paragraph.resolvedTextStyle.typeface; break; }
    }
    return [{ text: element.text, typeface: fallback }];
  }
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
  if ((actual.map(r => r.text).join("")) !== (expectedRuns.map(r => r.text).join(""))) {
    return [{ reason: "text", expected: expectedRuns.map(r => r.text).join(""), actual: actual.map(r => r.text).join("") || null }];
  }
  const mismatch = [];
  let expectedOffset = 0, actualIndex = 0, actualOffset = 0;
  for (const expectedRun of expectedRuns) {
    let remaining = expectedRun.text.length;
    while (remaining > 0 && actualIndex < actual.length) {
      const actualRun = actual[actualIndex];
      const available = actualRun.text.length - actualOffset;
      const length = Math.min(remaining, available);
      if (actualRun.typeface !== expectedRun.typeface) {
        mismatch.push({ range: [expectedOffset, expectedOffset + length], expected: expectedRun.typeface, actual: actualRun.typeface || null });
      }
      expectedOffset += length; remaining -= length; actualOffset += length;
      if (actualOffset === actualRun.text.length) { actualIndex += 1; actualOffset = 0; }
    }
  }
  return mismatch;
}

function componentLedger(frame, counts) {
  const htmlPaint = { shape: 0, text: 0, image: 0, table: 0 };
  for (const item of frame.paint || []) if (Object.hasOwn(htmlPaint, item.kind)) htmlPaint[item.kind] += 1;
  const namedShapes = (frame.paint || []).filter(item => item.kind === "shape").map(item => item.name);
  return {
    frameId: frame.id, sourceFrame: frame.sourceFrame, index: frame.index,
    htmlPaint, pptxObjects: counts,
    expectedNative: { namedShapes, images: htmlPaint.image, textboxes: expectedTextBoxes(frame).length },
    status: htmlPaint.shape === counts.shapes && htmlPaint.text === counts.texts && htmlPaint.image === counts.images && ((frame.paint || []).filter(i => i.kind === "table").length === (counts.tables || 0)) ? "matched" : "mismatch",
  };
}

function notesFromInspect(ndjson, slideCount) {
  const notes = Array(slideCount).fill(null);
  for (const line of String(ndjson || "").split("\n")) {
    if (!line.trim()) continue;
    try {
      const record = JSON.parse(line);
      if (record.kind === "notes" && Number.isInteger(record.slide) && record.slide >= 1 && record.slide <= slideCount) notes[record.slide - 1] = record.text ?? "";
    } catch {}
  }
  return notes;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) return usage();
  if (!options.output || !options.qaDir) return usage(2);
  if (!options.output.toLowerCase().endsWith(".pptx")) throw new Error(`Output must end in .pptx`);
  await Promise.all([assertMissing(options.output, "output PPTX"), assertMissing(options.qaDir, "QA directory")]);
  const [model, fullLayout] = await Promise.all([fs.readFile(options.model, "utf8").then(JSON.parse), fs.readFile(options.fullLayout, "utf8").then(JSON.parse)]);
  if (fullLayout.schema !== FULL_LAYOUT_SCHEMA) throw new Error(`Unsupported schema`);
  const frames = model.frames;
  const layoutFrames = fullLayout.frames;
  if (frames.length !== layoutFrames.length) throw new Error(`Frame count mismatch: model=${frames.length}, IR=${layoutFrames.length}`);
  for (const [index, frame] of layoutFrames.entries()) {
    if (frame.sourceFrame && frame.sourceFrame !== frames[index].id) throw new Error(`Mismatch at ${index + 1}: ${frame.sourceFrame} vs ${frames[index].id}`);
  }
  await fs.mkdir(path.dirname(options.output), { recursive: true });
  await fs.mkdir(options.qaDir, { recursive: false });
  const resolveImage = await createImageResolver(path.join(EXAMPLE_ROOT, "presentation", "assets"), fullLayout.source?.equationAssets || null);
  const presentation = Presentation.create({ slideSize: { width: 1280, height: 720 } });
  const ledger = [];
  for (const frame of layoutFrames) {
    const slide = presentation.slides.add();
    const counts = await renderMeasuredHtmlFrame(slide, frame, { resolveImage });
    ledger.push(componentLedger(frame, counts));
    const modelFrame = frames[frame.index - 1];
    if (modelFrame?.notes) slide.speakerNotes.textFrame.setText(modelFrame.notes);
  }
  if (ledger.some(entry => entry.status !== "matched")) {
    await fs.writeFile(path.join(options.qaDir, "component-ledger.json"), JSON.stringify(ledger, null, 2));
    throw new Error("Full-frame IR/PPTX object count mismatch; export aborted.");
  }
  const pptx = await PresentationFile.exportPptx(presentation);
  await pptx.save(options.output);
  const imported = await PresentationFile.importPptx(await FileBlob.load(options.output));
  if (imported.slides.items.length !== layoutFrames.length) throw new Error(`Imported slide count differs`);
  // Authoring QA evidence
  const authoringPngDir = path.join(options.qaDir, "authoring-png");
  const importedPngDir = path.join(options.qaDir, "imported-png");
  await Promise.all([fs.mkdir(authoringPngDir, { recursive: true }), fs.mkdir(importedPngDir, { recursive: true })]);
  const fontMismatches = [];
  const missingTextboxes = [];
  const missingShapes = [];
  const importedLayouts = [];
  for (const [index, slide] of imported.slides.items.entries()) {
    const stem = `slide-${String(index + 1).padStart(2, "0")}`;
    await writeBlob(path.join(authoringPngDir, `${stem}.png`), await presentation.slides.items[index].export({ format: "png", scale: 1 }));
    await writeBlob(path.join(importedPngDir, `${stem}.png`), await slide.export({ format: "png", scale: 1 }));
    const layout = JSON.parse(await (await slide.export({ format: "layout" })).text());
    importedLayouts.push(layout);
    const elementsByName = new Map((layout.elements || []).filter(e => e.name).map(e => [e.name, e]));
    const expected = expectedTextBoxes(layoutFrames[index]);
    for (const name of ledger[index].expectedNative.namedShapes) if (!elementsByName.has(name)) missingShapes.push({ slide: index + 1, name });
    for (const box of expected) {
      const element = elementsByName.get(box.name);
      if (!element) { missingTextboxes.push({ slide: index + 1, name: box.name }); continue; }
      for (const mismatch of textRunMismatches(box, element)) fontMismatches.push({ slide: index + 1, name: box.name, ...mismatch });
    }
  }
  const montage = await presentation.export({ format: "webp", montage: true, scale: 1 });
  await writeBlob(path.join(options.qaDir, "authoring-montage.webp"), montage);
  const summary = {
    schema: "ccnu-html-pptx-qa-summary/v1",
    slideCount: layoutFrames.length,
    authoringMatched: ledger.every(e => e.status === "matched"),
    missingShapes, missingTextboxes, fontMismatches,
    importedQaPassed: missingShapes.length === 0 && missingTextboxes.length === 0 && fontMismatches.length === 0,
  };
  await fs.writeFile(path.join(options.qaDir, "component-ledger.json"), JSON.stringify(ledger, null, 2));
  await fs.writeFile(path.join(options.qaDir, "qa-summary.json"), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify({ output: options.output, qaDir: options.qaDir, slides: layoutFrames.length, importedQaPassed: summary.importedQaPassed, fontMismatches: fontMismatches.length, missingTextboxes: missingTextboxes.length, missingShapes: missingShapes.length }, null, 2));
}

main().catch(error => { console.error(error.stack || error); process.exitCode = 1; });
