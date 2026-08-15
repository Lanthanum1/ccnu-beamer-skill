#!/usr/bin/env node
/**
 * Replace display KaTeX paint in a full-frame layout IR with a cropped,
 * transparent equation PNG. This is intentionally not a slide screenshot:
 * ordinary text, chrome, shapes, tables, and images remain native PPTX
 * objects. The source TeX travels with the image record for speaker notes.
 */
import fs from "node:fs/promises";
import crypto from "node:crypto";
import { constants as fsConstants } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const args = process.argv.slice(2);
const positional = [];
let cacheDir;
for (let index = 0; index < args.length; index += 1) {
  const arg = args[index];
  if (arg === "--cache-dir") {
    cacheDir = args[++index];
    if (!cacheDir) throw new Error("--cache-dir requires a directory.");
    continue;
  }
  positional.push(arg);
}
const [htmlArg, layoutArg, outputArg, assetsArg, executableArg, ...extra] = positional;
if (!htmlArg || !layoutArg || !outputArg || !assetsArg) {
  console.error("usage: build_html_equation_layout_assets.mjs <deck.html> <full-layout.json> <new-layout.json> <new-assets-dir> [chrome-executable] [--cache-dir <immutable-cache-dir>]");
  process.exit(2);
}
if (extra.length || args.some(arg => arg.startsWith("--") && arg !== "--cache-dir")) throw new Error(`Unsupported argument: ${extra[0] || args.find(arg => arg.startsWith("--") && arg !== "--cache-dir")}`);

const htmlPath = path.resolve(htmlArg);
const layoutPath = path.resolve(layoutArg);
const outputPath = path.resolve(outputArg);
const assetsPath = path.resolve(assetsArg);
const cachePath = cacheDir ? path.resolve(cacheDir) : null;
for (const target of [outputPath, assetsPath]) {
  try { await fs.lstat(target); throw new Error(`Refusing to overwrite existing output: ${target}`); }
  catch (error) { if (error.code !== "ENOENT") throw error; }
}
const layout = JSON.parse(await fs.readFile(layoutPath, "utf8"));
if (layout.schema !== "ccnu-html-pptx-full-frame-layout/v1") throw new Error(`Unsupported layout schema: ${layout.schema}`);

const require = createRequire(import.meta.url);
const roots = [process.env.CODEX_NODE_MODULES, path.join(os.homedir(), ".cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules"), path.resolve("node_modules")].filter(Boolean);
const playwrightEntry = require.resolve("playwright", { paths: roots });
const playwright = await import(pathToFileURL(playwrightEntry));
const chromium = playwright.chromium || playwright.default?.chromium;
const executablePath = executableArg || (process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : undefined);
const browser = await chromium.launch({ headless: true, executablePath });

const sha256 = value => crypto.createHash("sha256").update(value).digest("hex");
const stableJson = value => JSON.stringify(value);
const isFile = async file => {
  try { return (await fs.stat(file)).isFile(); } catch { return false; }
};
const cacheEntryPath = key => path.join(cachePath, "v1", key);
// Cache entries are immutable. A malformed/incomplete or concurrently-created
// entry is never trusted; the caller simply captures a fresh asset instead.
async function cacheHit(key, expected) {
  if (!cachePath) return null;
  const entry = cacheEntryPath(key);
  const metadataPath = path.join(entry, "metadata.json");
  const pngPath = path.join(entry, "equation.png");
  if (!await isFile(metadataPath) || !await isFile(pngPath)) return null;
  try {
    const metadata = JSON.parse(await fs.readFile(metadataPath, "utf8"));
    const bytes = await fs.readFile(pngPath);
    if (metadata.schema !== "ccnu-display-equation-asset-cache/v1" || metadata.key !== key || stableJson(metadata.identity) !== stableJson(expected) || metadata.pngSha256 !== sha256(bytes) || !bytes.length) return null;
    return pngPath;
  } catch { return null; }
}
async function publishCache(key, identity, sourcePng) {
  if (!cachePath) return false;
  const entry = cacheEntryPath(key);
  try { await fs.mkdir(entry, { recursive: false }); }
  catch (error) { if (error.code === "EEXIST") return false; throw error; }
  try {
    const bytes = await fs.readFile(sourcePng);
    await fs.writeFile(path.join(entry, "equation.png"), bytes, { flag: "wx" });
    await fs.writeFile(path.join(entry, "metadata.json"), `${JSON.stringify({ schema: "ccnu-display-equation-asset-cache/v1", key, identity, pngSha256: sha256(bytes) }, null, 2)}\n`, { flag: "wx" });
    return true;
  } catch (error) {
    // Do not delete a partially created cache entry: it is immutable and will
    // remain an untrusted miss. The newly generated output remains valid.
    return false;
  }
}

