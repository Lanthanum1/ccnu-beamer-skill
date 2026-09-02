#!/usr/bin/env node
/**
 * Incremental, cache-aware HTML deck validation.
 *
 * It deliberately owns only the directory passed with --cache-dir.  The deck
 * itself and its assets are always treated as read-only inputs.
 */
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const usage = `usage: validate_html_incremental.mjs <deck.html> --cache-dir <directory> [--full] [--chrome <executable>] [--changed-frames id,id,...]`;
const VIEWPORTS = [
  { name: "1920x1080", width: 1920, height: 1080 },
  { name: "1280x720", width: 1280, height: 720 },
  { name: "375x667", width: 375, height: 667 },
  { name: "667x375", width: 667, height: 375 },
  { name: "896x414", width: 896, height: 414 },
];
const SCREENSHOT_VIEWPORT = { width: 1280, height: 720 };
const COMPOSITION_THRESHOLDS = {
  contentOccupancyX: 0.70,
  contentOccupancyY: 0.55,
  primaryVisualAxisFill: 0.80,
  primaryVisualInkAxisFill: 0.72,
  bodyFontPx: 20,
  sectionCenterOffsetY: 0.08,
  splitTextGutterPx: 48,
  compactTextOccupancyY: 0.22,
  compactSemanticOccupancyY: 0.30,
  textStackGapY: 0.12,
  semanticContainerFill: 0.80,
  cardTextFillY: 0.30,
  widePrimaryVisualAspect: 1.80,
  widePrimaryVisualShareX: 0.60,
};
const args = process.argv.slice(2);
const htmlArg = args.find(value => !value.startsWith("-"));
const option = name => {
  const index = args.indexOf(name);
  return index === -1 ? undefined : args[index + 1];
};
const cacheArg = option("--cache-dir");
if (!htmlArg || !cacheArg || args.includes("--help")) {
  console.error(usage);
  process.exit(args.includes("--help") ? 0 : 2);
}
if (args.some((value, index) => value.startsWith("--") && !["--cache-dir", "--chrome", "--changed-frames", "--full"].includes(value) && ![option("--cache-dir"), option("--chrome"), option("--changed-frames")].includes(value))) {
  throw new Error(usage);
}

const htmlPath = path.resolve(htmlArg);
const cacheDir = path.resolve(cacheArg);
const chromeArg = option("--chrome");
const forceFull = args.includes("--full");
const explicitChanged = new Set((option("--changed-frames") || "").split(",").map(value => value.trim()).filter(Boolean));
const sha256 = value => crypto.createHash("sha256").update(value).digest("hex");
const stableJSON = value => JSON.stringify(value, null, 2) + "\n";

if (!(await fs.stat(htmlPath).catch(() => null))?.isFile()) throw new Error(`HTML file not found: ${htmlPath}`);
// A cache must be explicitly separate from the input file and must not be a
// broad directory where a typo could make its generated files surprising.
if (cacheDir === path.dirname(htmlPath) || cacheDir === path.parse(cacheDir).root || cacheDir === process.cwd()) {
  throw new Error(`Refusing unsafe cache directory: ${cacheDir}. Choose a dedicated child directory such as .qa-cache.`);
}
if (htmlPath.startsWith(`${cacheDir}${path.sep}`)) throw new Error("Cache directory cannot contain the input HTML file");
await fs.mkdir(cacheDir, { recursive: true });
const cacheFiles = {
  manifest: path.join(cacheDir, "manifest.json"),
  report: path.join(cacheDir, "report.json"),
  assetIndex: path.join(cacheDir, "asset-index.json"),
  screenshots: path.join(cacheDir, "screenshots"),
};
await fs.mkdir(cacheFiles.screenshots, { recursive: true });

async function readJSON(filename, fallback) {
  try { return JSON.parse(await fs.readFile(filename, "utf8")); } catch { return fallback; }
}
async function writeJSON(filename, value) {
  const temporary = `${filename}.${process.pid}.tmp`;
  await fs.writeFile(temporary, stableJSON(value));
  await fs.rename(temporary, filename);
}
async function localAsset(url) {
  if (!url.startsWith("file:")) return { kind: /^https?:/i.test(url) ? "remote" : "other", url };
  try {
    const filename = fileURLToPath(url);
    const stat = await fs.stat(filename);
    if (!stat.isFile()) return { kind: "local", url, path: filename, missing: true };
    const bytes = await fs.readFile(filename);
    return { kind: "local", url, path: filename, bytes: stat.size, sha256: sha256(bytes) };
  } catch (error) {
    return { kind: "local", url, missing: true, error: error.code || String(error) };
  }
}

function overflowHidden(style) {
  return style?.overflowX === "hidden" && style?.overflowY === "hidden";
}

function overflowDelta(box) {
  return {
    dw: box.scrollWidth - box.clientWidth,
    dh: box.scrollHeight - box.clientHeight,
  };
}

