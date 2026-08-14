#!/usr/bin/env node
/** Copy a workspace and apply RFC 6902 add/replace/remove operations to one frame only. */
import fs from "node:fs/promises";
import path from "node:path";

const [sourceArg, frameId, patchArg, outputArg] = process.argv.slice(2);
if (!sourceArg || !frameId || !patchArg || !outputArg) {
  console.error("usage: apply_frame_patch.mjs <source-workspace> <frame-id> <patch.json> <new-workspace-dir>");
  process.exit(2);
}
const source = path.resolve(sourceArg);
const patchPath = path.resolve(patchArg);
const output = path.resolve(outputArg);
const exists = async target => fs.access(target).then(() => true).catch(() => false);
const readJson = async target => JSON.parse(await fs.readFile(target, "utf8"));
const writeJson = (target, value) => fs.writeFile(target, `${JSON.stringify(value, null, 2)}\n`, "utf8");
const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const decode = token => token.replace(/~1/g, "/").replace(/~0/g, "~");
const sourcePath = relative => {
  if (typeof relative !== "string" || !relative || path.isAbsolute(relative)) throw new Error(`unsafe workspace relative path: ${relative}`);
  const target = path.resolve(source, relative);
  const relation = path.relative(source, target);
  if (relation.startsWith("..") || path.isAbsolute(relation)) throw new Error(`workspace path escapes root: ${relative}`);
  return target;
};
const parsePointer = pointer => {
  if (typeof pointer !== "string" || !pointer.startsWith("/")) throw new Error(`patch path must be a non-root JSON pointer: ${pointer}`);
  const tokens = pointer.slice(1).split("/").map(decode);
  if (tokens.some(token => token === "" || token === "." || token === ".." || token.includes("\\"))) throw new Error(`unsafe patch path: ${pointer}`);
  if (tokens[0] === "id") throw new Error("patches may not modify frame id");
  return tokens;
};
const parentFor = (root, tokens, operation) => {
  let target = root;
  for (const token of tokens.slice(0, -1)) {
    if (Array.isArray(target)) {
      if (!/^(0|[1-9]\d*)$/.test(token) || Number(token) >= target.length) throw new Error(`array path does not exist: /${tokens.join("/")}`);
      target = target[Number(token)];
    } else if (target && typeof target === "object" && own(target, token)) target = target[token];
    else throw new Error(`object path does not exist: /${tokens.join("/")}`);
  }
  if (!target || typeof target !== "object") throw new Error(`patch parent is not a container: /${tokens.join("/")}`);
  const key = tokens.at(-1);
  if (Array.isArray(target)) {
    if (key !== "-" && (!/^(0|[1-9]\d*)$/.test(key) || Number(key) > target.length || (operation !== "add" && Number(key) >= target.length))) throw new Error(`invalid array index: ${key}`);
  }
  return [target, key];
};
if (await exists(output)) throw new Error(`refusing to overwrite existing workspace: ${output}`);
if (!path.relative(source, output).startsWith("..") && !path.isAbsolute(path.relative(source, output))) throw new Error("output workspace must be outside the source workspace");
const manifest = await readJson(path.join(source, "workspace.json"));
if (manifest?.format !== "ccnu-frame-workspace" || manifest.version !== 1) throw new Error("not a supported ccnu frame workspace");
const index = await readJson(sourcePath(manifest.frameIndex || "frame-index.json"));
const entry = index.frames?.find(item => item.id === frameId);
if (!entry) throw new Error(`frame id not found: ${frameId}`);
if (path.basename(entry.file) !== entry.file || !entry.file.endsWith(".json")) throw new Error(`unsafe frame filename: ${entry.file}`);
const patch = await readJson(patchPath);
if (!Array.isArray(patch) || patch.length === 0) throw new Error("patch.json must be a non-empty RFC 6902 operation array");
const sourceFrame = await readJson(sourcePath(path.join(manifest.frameDirectory || "frames", entry.file)));
const frame = structuredClone(sourceFrame);
for (const [position, operation] of patch.entries()) {
  if (!operation || !["add", "replace", "remove"].includes(operation.op)) throw new Error(`unsupported operation at ${position}; only add, replace, remove are allowed`);
  if ((operation.op === "add" || operation.op === "replace") && !own(operation, "value")) throw new Error(`${operation.op} requires value at ${position}`);
  const tokens = parsePointer(operation.path);
  const [container, key] = parentFor(frame, tokens, operation.op);
  if (Array.isArray(container)) {
    const at = key === "-" ? container.length : Number(key);
    if (operation.op === "add") container.splice(at, 0, operation.value);
    else if (operation.op === "replace") container[at] = operation.value;
    else container.splice(at, 1);
  } else {
    if (operation.op === "add") container[key] = operation.value;
    else if (operation.op === "replace") { if (!own(container, key)) throw new Error(`replace target does not exist: ${operation.path}`); container[key] = operation.value; }
    else { if (!own(container, key)) throw new Error(`remove target does not exist: ${operation.path}`); delete container[key]; }
  }
  if (entry.sourceId !== null && String(frame.id) !== String(entry.sourceId)) throw new Error("patch changed the source frame id");
}
await fs.cp(source, output, { recursive: true, errorOnExist: true });
const outputFrame = path.join(output, manifest.frameDirectory || "frames", entry.file);
const outputRelation = path.relative(output, outputFrame);
if (outputRelation.startsWith("..") || path.isAbsolute(outputRelation)) throw new Error("output frame path escapes workspace");
await writeJson(outputFrame, frame);
console.log(JSON.stringify({ source, output, frameId, operations: patch.length, changedFile: path.join(manifest.frameDirectory || "frames", entry.file) }, null, 2));
