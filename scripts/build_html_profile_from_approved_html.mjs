#!/usr/bin/env node
/**
 * Build a profile-specific HTML deck from an approved 81-frame HTML source.
 * The selected frames are physically emitted and statically numbered; no
 * runtime frame removal or numbering rewrite is left in the result.
 */
import fs from "node:fs/promises";
import path from "node:path";

const args = process.argv.slice(2);
const profileFlag = args.indexOf("--profile");
if ((profileFlag >= 0 && (profileFlag === args.length - 1 || args.length !== 5)) || (profileFlag < 0 && args.length !== 3)) {
  console.error("usage: build_html_profile_from_approved_html.mjs <canonical-model.json> <approved-81-frame.html> <new-output.html> [--profile <name>]");
  process.exit(2);
}
const positional = profileFlag >= 0 ? args.filter((_, index) => index !== profileFlag && index !== profileFlag + 1) : args;
const [modelArg, htmlArg, outputArg] = positional;
const profile = profileFlag >= 0 ? args[profileFlag + 1] : "presentation";
const modelPath = path.resolve(modelArg);
const htmlPath = path.resolve(htmlArg);
const outputPath = path.resolve(outputArg);
const exists = async target => fs.access(target).then(() => true).catch(() => false);
if (await exists(outputPath)) throw new Error(`refusing to overwrite output: ${outputPath}`);
if (htmlPath === outputPath) throw new Error("approved HTML and output must differ");

const model = JSON.parse(await fs.readFile(modelPath, "utf8"));
if (!model || typeof model !== "object" || !Array.isArray(model.frames) || !model.profiles?.[profile]) {
  throw new Error(`canonical model must declare frames and requested profile: ${profile}`);
}
const selected = model.frames.filter(frame => !Array.isArray(frame.includeIn) || frame.includeIn.includes(profile));
if (!selected.length) throw new Error(`profile ${profile} selects no frames`);
const expectedIds = selected.map(frame => frame.id);
if (new Set(expectedIds).size !== expectedIds.length) throw new Error("canonical model contains duplicate stable frame ids");

const source = await fs.readFile(htmlPath, "utf8");

