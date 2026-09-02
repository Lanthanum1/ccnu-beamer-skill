#!/usr/bin/env node
/**
 * Non-destructive text-origin probe for the DeepSeek-R1 HTML -> PPTX path.
 *
 * It creates one tiny native PPTX, exports an authoring render, re-imports the
 * PPTX with @oai/artifact-tool and exports that render too.  A same-coordinate
 * Chromium HTML fixture is rendered as the reference.  The JSON report records
 * raster ink bounds for each isolated specimen.
 *
 * Important: an ink-box bottom is not a typographic baseline.  Raster output
 * cannot expose a font's internal baseline, so this script deliberately calls
 * its measurements `inkTop`/`inkBottom` and only makes a conservative visual
 * origin (top-edge) recommendation.
 *
 * Usage:
 *   node scripts/probe_pptx_text_baseline.mjs [--output-dir <new-directory>] [--emit-profile]
 *
 * The output directory must not already exist.  The default is a fresh
 * timestamped directory under /tmp; this keeps diagnostic artifacts out of
 * the checked-in DeepSeek example and prevents accidental overwrites.
 */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { FileBlob, Presentation, PresentationFile } from "@oai/artifact-tool";
import { addEditableText } from "../assets/pptx/ccnu-components.mjs";
import { metricsKey } from "../assets/pptx/metrics-profile.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WIDTH = 1280;
const HEIGHT = 720;
const FONT_SIZE = 34;
const INK = "#15262B";
const require = createRequire(import.meta.url);

// Keep specimens horizontally and vertically isolated, so a simple threshold
// identifies each specimen's visible pixels without font-outline heuristics.
const CASES = [
  { id: "stkaiti-cjk", label: "STKaiti / CJK", text: "深度学习基线", typeface: "STKaiti", x: 130, y: 130, width: 390 },
  { id: "latin-modern", label: "Latin Modern Roman", text: "DeepSeek R1 baseline", typeface: "Latin Modern Roman", x: 130, y: 300, width: 560 },
  // Artifact Tool / PowerPoint receive a font name, not KaTeX layout data.
  // This specimen tests the requested face-name path only; it is not a test of
  // KaTeX formula rendering, which requires a separate vector/text strategy.
  { id: "katex-main", label: "KaTeX_Main (font-name path)", text: "∫ x² dx = ⅓x³ + C", typeface: "KaTeX_Main", x: 130, y: 470, width: 560 },
];

function usage(exitCode = 0) {
  console[exitCode ? "error" : "log"](`Usage: node scripts/probe_pptx_text_baseline.mjs [--output-dir <new-directory>] [--emit-profile]\n\nCreates a non-overwriting HTML/PPTX text-origin diagnostic under /tmp by default.`);
  process.exitCode = exitCode;
}

function parseArgs(argv) {
  if (argv.includes("-h") || argv.includes("--help")) return { help: true };
  let outputDir = path.join(os.tmpdir(), `ccnu-pptx-text-baseline-${new Date().toISOString().replace(/[:.]/g, "-")}`);
  let emitProfile = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--emit-profile") { emitProfile = true; continue; }
    if (arg !== "--output-dir") throw new Error(`Unknown option: ${arg}`);
    const value = argv[++index];
    if (!value || value.startsWith("-")) throw new Error("Missing value for --output-dir");
    outputDir = path.resolve(process.cwd(), value);
  }
  return { outputDir, emitProfile };
}

async function assertMissing(file) {
  if (await fs.lstat(file).catch(error => error.code === "ENOENT" ? null : Promise.reject(error))) {
    throw new Error(`Refusing to overwrite existing output directory: ${file}`);
  }
}

async function writeBlob(file, blob) {
  await fs.writeFile(file, new Uint8Array(await blob.arrayBuffer()));
}

function htmlFixture() {
  const specimens = CASES.map(specimen => `<div class="specimen" data-id="${specimen.id}" style="left:${specimen.x}px;top:${specimen.y}px;width:${specimen.width}px;font-family:&quot;${specimen.typeface}&quot;;">${specimen.text}</div>`).join("\n");
  return `<!doctype html><meta charset="utf-8"><style>
    html,body{margin:0;width:${WIDTH}px;height:${HEIGHT}px;background:#fff;overflow:hidden}
    .specimen{position:absolute;color:${INK};font-size:${FONT_SIZE}px;line-height:1;font-weight:400;white-space:nowrap;padding:0;margin:0}
  </style>${specimens}`;
}

