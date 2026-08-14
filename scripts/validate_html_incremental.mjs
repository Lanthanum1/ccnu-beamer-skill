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
  for (const frame of scan.frames) for (const image of frame.images) if (image.url && !assetsByURL.has(image.url)) assetsByURL.set(image.url, await localAsset(image.url));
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
    renderer: { playwright: playwrightEntry, executablePath: executablePath || null, viewport: "1280x720", deviceScaleFactor: 1 },
    sharedHash,
    frameCount: entries.length,
    fullRun: forceFull || oldManifest.sharedHash !== sharedHash,
    screenshotCache: { hits: entries.filter(entry => entry.reusable).length, misses: changed.length },
    brokenImages,
    requestFailures,
    frames: entries.map(entry => ({ id: entry.id, index: entry.index + 1, title: entry.title, hash: entry.hash, screenshot: `screenshots/${entry.screenshot}`, cacheHit: entry.reusable, images: entry.images.length })),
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
    report: cacheFiles.report,
    assetIndex: cacheFiles.assetIndex,
  };
} finally {
  await browser.close();
}
console.log(JSON.stringify(result));
