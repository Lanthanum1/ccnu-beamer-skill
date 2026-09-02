#!/usr/bin/env node
/** Reassemble a split slide workspace. The output file must not already exist. */
import fs from "node:fs/promises";
import path from "node:path";

const [workspaceArg, outputArg] = process.argv.slice(2);
if (!workspaceArg || !outputArg) {
  console.error("usage: assemble_slide_model.mjs <workspace-dir> <new-slide-model.json>");
  process.exit(2);
}
const workspace = path.resolve(workspaceArg);
const output = path.resolve(outputArg);
const exists = async target => fs.access(target).then(() => true).catch(() => false);
const readJson = async target => JSON.parse(await fs.readFile(target, "utf8"));
const assertInside = target => {
  const relative = path.relative(workspace, target);
  if (relative.startsWith("..") || path.isAbsolute(relative)) throw new Error(`workspace path escapes root: ${target}`);
  return target;
};
const workspacePath = relative => {
  if (typeof relative !== "string" || !relative || path.isAbsolute(relative)) throw new Error(`unsafe workspace relative path: ${relative}`);
  return assertInside(path.resolve(workspace, relative));
};
if (await exists(output)) throw new Error(`refusing to overwrite output: ${output}`);
if (!path.relative(workspace, output).startsWith("..") && !path.isAbsolute(path.relative(workspace, output))) throw new Error("output must be outside the source workspace");
const manifest = await readJson(path.join(workspace, "workspace.json"));
if (manifest?.format !== "ccnu-frame-workspace" || manifest.version !== 1) throw new Error("not a supported ccnu frame workspace");
if (!["canonical", "legacy-array"].includes(manifest.sourceFormat)) throw new Error(`unsupported source format: ${manifest.sourceFormat}`);
const index = await readJson(workspacePath(manifest.frameIndex || "frame-index.json"));
if (!Array.isArray(index.frames)) throw new Error("frame-index.json must contain frames array");
const ordered = [...index.frames].sort((a, b) => a.position - b.position);
const ids = new Set();
const frames = await Promise.all(ordered.map(async (entry, expectedPosition) => {
  if (!entry || typeof entry.id !== "string" || !Number.isInteger(entry.position) || entry.position !== expectedPosition || typeof entry.file !== "string") throw new Error(`invalid frame index entry at ${expectedPosition}`);
  // summary is a skim-only index field recomputed by split_slide_model.mjs.
  if (ids.has(entry.id)) throw new Error(`duplicate frame id in index: ${entry.id}`);
  ids.add(entry.id);
  if (path.basename(entry.file) !== entry.file || !entry.file.endsWith(".json")) throw new Error(`unsafe frame filename: ${entry.file}`);
  const frame = await readJson(workspacePath(path.join(manifest.frameDirectory || "frames", entry.file)));
  if (!frame || typeof frame !== "object" || Array.isArray(frame)) throw new Error(`frame ${entry.id} must be an object`);
  if (entry.sourceId !== null && String(frame.id) !== String(entry.sourceId)) throw new Error(`frame ${entry.id} id differs from its split source id`);
  return frame;
}));
let model;
if (manifest.sourceFormat === "legacy-array") {
  model = frames;
} else {
  const metadata = await readJson(workspacePath("metadata.json"));
  const sections = await readJson(workspacePath("sections.json"));
  model = { ...(manifest.topLevel || {}), metadata, sections, frames };
}
await fs.mkdir(path.dirname(output), { recursive: true });
await fs.writeFile(output, `${JSON.stringify(model, null, 2)}\n`, "utf8");
console.log(JSON.stringify({ workspace, output, sourceFormat: manifest.sourceFormat, frames: frames.length }, null, 2));