function collectOverflowFailures(viewport, frames) {
  const failures = [];
  const onePxExceptions = [];
  for (const frame of frames) {
    const frameDelta = overflowDelta(frame.frame);
    const contentDelta = frame.content ? overflowDelta(frame.content) : { dw: Infinity, dh: Infinity };
    const frameHidden = overflowHidden(frame.frame);
    const contentHidden = !frame.content || overflowHidden(frame.content);
    const contentMatches = Boolean(frame.content) && contentDelta.dw === 0 && contentDelta.dh === 0;
    const frameAbs = Math.max(Math.abs(frameDelta.dw), Math.abs(frameDelta.dh));
    const onePxFrameOnly = frameAbs === 1
      && Math.max(frameDelta.dw, frameDelta.dh) === 1
      && contentMatches
      && !frame.descendantOverflow
      && !frame.katexOverflow
      && frameHidden
      && contentHidden;
    const failed = !frameHidden
      || !contentHidden
      || !frame.content
      || frameDelta.dw > 1
      || frameDelta.dh > 1
      || contentDelta.dw > 0
      || contentDelta.dh > 0
      || frame.descendantOverflow
      || frame.katexOverflow
      || (Math.max(frameDelta.dw, frameDelta.dh) > 0 && !onePxFrameOnly);
    const record = {
      viewport: viewport.name,
      id: frame.id,
      index: frame.index,
      frame: frame.frame,
      content: frame.content,
      descendantOverflow: frame.descendantOverflow,
      katexOverflow: frame.katexOverflow,
      reason: !frame.content ? "missing-frame-content"
        : !frameHidden || !contentHidden ? "overflow-not-hidden"
          : frame.descendantOverflow ? "descendant-crosses-frame"
            : frame.katexOverflow ? "katex-glyph-overflow"
              : contentDelta.dw > 0 || contentDelta.dh > 0 ? "frame-content-scroll"
                : "frame-scroll",
    };
    if (onePxFrameOnly) onePxExceptions.push(record);
    else if (failed) failures.push(record);
  }
  return { failures, onePxExceptions };
}

function collectCompositionFailures(entries) {
  return entries.flatMap(entry => entry.failures.map(failure => ({
    id: entry.id,
    index: entry.index,
    kind: entry.kind,
    ...failure,
  })));
}

const oldManifest = await readJSON(cacheFiles.manifest, { version: 1, frames: {} });
const require = createRequire(import.meta.url);
const moduleRoots = [
  process.env.CODEX_NODE_MODULES,
  path.join(os.homedir(), ".cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules"),
  path.resolve("node_modules"),
].filter(Boolean);
const playwrightEntry = require.resolve("playwright", { paths: moduleRoots });
const playwright = await import(pathToFileURL(playwrightEntry));
const chromium = playwright.chromium || playwright.default?.chromium;
if (!chromium) throw new Error(`Unable to load Chromium from ${playwrightEntry}`);
const sharpEntry = require.resolve("sharp", { paths: moduleRoots });
const sharpModule = await import(pathToFileURL(sharpEntry));
const sharp = sharpModule.default || sharpModule;

async function analyzeImageInk(url) {
  if (!url?.startsWith("file:")) return null;
  try {
    const filename = fileURLToPath(url);
    const { data, info } = await sharp(filename).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const channels = info.channels;
    let left = info.width; let top = info.height; let right = -1; let bottom = -1; let pixels = 0;
    for (let y = 0; y < info.height; y += 1) for (let x = 0; x < info.width; x += 1) {
      const offset = (y * info.width + x) * channels;
      const red = data[offset]; const green = data[offset + 1]; const blue = data[offset + 2]; const alpha = channels >= 4 ? data[offset + 3] : 255;
      // Transparent and near-white pixels are treated as empty canvas. This
      // catches diagrams exported with large white gutters without treating
      // a photograph's ordinary light regions as a crop instruction.
      if (alpha <= 8 || (red >= 248 && green >= 248 && blue >= 248)) continue;
      pixels += 1;
      left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x); bottom = Math.max(bottom, y);
    }
    if (right < left || bottom < top) return null;
    const width = right - left + 1; const height = bottom - top + 1;
    return {
      left: left / info.width, top: top / info.height, right: (right + 1) / info.width, bottom: (bottom + 1) / info.height,
      width: width / info.width, height: height / info.height, area: pixels / (info.width * info.height),
    };
  } catch {
    return null;
  }
}
const executablePath = chromeArg || (process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : undefined);

