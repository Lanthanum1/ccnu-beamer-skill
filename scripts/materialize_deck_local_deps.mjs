#!/usr/bin/env node
/**
 * Download the remote stylesheet/script dependency closure of an HTML deck.
 *
 * The result is intentionally a new directory: the source HTML is never
 * overwritten.  CSS is rewritten only where necessary to make @import and
 * url(...) references local; downloaded binary/JS assets are retained byte for
 * byte.  A manifest records every source URL and integrity decision.
 *
 * usage:
 *   node scripts/materialize_deck_local_deps.mjs input.html output-directory
 */
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

const [inputArg, outputArg] = process.argv.slice(2);
if (!inputArg || !outputArg) {
  console.error("usage: materialize_deck_local_deps.mjs <input.html> <output-directory>");
  process.exit(2);
}

const input = path.resolve(inputArg);
const output = path.resolve(outputArg);
const vendorRoot = path.join(output, "vendor");
const manifest = { version: 1, sourceHtml: input, generatedAt: new Date().toISOString(), resources: [], notices: [], localCopies: [] };
const byUrl = new Map();

function sha256(value) { return crypto.createHash("sha256").update(value).digest("hex"); }
function safeName(url, fallback) {
  const parsed = new URL(url);
  const base = path.basename(parsed.pathname) || fallback;
  const clean = base.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 96) || fallback;
  return `${sha256(url).slice(0, 16)}-${clean}`;
}
function isRemote(value) { return /^https?:\/\//i.test(value); }
function isSkippableCssUrl(value) { return /^(?:data:|#|blob:|about:|javascript:)/i.test(value); }
function relativeUrl(fromFile, toFile) {
  const rel = path.relative(path.dirname(fromFile), toFile).split(path.sep).join("/");
  return rel.startsWith(".") ? rel : `./${rel}`;
}
function contentTypeExtension(contentType) {
  const type = contentType.split(";", 1)[0].trim().toLowerCase();
  return new Map([
    ["font/woff2", ".woff2"], ["font/woff", ".woff"], ["application/font-woff", ".woff"],
    ["font/ttf", ".ttf"], ["font/otf", ".otf"], ["image/svg+xml", ".svg"],
  ]).get(type) || "";
}
function verifySri(bytes, integrity) {
  if (!integrity) return { present: false, verified: false };
  const tokens = integrity.trim().split(/\s+/).filter(Boolean);
  const verified = tokens.some((token) => {
    const match = /^(sha(?:256|384|512))-(.+)$/i.exec(token);
    if (!match) return false;
    return crypto.createHash(match[1].toLowerCase()).update(bytes).digest("base64") === match[2];
  });
  return { present: true, verified, tokens };
}
async function fetchBytes(url) {
  const response = await fetch(url, { redirect: "follow" });
  if (!response.ok) throw new Error(`Download failed (${response.status}) for ${url}`);
  return { bytes: Buffer.from(await response.arrayBuffer()), contentType: response.headers.get("content-type") || "" };
}
async function materialize(url, kind) {
  if (byUrl.has(url)) return byUrl.get(url);
  const { bytes, contentType } = await fetchBytes(url);
  const ext = path.extname(new URL(url).pathname) || contentTypeExtension(contentType);
  const directory = kind === "css" ? "styles" : kind === "js" ? "scripts" : "assets";
  const destination = path.join(vendorRoot, directory, safeName(url, `resource${ext || ".bin"}`));
  const record = { url, kind, localPath: path.relative(output, destination).split(path.sep).join("/"), contentType, bytes: bytes.length, sha256: sha256(bytes), rewritten: false };
  const item = { destination, record, sourceBytes: bytes, bytes };
  byUrl.set(url, item);
  if (kind === "css") {
    const rewritten = await rewriteCss(bytes.toString("utf8"), url, destination);
    item.bytes = Buffer.from(rewritten, "utf8");
    record.rewritten = !item.bytes.equals(bytes);
    record.outputBytes = item.bytes.length;
    record.outputSha256 = sha256(item.bytes);
  }
  await fs.mkdir(path.dirname(destination), { recursive: true });
  await fs.writeFile(destination, item.bytes);
  manifest.resources.push(record);
  return item;
}
async function rewriteCss(css, cssUrl, cssFile) {
  const rewriteRemote = async (raw) => {
    const value = raw.trim();
    if (!value || isSkippableCssUrl(value)) return raw;
    // A relative CSS URL is remote relative to its downloaded stylesheet.
    // Resolve it before fetching so `../fonts/foo.woff2` is also captured.
    let absolute;
    try { absolute = new URL(value, cssUrl).href; }
    catch { return raw; }
    if (!isRemote(absolute)) return raw;
    const child = await materialize(absolute, /\.css(?:[?#]|$)/i.test(absolute) ? "css" : "asset");
    return relativeUrl(cssFile, child.destination);
  };
  let result = "";
  let cursor = 0;
  const urlRe = /url\(\s*(['"]?)(.*?)\1\s*\)/gi;
  for (const match of css.matchAll(urlRe)) {
    result += css.slice(cursor, match.index);
    const replacement = await rewriteRemote(match[2]);
    result += `url(${match[1]}${replacement}${match[1]})`;
    cursor = match.index + match[0].length;
  }
  result += css.slice(cursor);
  // CSS @import permits quoted URLs or url(...); only absolute HTTP URLs are
  // materialized, leaving CSS syntax and non-network references untouched.
  const importRe = /@import\s+(?:url\(\s*)?(['"])(https?:\/\/[^'"\s)]+)\1\s*\)?/gi;
  let imported = "";
  cursor = 0;
  for (const match of result.matchAll(importRe)) {
    imported += result.slice(cursor, match.index);
    const child = await materialize(match[2], "css");
    imported += match[0].replace(match[2], relativeUrl(cssFile, child.destination));
    cursor = match.index + match[0].length;
  }
  return imported + result.slice(cursor);
}
function parseAttributes(raw) {
  const attrs = new Map();
  for (const match of raw.matchAll(/([\w:-]+)(?:\s*=\s*(["'])(.*?)\2)?/g)) attrs.set(match[1].toLowerCase(), match[3] ?? "");
  return attrs;
}
function replaceAttribute(tag, attribute, value) {
  const re = new RegExp(`(\\s${attribute}\\s*=\\s*)(["']).*?\\2`, "i");
  return re.test(tag) ? tag.replace(re, `$1"${value}"`) : tag;
}
function removeAttribute(tag, attribute) {
  return tag.replace(new RegExp(`\\s${attribute}(?:\\s*=\\s*(["']).*?\\1)?`, "ig"), "");
}
async function copyNotice(url, filename) {
  try {
    const { bytes, contentType } = await fetchBytes(url);
    const target = path.join(vendorRoot, "licenses", filename);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, bytes);
    manifest.notices.push({ url, localPath: path.relative(output, target).split(path.sep).join("/"), bytes: bytes.length, contentType });
  } catch (error) {
    manifest.notices.push({ url, unavailable: true, error: String(error.message) });
  }
}
async function copySiblingDirectory(name) {
  const source = path.join(path.dirname(input), name);
  const target = path.join(output, name);
  try {
    const stat = await fs.stat(source);
    if (!stat.isDirectory()) return;
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }
  await fs.cp(source, target, { recursive: true, errorOnExist: true });
  manifest.localCopies.push({ source, localPath: name });
}
async function existsLocal(base, reference) {
  if (!reference || isRemote(reference) || isSkippableCssUrl(reference)) return true;
  try { await fs.access(path.resolve(base, reference.split(/[?#]/, 1)[0])); return true; }
  catch { return false; }
}
async function networkOffSmoke(htmlPath, html) {
  const missing = [];
  for (const match of html.matchAll(/<(img|script|link)\b[^>]*\b(src|href)\s*=\s*(["'])(.*?)\3[^>]*>/gi)) {
    const tag = match[0];
    const type = match[1].toLowerCase();
    const attr = match[2].toLowerCase();
    if (type === "link" && !/\brel\s*=\s*(["'])[^"']*\bstylesheet\b/i.test(tag)) continue;
    if (!await existsLocal(path.dirname(htmlPath), match[4])) missing.push({ type, attr, reference: match[4] });
  }
  for (const resource of manifest.resources.filter((item) => item.kind === "css")) {
    const cssPath = path.join(output, resource.localPath);
    const css = await fs.readFile(cssPath, "utf8");
    for (const match of css.matchAll(/(?:url\(\s*|@import\s+(?:url\(\s*)?)(['"]?)(.*?)\1\s*\)?/gi)) {
      const reference = match[2].trim();
      if (isRemote(reference) || !await existsLocal(path.dirname(cssPath), reference)) missing.push({ type: "css", reference, css: resource.localPath });
    }
  }
  if (missing.length) throw new Error(`Network-off smoke failed; unresolved runtime references: ${JSON.stringify(missing.slice(0, 10))}`);
  return { checked: "HTML image/script/stylesheet and CSS url()/@import references resolve to local files", externalRuntimeEntriesRemaining: 0, unresolvedRuntimeReferences: 0 };
}

try { await fs.access(output); throw new Error(`Refusing to overwrite existing output directory: ${output}`); }
catch (error) { if (!/ENOENT/.test(String(error.code))) throw error; }
const original = await fs.readFile(input, "utf8");
let localized = original;
const tags = [...original.matchAll(/<(link|script)\b[^>]*>/gi)];
for (const match of tags) {
  const tag = match[0];
  const attrs = parseAttributes(tag);
  const isStylesheet = match[1].toLowerCase() === "link" && /\bstylesheet\b/i.test(attrs.get("rel") || "");
  const source = isStylesheet ? attrs.get("href") : match[1].toLowerCase() === "script" ? attrs.get("src") : undefined;
  if (!source || !isRemote(source) || (!isStylesheet && match[1].toLowerCase() !== "script")) continue;
  const item = await materialize(source, isStylesheet ? "css" : "js");
  const sourceSri = verifySri(item.sourceBytes, attrs.get("integrity"));
  const outputSri = verifySri(item.bytes, attrs.get("integrity"));
  item.record.integrity = {
    present: sourceSri.present,
    sourceVerified: sourceSri.verified,
    outputVerified: outputSri.verified,
    // A materialized resource is served from file://. Chromium treats
    // crossorigin (and, for scripts, SRI's CORS mode) as a fetch-mode
    // constraint, which makes otherwise valid local CSS/JS fail with
    // net::ERR_FAILED. The original digest is still verified and recorded,
    // but browser-only network attributes must not be retained locally.
    retained: false,
  };
  let replacement = replaceAttribute(tag, isStylesheet ? "href" : "src", item.record.localPath);
  // The localized tag is same-origin file content, not a remote CDN request.
  // Drop attributes that opt into remote CORS/SRI fetch semantics. Preserve
  // source verification in the manifest instead of attaching it to file://.
  for (const attribute of ["integrity", "crossorigin", "referrerpolicy"]) replacement = removeAttribute(replacement, attribute);
  localized = localized.replace(tag, replacement);
}
await fs.mkdir(output, { recursive: true });
// Keep the candidate independently renderable. These are already-local deck
// resources, copied without rewriting the approved source directory.
await copySiblingDirectory("deck.assets");
await copySiblingDirectory("previews");
await fs.writeFile(path.join(output, path.basename(input)), localized);
await copyNotice("https://cdn.jsdelivr.net/npm/katex@0.16.47/LICENSE", "katex-0.16.47-LICENSE");
await copyNotice("https://cdn.jsdelivr.net/npm/computer-modern@0.1.2/LICENSE", "computer-modern-0.1.2-LICENSE");
manifest.networkSmoke = await networkOffSmoke(path.join(output, path.basename(input)), localized);
await fs.writeFile(path.join(output, "local-dependency-manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(JSON.stringify({ input, output, resources: manifest.resources.length, notices: manifest.notices.length, ...manifest.networkSmoke }, null, 2));