async function loadPlaywright() {
  const roots = [process.env.CODEX_NODE_MODULES, path.join(os.homedir(), ".cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules"), path.resolve("node_modules")].filter(Boolean);
  let entry;
  try { entry = require.resolve("playwright", { paths: roots }); }
  catch { throw new Error("Playwright is required for the HTML reference render. Set CODEX_NODE_MODULES to a runtime containing playwright."); }
  return import(pathToFileURL(entry));
}

async function renderHtml(file, destination) {
  const playwrightModule = await loadPlaywright();
  const playwright = playwrightModule.chromium ? playwrightModule : playwrightModule.default;
  const executablePath = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  const browser = await playwright.chromium.launch({ headless: true, executablePath });
  try {
    const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
    await page.goto(pathToFileURL(file).href, { waitUntil: "load" });
    await Promise.race([page.evaluate(() => document.fonts.ready), new Promise(resolve => setTimeout(resolve, 8_000))]);
    await page.screenshot({ path: destination });
    return await page.evaluate(() => Array.from(document.querySelectorAll(".specimen")).map(node => {
      const style = getComputedStyle(node);
      const rect = node.getBoundingClientRect();
      return { id: node.dataset.id, computedFontFamily: style.fontFamily, rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height } };
    }));
  } finally { await browser.close(); }
}

async function loadPng() {
  const roots = [process.env.CODEX_NODE_MODULES, path.join(os.homedir(), ".cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules"), path.resolve("node_modules")].filter(Boolean);
  let entry;
  try { entry = require.resolve("pngjs", { paths: roots }); }
  catch { throw new Error("pngjs is required for ink-bound measurement. Set CODEX_NODE_MODULES to a runtime containing pngjs."); }
  const module = await import(entry);
  return module.PNG || module.default?.PNG || module.default;
}

async function readPng(PNG, file) {
  const image = PNG.sync.read(await fs.readFile(file));
  if (image.width !== WIDTH || image.height !== HEIGHT) throw new Error(`Expected ${WIDTH}x${HEIGHT}: ${file}`);
  return image;
}

function inkBounds(image, specimen) {
  const left = Math.max(0, specimen.x - 12);
  const right = Math.min(WIDTH, specimen.x + specimen.width + 12);
  const top = Math.max(0, specimen.y - 20);
  const bottom = Math.min(HEIGHT, specimen.y + 100);
  let minX = right, minY = bottom, maxX = -1, maxY = -1, pixels = 0;
  for (let y = top; y < bottom; y += 1) for (let x = left; x < right; x += 1) {
    const offset = (y * WIDTH + x) * 4;
    // White background and no decoration in this region: this catches dark
    // anti-aliased glyph pixels while rejecting typical white/near-white noise.
    if (image.data[offset] < 200 && image.data[offset + 1] < 200 && image.data[offset + 2] < 200 && image.data[offset + 3] > 0) {
      minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); pixels += 1;
    }
  }
  return maxX < 0 ? null : { left: minX, top: minY, right: maxX, bottom: maxY, width: maxX - minX + 1, height: maxY - minY + 1, pixels };
}

function delta(reference, candidate) {
  if (!reference || !candidate) return null;
  return { inkLeft: candidate.left - reference.left, inkTop: candidate.top - reference.top, inkRight: candidate.right - reference.right, inkBottom: candidate.bottom - reference.bottom, width: candidate.width - reference.width, height: candidate.height - reference.height };
}