const requestFailures = [];
const browser = await chromium.launch({ headless: true, executablePath });
let result;
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  await page.emulateMedia({ media: "screen", colorScheme: "light", reducedMotion: "reduce" });
  page.on("requestfailed", request => requestFailures.push({ url: request.url(), failure: request.failure()?.errorText || "failed" }));
  await page.goto(pathToFileURL(htmlPath).href, { waitUntil: "load" });
  await page.evaluate(async () => {
    const deadline = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
    await Promise.race([document.fonts?.ready || Promise.resolve(), deadline(5000)]);
    await Promise.race([Promise.all([...document.querySelectorAll(".frame img")].map(async image => {
      if (!image.complete) await new Promise(resolve => image.addEventListener("load", resolve, { once: true }) || image.addEventListener("error", resolve, { once: true }));
      if (image.complete && image.naturalWidth) { try { await image.decode(); } catch {} }
    })), deadline(10000)]);
    if (window.__deckReady && typeof window.__deckReady.then === "function") await Promise.race([window.__deckReady, deadline(10000)]);
  });
  const imageURLs = await page.evaluate(() => [...new Set([...document.querySelectorAll(".frame img")].map(image => image.currentSrc || image.src).filter(Boolean))]);
  const imageInkByURL = Object.fromEntries((await Promise.all(imageURLs.map(async url => [url, await analyzeImageInk(url)]))).filter(([, ink]) => ink));

  const measureOverflow = () => page.evaluate(() => {
    const box = element => ({
      clientWidth: element.clientWidth,
      clientHeight: element.clientHeight,
      scrollWidth: element.scrollWidth,
      scrollHeight: element.scrollHeight,
      overflowX: getComputedStyle(element).overflowX,
      overflowY: getComputedStyle(element).overflowY,
    });
    const visible = element => {
      const style = getComputedStyle(element);
      return style.display !== "none" && style.visibility !== "hidden" && Number.parseFloat(style.opacity || "1") > 0;
    };
    const ignoreDescendant = element => Boolean(element.closest("annotation,.katex-mathml,.speaker-notes,.image-fallback"));
    return [...document.querySelectorAll(".frame")].map((frame, index) => {
      const content = frame.querySelector(".frame-content, main, .beamer-content");
      const frameRect = frame.getBoundingClientRect();
      const descendants = [...frame.querySelectorAll("*")].filter(element => visible(element) && !ignoreDescendant(element));
      const descendantOverflow = descendants.some(element => {
        const rect = element.getBoundingClientRect();
        return rect.width > 0.5 && rect.height > 0.5
          && (rect.left < frameRect.left - 1
            || rect.right > frameRect.right + 1
            || rect.top < frameRect.top - 1
            || rect.bottom > frameRect.bottom + 1);
      });
      const katexOverflow = [...frame.querySelectorAll(".katex, .katex-html, .katex-display")].some(element => {
        if (!visible(element)) return false;
        return element.scrollWidth > element.clientWidth + 1 || element.scrollHeight > element.clientHeight + 1;
      });
      return {
        id: frame.id || frame.getAttribute("data-frame-id") || `frame-${index + 1}`,
        index: index + 1,
        frame: box(frame),
        content: content ? box(content) : null,
        descendantOverflow,
        katexOverflow,
     };
   });
 });

  const measureComposition = (thresholds, imageInk) => page.evaluate(({ thresholds, imageInk }) => {
    const round = value => Math.round(value * 100) / 100;
    const rect = element => {
      const box = element.getBoundingClientRect();
      return { left: round(box.left), top: round(box.top), right: round(box.right), bottom: round(box.bottom), width: round(box.width), height: round(box.height) };
    };
    const visible = element => {
      const style = getComputedStyle(element);
      const box = element.getBoundingClientRect();
      return style.display !== "none" && style.visibility !== "hidden" && Number.parseFloat(style.opacity || "1") > 0 && box.width > 1 && box.height > 1;
    };
    const intersect = (a, b) => {
      const width = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
      const height = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
      return { width, height, area: width * height };
    };
    const contains = (outer, inner) => outer.left <= inner.left + 1 && outer.right >= inner.right - 1 && outer.top <= inner.top + 1 && outer.bottom >= inner.bottom - 1;
    const selector = "article,aside,figure,table,ul,ol,pre,blockquote,.card,.callout,.stats,.stat,.code-box,.step-stack,.constraint-map,.decision,.formula-flow,.big-method,.equation,.math,.body-copy,.bullet-list,[data-composition-owner]";
    const allowedOverlap = element => Boolean(element.closest("[data-allow-overlap],[data-overlay],.overlay,.background,.background-image,[aria-hidden='true']"));
    const exceptionalKind = kind => ["title", "section", "closing", "references"].includes(kind);
    const declaredNarrow = frame => Boolean(frame.matches("[data-composition='narrow'],.layout-narrow") || frame.querySelector("[data-composition='narrow'],.layout-narrow"));
    const label = (element, position) => element.id || element.getAttribute("data-composition-owner") || element.className?.toString().trim().split(/\s+/)[0] || `${element.tagName.toLowerCase()}-${position + 1}`;
    const union = boxes => ({
      left: Math.min(...boxes.map(box => box.left)), top: Math.min(...boxes.map(box => box.top)),
      right: Math.max(...boxes.map(box => box.right)), bottom: Math.max(...boxes.map(box => box.bottom)),
    });
    const rangeRect = element => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const boxes = [...range.getClientRects()].filter(box => box.width > 1 && box.height > 1);
      if (!boxes.length) return rect(element);
      return {
        left: round(Math.min(...boxes.map(box => box.left))),
        top: round(Math.min(...boxes.map(box => box.top))),
        right: round(Math.max(...boxes.map(box => box.right))),
        bottom: round(Math.max(...boxes.map(box => box.bottom))),
        width: round(Math.max(...boxes.map(box => box.right)) - Math.min(...boxes.map(box => box.left))),
        height: round(Math.max(...boxes.map(box => box.bottom)) - Math.min(...boxes.map(box => box.top))),
      };
    };
    const paintedVisualRect = element => {
      const elementRect = rect(element);
      if (!(element instanceof HTMLImageElement) || !element.naturalWidth || !element.naturalHeight) return { rect: elementRect, ink: null };
      const fit = getComputedStyle(element).objectFit;
      const scale = fit === "cover"
        ? Math.max(elementRect.width / element.naturalWidth, elementRect.height / element.naturalHeight)
        : fit === "contain" ? Math.min(elementRect.width / element.naturalWidth, elementRect.height / element.naturalHeight) : null;
      if (!scale) return { rect: elementRect, ink: null };
      const width = element.naturalWidth * scale;
      const height = element.naturalHeight * scale;
      const left = elementRect.left + (elementRect.width - width) / 2;
      const top = elementRect.top + (elementRect.height - height) / 2;
      const imageRect = { left: round(Math.max(elementRect.left, left)), top: round(Math.max(elementRect.top, top)), right: round(Math.min(elementRect.right, left + width)), bottom: round(Math.min(elementRect.bottom, top + height)) };
      imageRect.width = round(Math.max(0, imageRect.right - imageRect.left)); imageRect.height = round(Math.max(0, imageRect.bottom - imageRect.top));
      const sourceInk = imageInk[element.currentSrc || element.src];
      if (!sourceInk) return { rect: imageRect, ink: null };
      const inkRect = {
        left: round(Math.max(elementRect.left, left + sourceInk.left * width)),
        top: round(Math.max(elementRect.top, top + sourceInk.top * height)),
        right: round(Math.min(elementRect.right, left + sourceInk.right * width)),
        bottom: round(Math.min(elementRect.bottom, top + sourceInk.bottom * height)),
      };
      inkRect.width = round(Math.max(0, inkRect.right - inkRect.left)); inkRect.height = round(Math.max(0, inkRect.bottom - inkRect.top));
      return { rect: inkRect, ink: sourceInk, imageRect };
    };
    return [...document.querySelectorAll(".frame")].map((frame, index) => {
      const id = frame.id || frame.getAttribute("data-frame-id") || `frame-${index + 1}`;
      const kind = frame.dataset.frameKind
        || (frame.classList.contains("title-frame") ? "title"
          : frame.classList.contains("section-frame") ? "section"
            : frame.classList.contains("closing-frame") ? "closing"
              : frame.classList.contains("reference-frame") ? "references" : null);
      const content = frame.querySelector(".frame-content, main, .beamer-content");
      const failures = [];
      if (!content) return { id, index: index + 1, kind, failures: exceptionalKind(kind) ? [] : [{ reason: "missing-frame-content" }] };
      const contentRect = rect(content);
      const candidates = [...content.querySelectorAll(selector)].filter(visible).filter(element => !allowedOverlap(element));
      const owners = candidates.filter(element => !candidates.some(candidate => candidate !== element && candidate.contains(element)));
      const fallbackOwners = owners.length ? owners : [...content.children].filter(visible).filter(element => !allowedOverlap(element));
      const ownerRecords = fallbackOwners.map((element, position) => ({ element, label: label(element, position), rect: rect(element) }));
      const ownerBounds = ownerRecords.length ? union(ownerRecords.map(record => record.rect)) : null;
      const occupancy = ownerBounds ? {
        x: round(Math.min(contentRect.width, Math.max(0, ownerBounds.right - ownerBounds.left)) / Math.max(1, contentRect.width)),
        y: round(Math.min(contentRect.height, Math.max(0, ownerBounds.bottom - ownerBounds.top)) / Math.max(1, contentRect.height)),
        bounds: ownerBounds,
      } : { x: 0, y: 0, bounds: null };
      const visualCenterOffsetY = ownerBounds
        ? round((((ownerBounds.top + ownerBounds.bottom) / 2) - ((contentRect.top + contentRect.bottom) / 2)) / Math.max(1, contentRect.height))
        : null;
      if (kind === "section" && visualCenterOffsetY !== null && Math.abs(visualCenterOffsetY) > thresholds.sectionCenterOffsetY) {
        failures.push({ reason: "section-visual-center-offset", offsetY: visualCenterOffsetY, requiredAbsoluteMax: thresholds.sectionCenterOffsetY });
      }
      const splitCopy = frame.querySelector(".layout-preset-split > .layout-split-copy");
      let splitTextGutter = null;
      if (splitCopy && visible(splitCopy)) {
        const copyRect = rect(splitCopy);
        const lineRects = [...splitCopy.querySelectorAll("p,li,h1,h2,h3,strong,small,td,th,.body-copy")]
          .filter(visible)
          .filter(element => element.textContent.trim())
          .flatMap(element => {
            const range = document.createRange();
            range.selectNodeContents(element);
            return [...range.getClientRects()].filter(box => box.width > 1 && box.height > 1).map(box => ({ right: box.right }));
          });
        if (lineRects.length) {
          splitTextGutter = round(copyRect.right - Math.max(...lineRects.map(box => box.right)));
          if (splitTextGutter < thresholds.splitTextGutterPx) {
            failures.push({ reason: "split-text-safety-gutter", gutterPx: splitTextGutter, requiredPx: thresholds.splitTextGutterPx });
          }
        }
      }
      const narrow = declaredNarrow(frame);
      const componentsRoot = frame.querySelector(".components");
      const compactTextStack = Boolean(componentsRoot?.classList.contains("layout-preset-stacked") && !componentsRoot.querySelector("img,video,canvas,svg,table,.stats,.card-grid,.decision,.step-stack"));
      const compactSemanticStack = Boolean(componentsRoot?.classList.contains("layout-preset-stacked") && !componentsRoot.querySelector("img,video,canvas,svg,table,.stats,.decision,.step-stack"));
      const requiredOccupancyY = compactTextStack
        ? thresholds.compactTextOccupancyY
        : compactSemanticStack ? thresholds.compactSemanticOccupancyY : thresholds.contentOccupancyY;
      if (!exceptionalKind(kind) && !narrow && (occupancy.x < thresholds.contentOccupancyX || occupancy.y < requiredOccupancyY)) {
        failures.push({ reason: "content-underoccupied", occupancy, required: { x: thresholds.contentOccupancyX, y: requiredOccupancyY }, compactTextStack });
      }
      let textStackGap = null;
      if (componentsRoot && !componentsRoot.querySelector("img,video,canvas,svg,table")) {
        const textComponents = [...componentsRoot.children]
          .filter(visible)
          .filter(element => element.matches("p,ul,ol,.body-copy,.item-list,.enum-list"))
          .map(element => {
            const range = document.createRange();
            range.selectNodeContents(element);
            const painted = [...range.getClientRects()].filter(box => box.width > 1 && box.height > 1);
            const paintedRect = painted.length ? {
              left: round(Math.min(...painted.map(box => box.left))),
              top: round(Math.min(...painted.map(box => box.top))),
              right: round(Math.max(...painted.map(box => box.right))),
              bottom: round(Math.max(...painted.map(box => box.bottom))),
            } : rect(element);
            paintedRect.width = round(paintedRect.right - paintedRect.left);
            paintedRect.height = round(paintedRect.bottom - paintedRect.top);
            return { label: label(element, 0), rect: paintedRect };
          })
          .sort((a, b) => a.rect.top - b.rect.top);
        if (textComponents.length >= 2) {
          const gaps = textComponents.slice(1).map((item, position) => ({
            from: textComponents[position].label,
            to: item.label,
            px: round(Math.max(0, item.rect.top - textComponents[position].rect.bottom)),
          }));
          const largest = gaps.sort((a, b) => b.px - a.px)[0];
          textStackGap = { ...largest, normalized: round(largest.px / Math.max(1, contentRect.height)) };
          if (textStackGap.normalized > thresholds.textStackGapY) {
            failures.push({ reason: "fragmented-text-stack", gap: textStackGap, requiredNormalizedMax: thresholds.textStackGapY });
          }
        }
      }
      const semanticContainerUse = [];
      for (const wrapper of [...frame.querySelectorAll(".table-wrap")].filter(visible)) {
        const table = wrapper.querySelector("table");
        if (!table || !visible(table)) continue;
        const outer = rect(wrapper); const inner = rect(table);
        const fillY = round(inner.height / Math.max(1, outer.height));
        semanticContainerUse.push({ type: "table-wrap", fillY, outer, inner });
        if (fillY < thresholds.semanticContainerFill) failures.push({ reason: "semantic-container-underfilled", type: "table-wrap", fillY, required: thresholds.semanticContainerFill });
      }
      for (const decision of [...frame.querySelectorAll(".decision")].filter(visible)) {
        const columns = [...decision.children].filter(visible).map(rect);
        if (!columns.length) continue;
        const outer = rect(decision); const inner = union(columns);
        const fillX = round((inner.right - inner.left) / Math.max(1, outer.width));
        semanticContainerUse.push({ type: "decision", fillX, outer, inner });
        if (fillX < thresholds.semanticContainerFill) failures.push({ reason: "semantic-container-underfilled", type: "decision", fillX, required: thresholds.semanticContainerFill });
      }
      for (const card of [...frame.querySelectorAll(".card")].filter(visible)) {
        const outer = rect(card);
        if (outer.height < 160) continue;
        const painted = [...card.querySelectorAll("h1,h2,h3,strong,p,li")].filter(visible).filter(element => element.textContent.trim()).map(rangeRect);
        if (!painted.length) continue;
        const inner = union(painted);
        const fillY = round((inner.bottom - inner.top) / Math.max(1, outer.height));
        semanticContainerUse.push({ type: "card", fillY, outer, inner });
        if (fillY < thresholds.cardTextFillY) failures.push({ reason: "semantic-container-underfilled", type: "card", fillY, required: thresholds.cardTextFillY });
      }
      const allVisuals = [...frame.querySelectorAll("img,video,canvas,svg")].filter(visible).filter(element => !element.closest("footer,.footline,.slide-rail,#rail,#slide-rail,.beamer-nav"));
      const declaredPrimaryVisuals = allVisuals.filter(element => element.matches("[data-visual-role='primary']") || element.closest("[data-image-role='primary'],.image-role-primary,[data-visual-role='primary']"));
      const primaryVisuals = declaredPrimaryVisuals.length ? declaredPrimaryVisuals : allVisuals;
      const visualRecords = primaryVisuals.map((element, position) => {
        const painted = paintedVisualRect(element);
        const visualRect = painted.rect;
        const owner = element.closest("figure,.image-panel,[data-visual-region]") || content;
        const ownerRect = rect(owner);
        const fillX = round(visualRect.width / Math.max(1, ownerRect.width));
        const fillY = round(visualRect.height / Math.max(1, ownerRect.height));
        const naturalAspect = element instanceof HTMLImageElement && element.naturalHeight ? round(element.naturalWidth / element.naturalHeight) : null;
        const inkAspect = painted.ink?.height ? round((element.naturalWidth * painted.ink.width) / (element.naturalHeight * painted.ink.height)) : null;
        return { element, label: label(element, position), rect: visualRect, imageRect: painted.imageRect || visualRect, region: owner === content ? "content" : label(owner, position), fillX, fillY, axisFill: round(Math.max(fillX, fillY)), naturalAspect, inkAspect, inkBounds: painted.ink };
      });
      if (!exceptionalKind(kind)) for (const visual of visualRecords) {
        const requiredAxisFill = visual.inkBounds ? thresholds.primaryVisualInkAxisFill : thresholds.primaryVisualAxisFill;
        if (visual.axisFill < requiredAxisFill) failures.push({ reason: visual.inkBounds ? "primary-visual-ink-underused" : "primary-visual-underused", visual: { label: visual.label, region: visual.region, fillX: visual.fillX, fillY: visual.fillY, axisFill: visual.axisFill, inkBounds: visual.inkBounds }, requiredAxisFill });
        const splitVisuals = visual.element.closest(".layout-split-visuals");
        const splitRoot = splitVisuals?.closest(".layout-preset-split");
        if (splitRoot && (visual.inkAspect || visual.naturalAspect) >= thresholds.widePrimaryVisualAspect) {
          const shareX = round(rect(splitVisuals).width / Math.max(1, rect(splitRoot).width));
          if (shareX < thresholds.widePrimaryVisualShareX) failures.push({ reason: "wide-primary-visual-underallocated", visual: visual.label, naturalAspect: visual.naturalAspect, inkAspect: visual.inkAspect, shareX, requiredShareX: thresholds.widePrimaryVisualShareX });
        }
      }
      for (const figure of [...frame.querySelectorAll("figure,.image-panel")].filter(visible)) {
        const image = figure.querySelector("img,video,canvas,svg");
        if (!image || !visible(image) || figure.matches("[data-caption-optional],.decorative")) continue;
        const caption = figure.querySelector("figcaption,.caption,[data-caption]");
        if (!caption || !visible(caption)) {
          failures.push({ reason: "image-caption-missing", figure: label(figure, 0) });
        } else if (!allowedOverlap(caption) && intersect(rect(image), rect(caption)).area > 4) {
          failures.push({ reason: "image-caption-overlap", figure: label(figure, 0), image: rect(image), caption: rect(caption) });
        }
      }
      const formulae = [...frame.querySelectorAll(".equation,.math,.katex,[data-expr]")].filter(visible).filter(element => !element.parentElement?.closest(".equation,.math,.katex,[data-expr]"));
      for (const formula of formulae) for (const visual of visualRecords) {
        if (formula.contains(visual.element) || visual.element.contains(formula) || allowedOverlap(formula) || allowedOverlap(visual.element)) continue;
        const collision = intersect(rect(formula), visual.rect);
        if (collision.area > 4) failures.push({ reason: "formula-visual-collision", formula: label(formula, 0), visual: visual.label, overlap: collision });
      }
      for (let left = 0; left < ownerRecords.length; left += 1) for (let right = left + 1; right < ownerRecords.length; right += 1) {
        const a = ownerRecords[left]; const b = ownerRecords[right];
        const collision = intersect(a.rect, b.rect);
        if (collision.area <= 16) continue;
        if (contains(a.rect, b.rect) || contains(b.rect, a.rect)) failures.push({ reason: "unintended-containment", owners: [a.label, b.label], overlap: collision });
        else failures.push({ reason: "unintended-overlap", owners: [a.label, b.label], overlap: collision });
      }
      const frameRect = rect(frame);
      const chrome = [...document.querySelectorAll("footer,.footline,.slide-rail,#rail,#slide-rail")].filter(visible).filter(element => !content.contains(element)).map(element => {
        const chromeRect = rect(element);
        // Fixed rails are measured in the current viewport, while most frames
        // are below it.  Project their viewport-relative vertical bounds onto
        // each frame before checking an off-screen frame for intrusion.
        if (getComputedStyle(element).position === "fixed" && !element.matches("footer,.footline")) {
          chromeRect.top = round(frameRect.top + chromeRect.top);
          chromeRect.bottom = round(frameRect.top + chromeRect.bottom);
        }
        return { element, label: element.matches("footer,.footline") ? "footer" : "rail", rect: chromeRect };
      });
      for (const owner of ownerRecords) for (const item of chrome) {
        const collision = intersect(owner.rect, item.rect);
        if (collision.area > 4) failures.push({ reason: `${item.label}-intrusion`, owner: owner.label, overlap: collision });
      }
      const bodyText = [...content.querySelectorAll("p,li,td,th,.body-copy,.bullet-list")].filter(visible).filter(element => element.textContent.trim()).filter(element => !element.closest(".caption,figcaption,.cite-strip,.references"));
      const bodyFonts = bodyText.map(element => ({ element: label(element, 0), px: round(Number.parseFloat(getComputedStyle(element).fontSize)) }));
      if (!exceptionalKind(kind)) for (const text of bodyFonts) if (text.px < thresholds.bodyFontPx) failures.push({ reason: "body-font-too-small", element: text.element, px: text.px, requiredPx: thresholds.bodyFontPx });
      return {
        id, index: index + 1, kind, narrow, compactTextStack, compactSemanticStack, content: contentRect, occupancy, visualCenterOffsetY, splitTextGutter, textStackGap, semanticContainerUse,
        primaryVisuals: visualRecords.map(({ element, ...visual }) => visual), bodyFonts,
        failures,
      };
    });
  }, { thresholds, imageInk });

  const overflowFailures = [];
  const overflowExceptions = [];
  let compositionEntries = [];
  for (const viewport of VIEWPORTS) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.evaluate(async () => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    const measured = collectOverflowFailures(viewport, await measureOverflow());
  overflowFailures.push(...measured.failures);
  overflowExceptions.push(...measured.onePxExceptions);
   if (viewport.name === "1280x720") compositionEntries = await measureComposition(COMPOSITION_THRESHOLDS, imageInkByURL);
 }
  const compositionFailures = collectCompositionFailures(compositionEntries);
  await page.setViewportSize(SCREENSHOT_VIEWPORT);

  const scan = await page.evaluate(() => {
    const normalise = text => text.replace(/\s+/g, " ").trim();
    const frames = [...document.querySelectorAll(".frame")];
    const main = document.querySelector("#deck") || document.body;
    const shell = main.cloneNode(true);
    shell.querySelectorAll(".frame").forEach(frame => frame.remove());
    shell.querySelectorAll(".slide-rail,#rail,.thumbnail-drawer,.beamer-nav").forEach(node => node.remove());
    const railSignature = [...document.querySelectorAll(".frame")].map(frame => ({
      section: frame.classList.contains("section-frame"),
    }));
    const shared = [document.head.outerHTML, shell.outerHTML, JSON.stringify(railSignature)].join("\n");
    return {
      title: document.title,
      shared,
      frames: frames.map((frame, index) => {
        const id = frame.id || frame.getAttribute("data-frame-id") || `frame-${index + 1}`;
        const rect = frame.getBoundingClientRect();
        const images = [...frame.querySelectorAll("img")].map(image => ({
          url: image.currentSrc || image.src || "",
          source: image.getAttribute("src") || "",
          alt: image.alt || "",
          complete: image.complete,
          naturalWidth: image.naturalWidth,
          naturalHeight: image.naturalHeight,
          renderedWidth: Math.round(image.getBoundingClientRect().width * 100) / 100,
          renderedHeight: Math.round(image.getBoundingClientRect().height * 100) / 100,
        }));
        return { id, index, html: frame.outerHTML, title: normalise(frame.querySelector(".frame-title,.headline,h1,h2")?.textContent || ""), width: rect.width, height: rect.height, images };
      }),
    };
  });
  if (!scan.frames.length) throw new Error("No .frame elements found in the HTML deck");
  const sharedHash = sha256(scan.shared);
  const assetsByURL = new Map();
  for (const frame of scan.frames) for (const image of frame.images) if (image.url && !assetsByURL.has(image.url)) {
    assetsByURL.set(image.url, { ...(await localAsset(image.url)), inkBounds: imageInkByURL[image.url] || null });
  }
  const assetIndex = {};
  for (const frame of scan.frames) for (const image of frame.images) {
    if (!image.url) continue;
    const entry = assetIndex[image.url] ||= { ...assetsByURL.get(image.url), references: [] };
    entry.references.push({ frame: frame.id, index: frame.index + 1, source: image.source, alt: image.alt, naturalWidth: image.naturalWidth, naturalHeight: image.naturalHeight, renderedWidth: image.renderedWidth, renderedHeight: image.renderedHeight });
  }
  const changed = [];
  const entries = [];
  for (const frame of scan.frames) {
    const frameAssets = frame.images.map(image => assetsByURL.get(image.url) || { url: image.url });
    const frameHash = sha256(stableJSON({
      sharedHash,
      html: frame.html,
      assets: frameAssets.map(asset => ({
        identity: asset.sha256 || asset.url,
        bytes: asset.bytes,
        missing: asset.missing,
      })),
    }));
    const previous = oldManifest.frames?.[frame.id];
    const screenshotFile = previous?.screenshot && path.join(cacheFiles.screenshots, previous.screenshot);
    const reusable = !forceFull && !explicitChanged.has(frame.id) && oldManifest.sharedHash === sharedHash && previous?.hash === frameHash && screenshotFile && (await fs.stat(screenshotFile).catch(() => null))?.isFile();
    if (!reusable) changed.push(frame);
    entries.push({ ...frame, hash: frameHash, reusable, screenshot: previous?.screenshot });
  }
  const duplicateIDs = entries.filter((entry, index) => entries.findIndex(candidate => candidate.id === entry.id) !== index).map(entry => entry.id);
  if (duplicateIDs.length) throw new Error(`Frame ids must be unique: ${[...new Set(duplicateIDs)].join(", ")}`);
  for (const entry of entries.filter(item => !item.reusable)) {
    const file = `${entry.hash}.png`;
    await page.locator(".frame").nth(entry.index).screenshot({ path: path.join(cacheFiles.screenshots, file) });
    entry.screenshot = file;
  }
  const brokenImages = Object.entries(assetIndex).flatMap(([url, asset]) => asset.references.filter(reference => !reference.naturalWidth || !reference.naturalHeight).map(reference => ({ url, ...reference })));
  const newManifest = {
    version: 1,
    generatedAt: new Date().toISOString(),
    html: htmlPath,
    sharedHash,
    frames: Object.fromEntries(entries.map(entry => [entry.id, { index: entry.index, title: entry.title, hash: entry.hash, screenshot: entry.screenshot }])),
  };
  const report = {
    version: 1,
    generatedAt: newManifest.generatedAt,
    html: htmlPath,
    cacheDir,
    renderer: { playwright: playwrightEntry, executablePath: executablePath || null, viewport: "1280x720", deviceScaleFactor: 1, overflowViewports: VIEWPORTS.map(viewport => viewport.name) },
    sharedHash,
    frameCount: entries.length,
    fullRun: forceFull || oldManifest.sharedHash !== sharedHash,
    screenshotCache: { hits: entries.filter(entry => entry.reusable).length, misses: changed.length },
    brokenImages,
    requestFailures,
    overflow: {
      viewports: VIEWPORTS.map(viewport => viewport.name),
      failureCount: overflowFailures.length,
      failures: overflowFailures,
      onePxExceptions: overflowExceptions,
    },
    composition: {
      viewport: "1280x720",
      thresholds: COMPOSITION_THRESHOLDS,
      failureCount: compositionFailures.length,
      failures: compositionFailures,
      frames: compositionEntries,
    },
    frames: entries.map((entry, position) => {
      const composition = compositionEntries[position];
      return {
        id: entry.id,
        index: entry.index + 1,
        title: entry.title,
        hash: entry.hash,
        screenshot: `screenshots/${entry.screenshot}`,
        cacheHit: entry.reusable,
        images: entry.images.length,
        overflowFailed: overflowFailures.some(item => item.id === entry.id),
        compositionFailed: composition?.failures.length > 0,
        ...(composition ? { contentOccupancy: composition.occupancy, primaryVisuals: composition.primaryVisuals, bodyFonts: composition.bodyFonts } : {}),
      };
    }),
  };
  await writeJSON(cacheFiles.manifest, newManifest);
  await writeJSON(cacheFiles.assetIndex, { version: 1, generatedAt: report.generatedAt, html: htmlPath, assets: assetIndex });
  await writeJSON(cacheFiles.report, report);
  const changedFrameIds = entries.filter(entry => !entry.reusable).map(entry => entry.id);
  result = {
    html: htmlPath,
    cacheDir,
    frames: report.frameCount,
    screenshots: report.screenshotCache,
    changedFrameCount: changedFrameIds.length,
    ...(changedFrameIds.length <= 10 ? { changedFrames: changedFrameIds } : {}),
    fullRun: report.fullRun,
    brokenImages: brokenImages.length,
    requestFailures: requestFailures.length,
    compositionFailures: compositionFailures.length,
    overflowFailures: overflowFailures.length,
    report: cacheFiles.report,
    assetIndex: cacheFiles.assetIndex,
  };
} finally {
  await browser.close();
}
console.log(JSON.stringify(result));
if (result?.overflowFailures || result?.compositionFailures) process.exitCode = 1;
