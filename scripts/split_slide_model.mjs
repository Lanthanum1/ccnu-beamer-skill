#!/usr/bin/env node
/** Split a slide model into independently editable frame files without altering it. */
import fs from "node:fs/promises";
import path from "node:path";

const [inputArg, workspaceArg] = process.argv.slice(2);
if (!inputArg || !workspaceArg) {
  console.error("usage: split_slide_model.mjs <slide-model.json> <new-workspace-dir>");
  process.exit(2);
}

const input = path.resolve(inputArg);
const workspace = path.resolve(workspaceArg);
const exists = async target => fs.access(target).then(() => true).catch(() => false);
const writeJson = (target, value) => fs.writeFile(target, `${JSON.stringify(value, null, 2)}\n`, "utf8");
const safeName = value => String(value).replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "frame";

if (await exists(workspace)) throw new Error(`refusing to overwrite existing workspace: ${workspace}`);
const source = JSON.parse(await fs.readFile(input, "utf8"));
const legacy = Array.isArray(source);
if (!legacy && (!source || typeof source !== "object" || !Array.isArray(source.frames))) {
  throw new Error("input must be a canonical {metadata, sections, frames} model or a legacy top-level frame array");
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function frameSummary(frame) {
  const components = Array.isArray(frame.components) ? frame.components : [];
  const componentTypes = unique(components.map(item => item?.type).filter(Boolean));
  const synthesized = [];
  if ((frame.lines || []).length) synthesized.push("text");
  if ((frame.images || []).length) synthesized.push("image");
  if ((frame.tables || []).length) synthesized.push("table");
  if ((frame.references || []).length || frame.kind === "references") synthesized.push("references");
  const types = componentTypes.length ? componentTypes : unique(synthesized);
  const imageCount = (frame.images || []).length + components.filter(item => item?.type === "image").length;
  const tableCount = (frame.tables || []).length + components.filter(item => item?.type === "table").length;
  const equationCount = components.filter(item => item?.type === "equation").length;
  const referenceCount = (frame.references || []).length;
  const lineCount = (frame.lines || []).length + components.filter(item => item?.type === "text" || item?.type === "bullets").length;
  const summary = {
    kind: frame.kind || "unknown",
    title: frame.title || "",
  };
  if (frame.section) summary.section = frame.section;
  if (Array.isArray(frame.includeIn) && frame.includeIn.length) summary.includeIn = frame.includeIn;
  if (types.length) summary.componentTypes = types;
  if (imageCount) summary.imageCount = imageCount;
  if (tableCount) summary.tableCount = tableCount;
  if (equationCount) summary.equationCount = equationCount;
  if (referenceCount) summary.referenceCount = referenceCount;
  if (lineCount) summary.lineCount = lineCount;
  if (frame.notes) summary.hasNotes = true;
  return summary;
}

const frames = legacy ? source : source.frames;
const seen = new Set();
const entries = frames.map((frame, position) => {
  if (!frame || typeof frame !== "object" || Array.isArray(frame)) throw new Error(`frames[${position}] must be an object`);
  const requestedId = frame.id == null || frame.id === "" ? `legacy-${String(position + 1).padStart(3, "0")}` : String(frame.id);
  if (seen.has(requestedId)) throw new Error(`duplicate frame id: ${requestedId}`);
  seen.add(requestedId);
  const file = `${String(position + 1).padStart(3, "0")}-${safeName(requestedId)}.json`;
  return { id: requestedId, file, position, sourceId: Object.hasOwn(frame, "id") ? frame.id : null, summary: frameSummary(frame) };
});

await fs.mkdir(path.join(workspace, "frames"), { recursive: true });
await writeJson(path.join(workspace, "workspace.json"), {
  format: "ccnu-frame-workspace",
  version: 1,
  sourceFormat: legacy ? "legacy-array" : "canonical",
  source: path.basename(input),
  frameDirectory: "frames",
  frameIndex: "frame-index.json",
  ...(legacy ? {} : { topLevel: Object.fromEntries(Object.entries(source).filter(([key]) => !["metadata", "sections", "frames"].includes(key))) }),
});
if (!legacy) {
  await writeJson(path.join(workspace, "metadata.json"), source.metadata);
  await writeJson(path.join(workspace, "sections.json"), source.sections);
}
await writeJson(path.join(workspace, "frame-index.json"), { version: 1, frames: entries });
await Promise.all(frames.map((frame, position) => writeJson(path.join(workspace, "frames", entries[position].file), frame)));
console.log(JSON.stringify({ input, workspace, sourceFormat: legacy ? "legacy-array" : "canonical", frames: frames.length, files: entries.length + 2 + (legacy ? 0 : 2) }, null, 2));
