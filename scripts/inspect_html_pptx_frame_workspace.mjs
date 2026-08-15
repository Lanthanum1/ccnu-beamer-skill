#!/usr/bin/env node
/**
 * Read-only, frame-scoped companion for incremental HTML -> PPTX extraction.
 * It intentionally never reads the full layout manifest named by index.json.
 */
import fs from "node:fs/promises";
import path from "node:path";

const usage = `usage: inspect_html_pptx_frame_workspace.mjs <artifacts-dir> [--frame <frame-id>] [--neighbors <0..5>] [--parity <parity.json|triage.json>] [--qa <summary.json>] [--json]

Prints a compact, ordered triage view of an artifacts directory emitted by
extract_html_pptx_layout_incremental.mjs. With --frame, it additionally emits
that one frame slice and compact metadata for its neighbours. It never writes
files or loads the full layout IR.`;

function fail(message) { throw new Error(`${message}\n\n${usage}`); }
function safeInteger(value, flag, min, max) {
  if (!/^(0|[1-9]\d*)$/.test(value || "")) fail(`${flag} must be an integer.`);
  const parsed = Number(value);
  if (parsed < min || parsed > max) fail(`${flag} must be between ${min} and ${max}.`);
  return parsed;
}
function parseArgs(argv) {
  if (argv.includes("--help") || argv.includes("-h")) { console.log(usage); process.exit(0); }
  const positional = [];
  let frame; let neighbors = 1; let parity; let qa; let json = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--json") { json = true; continue; }
    if (["--frame", "--neighbors", "--parity", "--qa"].includes(arg)) {
      const value = argv[++index];
      if (!value || value.startsWith("--")) fail(`Missing value for ${arg}.`);
      if (arg === "--frame") frame = value;
      if (arg === "--neighbors") neighbors = safeInteger(value, arg, 0, 5);
      if (arg === "--parity") parity = value;
      if (arg === "--qa") qa = value;
      continue;
    }
    if (arg.startsWith("-")) fail(`Unknown option: ${arg}`);
    positional.push(arg);
  }
  if (positional.length !== 1) fail("Provide exactly one artifacts directory.");
  return { artifactsDir: path.resolve(positional[0]), frame, neighbors, parity, qa, json };
}
function containedBy(child, parent) {
  const relative = path.relative(parent, child);
  return relative === "" || (!relative.startsWith(`..${path.sep}`) && relative !== "..");
}
async function readObject(filename, label) {
  let parsed;
  try { parsed = JSON.parse(await fs.readFile(filename, "utf8")); }
  catch (error) { fail(`Cannot read ${label} at ${filename}: ${error.message}`); }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) fail(`${label} must be a JSON object: ${filename}`);
  return parsed;
}
async function readSafeSlice(filename, root, label) {
  const [resolvedRoot, resolvedSlice] = await Promise.all([
    fs.realpath(root),
    fs.realpath(filename).catch(error => fail(`Cannot resolve ${label} at ${filename}: ${error.message}`)),
  ]);
  if (!containedBy(resolvedSlice, resolvedRoot)) fail(`${label} resolves outside artifacts directory.`);
  return readObject(resolvedSlice, label);
}
function asCompactFrame(frame) {
  return {
    id: frame.id, index: frame.index, title: frame.title || "", kind: frame.kind || "unknown",
    counts: frame.counts || {}, cache: frame.cache || "unknown",
  };
}
function number(value) { return typeof value === "number" && Number.isFinite(value) ? value : undefined; }
function compactFinding(record) {
  if (!record || typeof record !== "object") return null;
  const changed = number(record.changedPixels?.gt_0);
  const fraction = number(record.changedFraction?.gt_0);
  const mae = number(record.mae);
  if (changed !== undefined || fraction !== undefined || mae !== undefined) {
    return { changedPixels: changed, changedFraction: fraction, mae, maxChannelDelta: number(record.maxChannelAbsoluteDifference) };
  }
  if (typeof record.cacheHit === "boolean" || number(record.images) !== undefined) return { cacheHit: record.cacheHit, images: number(record.images) };
  return null;
}
function frameFindings(summary, frames) {
  if (!summary) return {};
  const records = Array.isArray(summary.slides) ? summary.slides : Array.isArray(summary.frames) ? summary.frames : [];
  const findings = {};
  for (const record of records) {
    const compact = compactFinding(record);
    const identified = typeof record?.id === "string" ? frames.find(frame => frame.id === record.id) : null;
    const ordinal = Number(record?.slide ?? record?.index ?? record?.frameIndex);
    const frame = identified || (Number.isInteger(ordinal) && ordinal >= 1 ? frames[ordinal - 1] : null);
    if (frame && compact) findings[frame.id] = compact;
  }
  return findings;
}
function display(result, json) {
  if (json) return JSON.stringify(result, null, 2);
  const lines = [
    `Frame triage: ${result.triage.frameCount} frames; changed ${result.triage.changedFrameIds.length}; recommended ${result.triage.recommendedFrameIds.join(", ") || "none"}.`,
    `Incremental: ${result.triage.incremental || "not recorded"}.`,
  ];
  for (const frame of result.triage.frames) {
    const parity = frame.parity ? ` parity changed=${frame.parity.changedPixels ?? "?"} mae=${frame.parity.mae ?? "?"}` : "";
    lines.push(`${String(frame.index).padStart(3, "0")} ${frame.id} [${frame.kind}] ${frame.title || "(untitled)"}${parity}`);
  }
  if (result.triage.frameListTruncated) lines.push(`Showing ${result.triage.frames.length} focused frames only; select a known id with --frame for its slice.`);
  if (result.selection) lines.push(`Selected ${result.selection.frame.id}; neighbours: ${result.selection.neighbors.map(frame => frame.id).join(", ") || "none"}.`);
  return lines.join("\n");
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const root = options.artifactsDir;
  const stat = await fs.stat(root).catch(() => null);
  if (!stat?.isDirectory()) fail(`Artifacts directory is not readable: ${root}`);
  const index = await readObject(path.join(root, "index.json"), "index.json");
  const triage = await readObject(path.join(root, "triage.json"), "triage.json");
  if (index.schema !== "ccnu-html-pptx-frame-slices/v1" || !Array.isArray(index.frames)) fail("index.json is not a supported frame-slices/v1 artifact.");
  const ids = new Set();
  const frames = index.frames.map((frame, position) => {
    if (!frame || typeof frame.id !== "string" || !frame.id || frame.id.trim() !== frame.id || /[\u0000-\u001f\u007f]/.test(frame.id) || ids.has(frame.id)) fail("index.json contains invalid or duplicate frame ids.");
    if (!Number.isInteger(frame.index) || frame.index !== position + 1) fail("index.json frame indexes must be contiguous and ordered.");
    if (typeof frame.slice !== "string" || !frame.slice || path.isAbsolute(frame.slice)) fail(`Unsafe slice path for ${frame.id}.`);
    const slicePath = path.resolve(root, frame.slice);
    if (!containedBy(slicePath, root)) fail(`Slice path escapes artifacts directory for ${frame.id}.`);
    ids.add(frame.id);
    return { ...frame, slicePath };
  });
  const byId = new Map(frames.map(frame => [frame.id, frame]));
  const parity = options.parity ? await readObject(path.resolve(options.parity), "parity summary") : null;
  const qa = options.qa ? await readObject(path.resolve(options.qa), "QA summary") : null;
  const parityById = frameFindings(parity, frames);
  const qaById = frameFindings(qa, frames);
  const inOrder = values => [...new Set(values || [])].filter(id => byId.has(id)).sort((left, right) => byId.get(left).index - byId.get(right).index);
  const changed = inOrder(triage.changedFrameIds);
  const recommended = inOrder(triage.recommendedModelInputs);
  const compactFrames = frames.map(frame => ({ ...asCompactFrame(frame), ...(parityById[frame.id] ? { parity: parityById[frame.id] } : {}), ...(qaById[frame.id] ? { qa: qaById[frame.id] } : {}) }));
  const focusedIds = inOrder([...changed, ...recommended]);
  const displayedFrames = (focusedIds.length ? focusedIds.map(id => compactFrames[byId.get(id).index - 1]) : compactFrames.slice(0, 6)).slice(0, 12);
  const result = {
    schema: "ccnu-html-pptx-frame-triage-view/v1",
    artifacts: root,
    triage: {
      frameCount: frames.length,
      changedFrameIds: changed,
      recommendedFrameIds: recommended,
      incremental: triage.cache?.reason || null,
      frames: displayedFrames,
      frameListTruncated: displayedFrames.length < compactFrames.length,
    },
  };
  if (options.frame) {
    const selected = byId.get(options.frame);
    if (!selected) fail(`Unknown frame id: ${options.frame}. Use an id listed by the default triage view.`);
    const frame = await readSafeSlice(selected.slicePath, root, `slice for ${selected.id}`);
    if (frame.id !== selected.id || frame.index !== selected.index) fail(`Slice identity mismatch for ${selected.id}.`);
    const start = Math.max(0, selected.index - 1 - options.neighbors);
    const end = Math.min(frames.length, selected.index + options.neighbors);
    result.selection = { frame, neighbors: frames.slice(start, end).filter(item => item.id !== selected.id).map(item => asCompactFrame(item)) };
  }
  console.log(display(result, options.json));
}

main().catch(error => { console.error(`inspect_html_pptx_frame_workspace: ${error.message}`); process.exitCode = 1; });
