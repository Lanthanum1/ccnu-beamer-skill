#!/usr/bin/env node
/**
 * Safe, opt-in frame cache for the measured HTML -> editable PPTX paint IR.
 *
 * The cache never invents geometry: a hit copies a previously extracted full
 * frame record verbatim.  Any uncertainty (remote resource, changed global
 * DOM/CSS/script/font/runtime/order, missing cache file) invalidates all
 * frames.  The output manifest and its model-facing slices are always new.
 */
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";

const args = process.argv.slice(2);
const positional = [];
let cacheDir; let artifactsDir; let chrome; let forceFull = false;
for (let index = 0; index < args.length; index += 1) {
  const arg = args[index];
  if (arg === "--cache-dir") { cacheDir = args[++index]; continue; }
  if (arg === "--artifacts-dir") { artifactsDir = args[++index]; continue; }
  if (arg === "--chrome") { chrome = args[++index]; continue; }
  if (arg === "--full") { forceFull = true; continue; }
  positional.push(arg);
}
const [htmlArg, outputArg] = positional;
if (!htmlArg || !outputArg || !cacheDir) {
  console.error("usage: extract_html_pptx_layout_incremental.mjs <deck.html> <new-full-layout.json> --cache-dir <dir> [--artifacts-dir <new-dir>] [--full] [--chrome <executable>]");
  process.exit(2);
}
if (!cacheDir || !args.includes("--cache-dir")) throw new Error("--cache-dir is required.");
const htmlPath = path.resolve(htmlArg);
const outputPath = path.resolve(outputArg);
const cachePath = path.resolve(cacheDir);
const artifactPath = path.resolve(artifactsDir || `${outputPath}.artifacts`);
await fs.access(htmlPath);
for (const target of [outputPath, artifactPath]) {
  try { await fs.access(target); throw new Error(`Refusing to overwrite existing output: ${target}`); }
  catch (error) { if (error?.code !== "ENOENT") throw error; }
}

const sha256 = value => crypto.createHash("sha256").update(value).digest("hex");
const hashFile = async file => sha256(await fs.readFile(file));
const exists = async file => fs.access(file).then(() => true, () => false);
const run = (script, scriptArgs) => new Promise((resolve, reject) => {
  const child = spawn(process.execPath, [script, ...scriptArgs], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = ""; let stderr = "";
  child.stdout.on("data", chunk => { stdout += chunk; });
  child.stderr.on("data", chunk => { stderr += chunk; });
  child.on("error", reject);
  child.on("close", code => code === 0 ? resolve(stdout) : reject(new Error(`${path.basename(script)} exited ${code}: ${stderr || stdout}`)));
});
const writeNewJson = async (file, value) => {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, `${JSON.stringify(value, null, 2)}\n`, { flag: "wx" });
};
const replaceCacheJson = async (file, value) => {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { flag: "wx" });
  await fs.rename(temporary, file);
};
const safeName = id => id.replace(/[^A-Za-z0-9._-]+/g, "_");