function recommendation(rows) {
  const topOffsets = rows.map(row => row.deltaImportedVsHtml?.inkTop).filter(Number.isFinite);
  if (topOffsets.length !== CASES.length) return { status: "inconclusive", reason: "At least one specimen produced no isolated raster ink bounds." };
  const unique = [...new Set(topOffsets)];
  if (unique.length !== 1) return { status: "no-global-calibration", reason: "Imported-vs-HTML ink-top offsets vary by specimen/font, so one global top/baseline correction would be unsafe.", observedInkTopOffsetsPx: topOffsets };
  return { status: "candidate-only", reason: "All probe specimens share the same imported-vs-HTML ink-top offset. This supports a visual top-origin candidate only; it does not prove an internal font baseline correction.", observedInkTopOffsetPx: unique[0], suggestedTopAdjustmentPx: -unique[0] };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) return usage();
  await assertMissing(options.outputDir);
  await fs.mkdir(options.outputDir, { recursive: false });
  const files = {
    html: path.join(options.outputDir, "reference.html"), htmlPng: path.join(options.outputDir, "reference-html.png"),
    pptx: path.join(options.outputDir, "text-baseline-probe.pptx"), authoringPng: path.join(options.outputDir, "authoring.png"), importedPng: path.join(options.outputDir, "imported.png"),
    authoringLayout: path.join(options.outputDir, "authoring.layout.json"), importedLayout: path.join(options.outputDir, "imported.layout.json"), report: path.join(options.outputDir, "baseline-report.json"),
  };
  await fs.writeFile(files.html, htmlFixture());
  const htmlComputed = await renderHtml(files.html, files.htmlPng);

  const presentation = Presentation.create({ slideSize: { width: WIDTH, height: HEIGHT } });
  const slide = presentation.slides.add();
  for (const specimen of CASES) addEditableText(slide, specimen.id, specimen.text, { left: specimen.x, top: specimen.y, width: specimen.width, height: 70 }, { typeface: specimen.typeface, fontSize: FONT_SIZE, color: INK, verticalAlignment: "top", autoFit: "none", wrap: "none", insets: { top: 0, right: 0, bottom: 0, left: 0 } });
  await writeBlob(files.authoringPng, await presentation.export({ slide, format: "png", scale: 1 }));
  await fs.writeFile(files.authoringLayout, await (await slide.export({ format: "layout" })).text());
  const pptx = await PresentationFile.exportPptx(presentation);
  await pptx.save(files.pptx);
  const imported = await PresentationFile.importPptx(await FileBlob.load(files.pptx));
  await writeBlob(files.importedPng, await imported.export({ slide: imported.slides.items[0], format: "png", scale: 1 }));
  await fs.writeFile(files.importedLayout, await (await imported.slides.items[0].export({ format: "layout" })).text());

  const PNG = await loadPng();
  const [reference, authoring, importedImage] = await Promise.all([readPng(PNG, files.htmlPng), readPng(PNG, files.authoringPng), readPng(PNG, files.importedPng)]);
  const rows = CASES.map(specimen => {
    const html = inkBounds(reference, specimen);
    const authored = inkBounds(authoring, specimen);
    const reimported = inkBounds(importedImage, specimen);
    return { ...specimen, htmlComputed: htmlComputed.find(entry => entry.id === specimen.id) || null, htmlInkBounds: html, authoringInkBounds: authored, importedInkBounds: reimported, deltaAuthoringVsHtml: delta(html, authored), deltaImportedVsHtml: delta(html, reimported), deltaImportedVsAuthoring: delta(authored, reimported) };
  });
  const report = { schema: "ccnu-pptx-text-baseline-probe/v1", generatedAt: new Date().toISOString(), caveat: "Measurements are raster ink bounds, not font-internal baselines. Treat a non-zero inkTop as a visual-origin diagnostic only.", environment: { slideSize: { width: WIDTH, height: HEIGHT }, fontSizePx: FONT_SIZE, artifactToolRoundTrip: "Presentation.create -> PresentationFile.exportPptx -> PresentationFile.importPptx" }, files, rows, recommendation: recommendation(rows) };
  if (options.emitProfile) {
    const entries = rows.map(row => {
      const origin = Number.isFinite(row.deltaImportedVsHtml?.inkTop) ? -row.deltaImportedVsHtml.inkTop : 0;
      const extraWidth = Number.isFinite(row.deltaImportedVsHtml?.width) ? Math.max(0, -row.deltaImportedVsHtml.width) : 0;
      const extraHeight = Number.isFinite(row.deltaImportedVsHtml?.height) ? Math.max(0, -row.deltaImportedVsHtml.height) : 0;
      const key = metricsKey({ typeface: row.typeface, weight: "400", style: "normal", sizePx: FONT_SIZE, lineHeight: 1, letterSpacingPx: 0, script: row.id.includes("cjk") ? "cjk" : "latin", wrap: "none" });
      return {
        key,
        status: "candidate",
        match: { typeface: row.typeface, script: row.id.includes("cjk") ? "cjk" : "latin", sizePx: FONT_SIZE },
        originAdjustmentPx: origin,
        frameEnvelopePx: { extraWidth, extraHeight, minHeight: 0 },
        tolerancePx: 1,
        evidence: { specimen: row.id, inkTopImportedVsHtml: row.deltaImportedVsHtml?.inkTop ?? null },
      };
    });
    files.profile = path.join(options.outputDir, "metrics-profile.candidate.json");
    await fs.writeFile(files.profile, `${JSON.stringify({ schema: "ccnu-pptx-text-metrics/v1", version: 1, generatedAt: report.generatedAt, entries }, null, 2)}\n`);
    report.candidateProfile = files.profile;
  }
  await fs.writeFile(files.report, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify({ outputDir: options.outputDir, report: files.report, recommendation: report.recommendation, candidateProfile: report.candidateProfile || null }, null, 2));
}

main().catch(error => { console.error(`probe_pptx_text_baseline: ${error.message}`); process.exitCode = 1; });