function paintSignature(item) {
  return JSON.stringify({ name: item.name, text: item.text, displayEquationId: item.displayEquationId || null, rect: item.rect, zOrder: item.zOrder });
}

function assertUnique(values, label) {
  if (new Set(values).size !== values.length) throw new Error(`Duplicate ${label}: ${values.join(", ")}`);
}

function sameRect(a, b, tolerance = 0.5) {
  return ["left", "top", "width", "height"].every(key => Math.abs(Number(a[key]) - Number(b[key])) <= tolerance);
}

function displayEquationsOf(frame) {
  if (!Array.isArray(frame.displayEquations)) throw new Error(`Layout frame ${frame.id} has no display-equation identity ledger; re-extract with extract_html_pptx_layout.mjs.`);
  for (const equation of frame.displayEquations) {
    if (!equation?.id || !equation.tex || !equation.rect || !Array.isArray(equation.textPaintIds) || !equation.textPaintIds.length) {
      throw new Error(`Invalid display-equation record on ${frame.id}.`);
    }
  }
  assertUnique(frame.displayEquations.map(equation => equation.id), `display equation id on ${frame.id}`);
  return frame.displayEquations;
}

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(htmlPath).href, { waitUntil: "networkidle", timeout: 30_000 });
  await page.evaluate(async () => {
    await Promise.race([document.fonts?.ready, new Promise(resolve => setTimeout(resolve, 8_000))]);
  });
  const browserIdentity = await page.evaluate(() => ({
    userAgent: navigator.userAgent,
    dpr: window.devicePixelRatio,
    viewport: { width: window.innerWidth, height: window.innerHeight },
    katexVersion: globalThis.katex?.version || null,
    fontFaces: [...document.fonts].map(face => ({ family: face.family, style: face.style, weight: face.weight, stretch: face.stretch, status: face.status })).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
  }));
  const browserVersion = await browser.version();
  const expectedByFrame = new Map(layout.frames.map(frame => [frame.id, displayEquationsOf(frame)]));
  const browserDisplays = await page.evaluate(expected => {
    const result = [];
    for (const [frameIndex, frame] of [...document.querySelectorAll(".frame")].entries()) {
      const frameId = frame.id || `frame-${frameIndex + 1}`;
      const expectedFrame = expected.find(entry => entry.id === frameId);
      const displays = [...frame.querySelectorAll(".equation .katex-display > .katex")];
      if (!expectedFrame && displays.length) throw new Error(`Source frame ${frameId} has display equations missing from the IR.`);
      if (!expectedFrame) continue;
      if (displays.length !== expectedFrame.equations.length) throw new Error(`Display-equation count drift on ${frameId}: source=${displays.length}, IR=${expectedFrame.equations.length}.`);
      displays.forEach((element, index) => {
        const equation = expectedFrame.equations[index];
        const tex = element.querySelector('annotation[encoding="application/x-tex"]')?.textContent?.trim() || "";
        if (tex !== equation.tex) throw new Error(`Display-equation TeX drift for ${equation.id}.`);
        element.setAttribute("data-pptx-display-equation-id", equation.id);
        const rect = element.getBoundingClientRect();
        const frameRect = frame.getBoundingClientRect();
        const style = getComputedStyle(element);
        const styleFingerprint = ["font", "fontFamily", "fontSize", "fontWeight", "fontStyle", "fontStretch", "fontFeatureSettings", "fontVariationSettings", "letterSpacing", "lineHeight", "color", "transform", "zoom", "direction", "writingMode"].reduce((result, property) => ({ ...result, [property]: style[property] }), {});
        result.push({ id: equation.id, frameId, tex, rect: { left: rect.left - frameRect.left, top: rect.top - frameRect.top, width: rect.width, height: rect.height }, sourceFingerprint: { katexMarkup: element.innerHTML, style: styleFingerprint } });
      });
    }
    return result;
  }, layout.frames.map(frame => ({ id: frame.id, equations: expectedByFrame.get(frame.id) })));
  const expectedDisplays = layout.frames.flatMap(frame => displayEquationsOf(frame).map(equation => ({ frame, equation })));
  if (browserDisplays.length !== expectedDisplays.length) throw new Error(`Display-equation count drift: source=${browserDisplays.length}, IR=${expectedDisplays.length}.`);
  assertUnique(browserDisplays.map(display => display.id), "source display equation id");
  await fs.mkdir(assetsPath, { recursive: false });
  if (cachePath) await fs.mkdir(path.join(cachePath, "v1"), { recursive: true });
  const equationRecords = [];
  const cacheCounts = { enabled: Boolean(cachePath), hits: 0, misses: 0, published: 0, skippedPublish: 0 };
  for (const { frame, equation } of expectedDisplays) {
      const locator = page.locator(`[data-pptx-display-equation-id="${equation.id}"]`);
      if (await locator.count() !== 1) throw new Error(`Expected one source element for ${equation.id}.`);
      const details = await locator.evaluate(element => {
        const rect = element.getBoundingClientRect();
        const frameRect = element.closest(".frame").getBoundingClientRect();
        const tex = element.querySelector('annotation[encoding="application/x-tex"]')?.textContent?.trim() || "";
        const style = getComputedStyle(element);
        const styleFingerprint = ["font", "fontFamily", "fontSize", "fontWeight", "fontStyle", "fontStretch", "fontFeatureSettings", "fontVariationSettings", "letterSpacing", "lineHeight", "color", "transform", "zoom", "direction", "writingMode"].reduce((result, property) => ({ ...result, [property]: style[property] }), {});
        return { rect: { left: rect.left - frameRect.left, top: rect.top - frameRect.top, width: rect.width, height: rect.height }, tex, sourceFingerprint: { katexMarkup: element.innerHTML, style: styleFingerprint } };
      });
      if (details.tex !== equation.tex || details.rect.width < 1 || details.rect.height < 1 || !sameRect(details.rect, equation.rect)) throw new Error(`Unable to capture a tightly measured display equation ${equation.id} on ${frame.id}.`);
      const file = `equation-${String(frame.index).padStart(2, "0")}-${equation.id.split(":").at(-1)}.png`;
      const outputFile = path.join(assetsPath, file);
      const identity = {
        stableDisplayEquationId: equation.id,
        tex: details.tex,
        tightRect: details.rect,
        browser: { version: browserVersion, ...browserIdentity },
        sourceAndKaTeX: details.sourceFingerprint,
      };
      const key = sha256(stableJson(identity));
      const hit = await cacheHit(key, identity);
      if (hit) {
        await fs.copyFile(hit, outputFile, fsConstants.COPYFILE_EXCL);
        cacheCounts.hits += 1;
      } else {
        await locator.screenshot({ path: outputFile, omitBackground: true });
        cacheCounts.misses += 1;
        if (cachePath) {
          if (await publishCache(key, identity, outputFile)) cacheCounts.published += 1;
          else cacheCounts.skippedPublish += 1;
        }
      }
      await fs.access(outputFile);
      equationRecords.push({ id: equation.id, frameIndex: frame.index, frameId: frame.id, file, rect: details.rect, tex: details.tex, textPaintIds: [...equation.textPaintIds] });
  }
  if (equationRecords.length !== expectedDisplays.length) throw new Error(`Generated-asset count drift: source/IR=${expectedDisplays.length}, assets=${equationRecords.length}.`);
  assertUnique(equationRecords.map(record => record.id), "generated equation asset id");
  for (const record of equationRecords) {
    const frame = layout.frames[record.frameIndex - 1];
    const sourceEquation = displayEquationsOf(frame).find(equation => equation.id === record.id);
    if (!sourceEquation) throw new Error(`IR identity ${record.id} belongs to the wrong frame.`);
    const beforeNormalText = frame.paint.filter(item => item.kind === "text" && !item.displayEquationId).map(paintSignature);
    const removed = frame.paint.filter(item => item.kind === "text" && item.displayEquationId === record.id);
    if (removed.length !== record.textPaintIds.length || removed.some(item => !record.textPaintIds.includes(item.name))) {
      throw new Error(`Visible KaTeX text-paint identity mismatch for ${record.id}.`);
    }
    if (removed.some(item => item.displayEquationId !== record.id)) throw new Error(`Formula fallback would remove non-formula text for ${record.id}.`);
    const first = frame.paint.findIndex(item => item === removed[0]);
    if (first < 0 || !removed.length) throw new Error(`No visible KaTeX text paint found for ${record.id}.`);
    const anchor = frame.paint[first];
    frame.paint = frame.paint.filter(item => !removed.includes(item));
    frame.paint.push({ kind: "image", name: `image:equation:${record.id}`, localSrc: record.file, source: record.file, alt: `公式：${record.tex}`, rect: record.rect, fit: "contain", generatedEquation: true, equationFallbackId: record.id, equationTeX: record.tex, zOrder: anchor.zOrder });
    frame.paint.sort((a, b) => (a.zOrder?.zIndex ?? 0) - (b.zOrder?.zIndex ?? 0) || (a.zOrder?.domOrder ?? 0) - (b.zOrder?.domOrder ?? 0) || a.name.localeCompare(b.name));
    const afterNormalText = frame.paint.filter(item => item.kind === "text" && !item.displayEquationId).map(paintSignature);
    if (JSON.stringify(beforeNormalText) !== JSON.stringify(afterNormalText)) throw new Error(`Normal text changed while replacing ${record.id}.`);
    frame.equations = [...(frame.equations || []), { id: record.id, file: record.file, tex: record.tex, rect: record.rect, rasterFallback: true, replacedTextPaintIds: record.textPaintIds }];
  }
  const fallbackRecords = layout.frames.flatMap(frame => (frame.equations || []).filter(equation => equation.rasterFallback));
  if (fallbackRecords.length !== expectedDisplays.length) throw new Error(`IR-fallback count drift: source/IR=${expectedDisplays.length}, fallbacks=${fallbackRecords.length}.`);
  assertUnique(fallbackRecords.map(record => record.id), "IR fallback id");
  for (const frame of layout.frames) {
    const frameFallbacks = (frame.equations || []).filter(equation => equation.rasterFallback);
    assertUnique(frameFallbacks.map(record => record.id), `IR fallback id on ${frame.id}`);
    if (frame.paint.some(item => item.kind === "text" && item.displayEquationId)) throw new Error(`Unreplaced display KaTeX text paint remains on ${frame.id}.`);
  }
  layout.source = { ...layout.source, equationAssets: assetsPath };
  layout.limitations = [...(layout.limitations || []), "Each declared complex display KaTeX equation is represented by one tightly bounded transparent local image. Its stable source identity and TeX remain in the IR for speaker notes; inline KaTeX and adjacent ordinary text remain native. No full-frame capture is used."];
  await fs.writeFile(outputPath, `${JSON.stringify(layout, null, 2)}\n`, { flag: "wx" });
  console.log(JSON.stringify({ output: outputPath, assets: assetsPath, equations: equationRecords.map(record => ({ id: record.id, frame: record.frameIndex, file: record.file, tex: record.tex })), counts: { sourceDisplays: browserDisplays.length, generatedAssets: equationRecords.length, irFallbacks: fallbackRecords.length }, cache: cacheCounts }, null, 2));
} finally {
  await browser.close();
}