// Hash every local dependency that can affect all frames. Remote inputs are
// intentionally uncacheable: their content cannot be proven stable offline.
const dependencyFingerprint = async () => {
  const html = await fs.readFile(htmlPath, "utf8");
  const base = path.dirname(htmlPath);
  // Do not follow ordinary citation anchors. Only loaded document resources
  // influence paint; remote resources are fetched and content-hashed so their
  // byte changes invalidate safely rather than disabling the cache forever.
  const urls = [...html.matchAll(/<(?:link|script|img|source|video|audio)\b[^>]*?(?:src|href)\s*=\s*["']([^"']+)["'][^>]*>/gi)].map(match => match[1])
    .concat([...html.matchAll(/<(?:source|img)\b[^>]*?srcset\s*=\s*["']([^"']+)["'][^>]*>/gi)].flatMap(match => match[1].split(",").map(item => item.trim().split(/\s+/)[0])));
  const local = new Set();
  const remote = new Set();
  const remoteUrls = new Set();
  let uncertainRemote = false;
  const visit = async (relative, parent = pathToFileURL(htmlPath).href) => {
    if (!relative || relative.startsWith("#") || /^(data:|blob:)/i.test(relative)) return;
    let resolved;
    try { resolved = new URL(relative, parent); } catch { uncertainRemote = true; return; }
    if (resolved.protocol === "http:" || resolved.protocol === "https:") {
      if (remoteUrls.has(resolved.href)) return;
      remoteUrls.add(resolved.href);
      try {
        const response = await fetch(resolved, { redirect: "error", signal: AbortSignal.timeout(15_000) });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const body = Buffer.from(await response.arrayBuffer());
        if (body.length > 50 * 1024 * 1024) throw new Error("resource exceeds 50 MiB fingerprint limit");
        remote.add(`${resolved.href}:${sha256(body)}`);
        if (/\.css(?:$|[?#])/i.test(resolved.pathname) || /text\/css/i.test(response.headers.get("content-type") || "")) {
          const css = body.toString("utf8");
          await Promise.all([...css.matchAll(/(?:@import\s+(?:url\()?|url\()\s*["']?([^"')\s]+)["']?/gi)].map(match => visit(match[1], resolved.href)));
        }
      } catch { uncertainRemote = true; }
      return;
    }
    if (resolved.protocol !== "file:") { uncertainRemote = true; return; }
    const file = path.resolve(base, decodeURIComponent(resolved.pathname));
    if (local.has(file) || !file.startsWith(`${base}${path.sep}`)) return;
    if (!await exists(file)) { local.add(`${file}:MISSING`); return; }
    local.add(file);
    if (/\.css$/i.test(file)) {
      const css = await fs.readFile(file, "utf8");
      await Promise.all([...css.matchAll(/(?:@import\s+(?:url\()?|url\()\s*["']?([^"')\s]+)["']?/gi)].map(match => visit(match[1], pathToFileURL(file).href)));
    }
  };
  // `Array#map` passes the array index as a second callback argument.  Calling
  // `visit` directly would therefore replace its default file-URL parent with
  // a number, mark every relative document asset uncertain, and disable an
  // otherwise valid local cache.  Keep the root-document parent explicit.
  await Promise.all(urls.map(url => visit(url)));
  const records = [];
  for (const file of [...local].sort()) records.push(file.endsWith(":MISSING") ? file : `${file}:${await hashFile(file)}`);
  // Inline style/script and external CSS/script are all deliberately global.
  // This sacrifices some hits but prevents a shared rule from leaking stale
  // geometry into another frame.
  const globalMarkup = [
    ...html.matchAll(/<(?:style|script)\b[^>]*>[\s\S]*?<\/(?:style|script)>/gi),
    ...html.matchAll(/<link\b[^>]*rel\s*=\s*["']?stylesheet["']?[^>]*>/gi),
  ].map(match => match[0]).join("\n");
  const remoteRecords = [...remote].sort();
  return { remote: uncertainRemote, digest: sha256(JSON.stringify({ globalMarkup, records, remoteRecords, extractor: await hashFile(path.resolve("scripts/extract_html_pptx_layout.mjs")), viewport: [1280, 720, 1] })), records: [...records, ...remoteRecords] };
};

const indexTemp = path.join(cachePath, `.index-${crypto.randomUUID()}.json`);
const extractor = path.resolve("scripts/extract_html_pptx_layout.mjs");
await fs.mkdir(cachePath, { recursive: true });
try {
  await run(extractor, [htmlPath, indexTemp, "--index-only", ...(chrome ? ["--chrome", chrome] : [])]);
  const frameIndex = JSON.parse(await fs.readFile(indexTemp, "utf8"));
  const deps = await dependencyFingerprint();
  const stateFile = path.join(cachePath, "state.json");
  const previous = await exists(stateFile) ? JSON.parse(await fs.readFile(stateFile, "utf8")) : null;
  const ids = frameIndex.frames.map(frame => frame.id);
  const orderSame = previous && JSON.stringify(previous.order) === JSON.stringify(ids);
  const globalSame = previous && previous.globalDigest === frameIndex.globalDomDigest && previous.dependencyDigest === deps.digest
    && previous.browserVersion === frameIndex.source.browserVersion;
  const globalInvalidation = Boolean(forceFull || deps.remote || !previous || !orderSame || !globalSame);
  const changed = [];
  if (globalInvalidation) changed.push(...frameIndex.frames);
  else for (const frame of frameIndex.frames) {
    const prior = previous.frames?.[frame.id];
    if (!prior || prior.domDigest !== frame.domDigest || !prior.cacheFile || !await exists(path.join(cachePath, prior.cacheFile))) changed.push(frame);
  }
  const changedIds = changed.map(frame => frame.id);
  let fresh = [];
  let freshManifest = null;
  if (changedIds.length) {
    const temporary = path.join(cachePath, `.partial-${crypto.randomUUID()}.json`);
    try {
      await run(extractor, [htmlPath, temporary, "--frame-ids", changedIds.join(","), ...(chrome ? ["--chrome", chrome] : [])]);
      freshManifest = JSON.parse(await fs.readFile(temporary, "utf8"));
      fresh = freshManifest.frames;
    } finally { await fs.rm(temporary, { force: true }); }
  }
  const freshById = new Map(fresh.map(frame => [frame.id, frame]));
  const resultFrames = [];
  const nextFrames = {};
  for (const indexed of frameIndex.frames) {
    const newlyExtracted = freshById.get(indexed.id);
    let frame = newlyExtracted;
    let cacheFile;
    if (frame) {
      cacheFile = path.join("frames", `${sha256(JSON.stringify({ dependency: deps.digest, browser: frameIndex.source.browserVersion, id: indexed.id, dom: indexed.domDigest }))}.json`);
      const destination = path.join(cachePath, cacheFile);
      if (!await exists(destination)) await writeNewJson(destination, frame);
    } else {
      cacheFile = previous.frames[indexed.id].cacheFile;
      frame = JSON.parse(await fs.readFile(path.join(cachePath, cacheFile), "utf8"));
    }
    if (frame.id !== indexed.id || frame.index !== indexed.index) throw new Error(`Cached frame identity mismatch for ${indexed.id}; refusing reuse.`);
    resultFrames.push(frame);
    nextFrames[indexed.id] = { domDigest: indexed.domDigest, cacheFile };
  }
  const base = freshManifest || previous?.manifestTemplate;
  if (!base) throw new Error("No full manifest template is available for an all-hit cache; rerun with --full.");
  const manifest = { ...base, source: { ...base.source, html: htmlPath, extractedAt: new Date().toISOString(), incremental: { cacheDir: cachePath, reusedFrames: ids.length - changedIds.length, extractedFrames: changedIds.length, globalInvalidation, reason: forceFull ? "--full" : deps.remote ? "remote-dependency" : !previous ? "cold-cache" : !orderSame ? "frame-order-changed" : !globalSame ? "shared-dependency-changed" : changedIds.length ? "frame-dom-changed" : "cache-hit" } }, frames: resultFrames };
  await writeNewJson(outputPath, manifest);
  await fs.mkdir(artifactPath, { recursive: false });
  const compactFrames = resultFrames.map(frame => ({ id: frame.id, index: frame.index, title: frame.title, kind: frame.kind, hash: nextFrames[frame.id].domDigest, counts: { paint: frame.paint.length, shapes: frame.boxes.length, texts: frame.texts.length, images: frame.images.length, equations: frame.displayEquations.length }, slice: `frames/${safeName(frame.id)}.json`, cache: freshById.has(frame.id) ? "extracted" : "reused" }));
  for (const frame of resultFrames) await writeNewJson(path.join(artifactPath, "frames", `${safeName(frame.id)}.json`), frame);
  await writeNewJson(path.join(artifactPath, "index.json"), { schema: "ccnu-html-pptx-frame-slices/v1", layout: outputPath, frames: compactFrames });
  await writeNewJson(path.join(artifactPath, "triage.json"), { schema: "ccnu-html-pptx-triage/v1", layout: outputPath, cache: manifest.source.incremental, frameCount: resultFrames.length, changedFrameIds: changedIds, recommendedModelInputs: changedIds.length ? changedIds : ids.slice(0, 1), dependencyRecords: deps.records.length });
  await replaceCacheJson(stateFile, { schema: "ccnu-html-pptx-incremental-cache/v1", dependencyDigest: deps.digest, globalDigest: frameIndex.globalDomDigest, browserVersion: frameIndex.source.browserVersion, order: ids, frames: nextFrames, manifestTemplate: { ...manifest, frames: [] }, updatedAt: new Date().toISOString() });
  console.log(JSON.stringify({ output: outputPath, artifacts: artifactPath, frames: resultFrames.length, extractedFrames: changedIds.length, reusedFrames: ids.length - changedIds.length, globalInvalidation, reason: manifest.source.incremental.reason }, null, 2));
} finally { await fs.rm(indexTemp, { force: true }); }
