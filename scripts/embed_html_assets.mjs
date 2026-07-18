#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";

function mimeFor(file) {
  const ext = path.extname(file).toLowerCase();
  return ({
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
  })[ext] || "application/octet-stream";
}

async function dataUri(source, baseDir) {
  if (/^data:/i.test(source)) return source;
  let bytes;
  let mime;
  if (/^https?:\/\//i.test(source)) {
    const response = await fetch(source);
    if (!response.ok) throw new Error(`Failed to download ${source}: ${response.status}`);
    bytes = Buffer.from(await response.arrayBuffer());
    mime = response.headers.get("content-type")?.split(";")[0] || mimeFor(new URL(source).pathname);
  } else {
    const file = path.resolve(baseDir, source);
    bytes = await fs.readFile(file);
    mime = mimeFor(file);
  }
  return `data:${mime};base64,${bytes.toString("base64")}`;
}

const [inputArg, outputArg] = process.argv.slice(2);
if (!inputArg || !outputArg) {
  console.error("usage: embed_html_assets.mjs <input.html> <output.html>");
  process.exit(2);
}

const input = path.resolve(inputArg);
const output = path.resolve(outputArg);
const baseDir = path.dirname(input);
let html = await fs.readFile(input, "utf8");
const matches = [...html.matchAll(/(<img\b[^>]*?\bsrc\s*=\s*)(["'])(.*?)\2/gi)];
for (const match of matches) {
  const source = match[3];
  const embedded = await dataUri(source, baseDir);
  html = html.replace(match[0], `${match[1]}${match[2]}${embedded}${match[2]}`);
}
await fs.mkdir(path.dirname(output), { recursive: true });
await fs.writeFile(output, html);
console.log(JSON.stringify({ input, output, imagesEmbedded: matches.length }, null, 2));