function scanTagEnd(text, start) {
  let quote = null;
  for (let i = start + 1; i < text.length; i += 1) {
    const char = text[i];
    if (quote) { if (char === quote && text[i - 1] !== "\\") quote = null; }
    else if (char === "'" || char === '"') quote = char;
    else if (char === ">") return i + 1;
  }
  throw new Error(`unterminated HTML tag at offset ${start}`);
}
function attrs(openTag) {
  const values = {};
  for (const match of openTag.matchAll(/([:\w-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
    const [, key, doubleQuoted, singleQuoted, bare] = match;
    if (key.toLowerCase() !== "section") values[key.toLowerCase()] = doubleQuoted ?? singleQuoted ?? bare ?? "";
  }
  return values;
}
function extractFrameSections(html) {
  const blocks = [];
  const stack = [];
  let cursor = 0;
  while (cursor < html.length) {
    const open = html.slice(cursor).search(/<\/?section\b/i);
    if (open < 0) break;
    const start = cursor + open;
    const end = scanTagEnd(html, start);
    const tag = html.slice(start, end);
    const closing = /^<\s*\/\s*section\b/i.test(tag);
    if (!closing) stack.push({ start, depth: stack.length, tag, attributes: attrs(tag) });
    else {
      const entry = stack.pop();
      if (!entry) throw new Error(`unmatched </section> at offset ${start}`);
      const classNames = (entry.attributes.class || "").split(/\s+/);
      if (entry.depth === 0 && classNames.includes("frame")) blocks.push({ ...entry, end, html: html.slice(entry.start, end) });
    }
    cursor = end;
  }
  if (stack.length) throw new Error("unclosed <section> element");
  return blocks;
}
function removeDivByClasses(html, required) {
  const pattern = /<div\b[^>]*>/gi;
  let match;
  while ((match = pattern.exec(html))) {
    const classValue = attrs(match[0]).class || "";
    if (!required.every(value => classValue.split(/\s+/).includes(value))) continue;
    let depth = 1;
    let cursor = pattern.lastIndex;
    const token = /<\/?div\b[^>]*>/gi;
    token.lastIndex = cursor;
    let part;
    while ((part = token.exec(html))) {
      if (/^<\s*\//.test(part[0])) depth -= 1; else depth += 1;
      if (depth === 0) return `${html.slice(0, match.index)}${html.slice(token.lastIndex)}`;
    }
    throw new Error("unclosed div while removing appendix table-of-contents entry");
  }
  return html;
}
function updateFrame(block, frame, position, total) {
  const number = position + 1;
  let result = block
    .replace(/\bid=(['"])frame-\d+\1/i, `id="frame-${number}"`)
    .replace(/\bdata-index=(['"])[^'"]*\1/i, `data-index="${position}"`);
  result = result.replace(/<section\b/i, `<section data-source-frame="${frame.id}"`);
  result = result.replace(/(<div\s+class=(['"])foot-bottom\2>\s*<span>[^<]*<\/span>\s*<span>)[^<]*(<\/span>)/i, `$1${number} / ${total}$3`);
  result = result.replace(/(<i\s+class=(['"])progress\2\s+style=(['"])width:)[^;"]*(;?[^'"]*\3)/i, `$1${((number / total) * 100).toFixed(2)}%$4`);
  if (frame.kind === "closing") {
    result = result.replace(/(<div\s+class=(['"])closing-body\2>[\s\S]*?<h1>)[\s\S]*?(<\/h1>)/i, `$1${frame.title}$3`);
  }
  return result;
}
function removePrepareHtmlDeck(html) {
  const start = html.indexOf("function prepareHtmlDeck()");
  if (start < 0) return html;
  const brace = html.indexOf("{", start);
  if (brace < 0) throw new Error("prepareHtmlDeck has no opening brace");
  let depth = 0;
  let quote = null;
  for (let index = brace; index < html.length; index += 1) {
    const char = html[index];
    if (quote) { if (char === quote && html[index - 1] !== "\\") quote = null; continue; }
    if (char === "'" || char === '"' || char === "`") { quote = char; continue; }
    if (char === "{") depth += 1;
    if (char === "}") { depth -= 1; if (depth === 0) return `${html.slice(0, start)}${html.slice(index + 1)}`.replace(/^\s*prepareHtmlDeck\(\);\s*$/m, ""); }
  }
  throw new Error("prepareHtmlDeck has no closing brace");
}

const blocks = extractFrameSections(source);
if (blocks.length !== model.frames.length) throw new Error(`approved HTML has ${blocks.length} top-level frame sections; canonical model has ${model.frames.length}`);
const bySourceIndex = new Map();
for (const block of blocks) {
  const raw = block.attributes["data-index"];
  const index = Number(raw);
  if (!Number.isInteger(index) || index < 0 || bySourceIndex.has(index)) throw new Error(`invalid or duplicate source data-index: ${raw}`);
  bySourceIndex.set(index, block);
}
const built = selected.map((frame, position) => {
  const legacyIndex = frame.source?.legacyIndex;
  if (!Number.isInteger(legacyIndex) || legacyIndex < 1) throw new Error(`frame ${frame.id} has no valid source.legacyIndex`);
  const block = bySourceIndex.get(legacyIndex - 1);
  if (!block) throw new Error(`approved HTML lacks source frame ${legacyIndex} for ${frame.id}`);
  let rendered = updateFrame(block.html, frame, position, selected.length);
  if (profile === "presentation") rendered = removeDivByClasses(rendered, ["toc-entry", "appendix"]);
  return rendered;
});
const deckOpen = source.match(/<main\b[^>]*\bid=(['"])deck\1[^>]*>/i);
if (!deckOpen) throw new Error("approved HTML has no <main id=deck>");
const deckStart = deckOpen.index + deckOpen[0].length;
const deckEnd = source.indexOf("</main>", deckStart);
if (deckEnd < 0) throw new Error("approved HTML has no closing </main>");
let output = `${source.slice(0, deckStart)}${built.join("\n")} ${source.slice(deckEnd)}`;
output = removePrepareHtmlDeck(output);
if (output.includes("prepareHtmlDeck")) throw new Error("failed to remove prepareHtmlDeck runtime filtering");
await fs.mkdir(path.dirname(outputPath), { recursive: true });
await fs.writeFile(outputPath, output, "utf8");
console.log(JSON.stringify({ model: modelPath, approvedHtml: htmlPath, output: outputPath, profile, sourceFrames: blocks.length, emittedFrames: selected.length, stableFrameIds: expectedIds, runtimeFilteringRemoved: true }, null, 2));
