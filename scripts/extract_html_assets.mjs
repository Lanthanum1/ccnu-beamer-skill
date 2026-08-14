#!/usr/bin/env node
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

const [inputArg, outputArg, assetsArg] = process.argv.slice(2);

if (!inputArg || !outputArg) {
  console.error("usage: extract_html_assets.mjs <standalone.html> <work.html> [assets-dir]");
  process.exit(2);
}

const inputPath = path.resolve(inputArg);
const outputPath = path.resolve(outputArg);
const assetsDir = path.resolve(assetsArg || path.join(path.dirname(outputPath), "assets"));
const manifestPath = path.join(assetsDir, "asset-manifest.json");

if (inputPath === outputPath) {
  throw new Error("Refusing to overwrite the source HTML; choose a different output path");
}

async function assertMissing(target, label) {
  try {
    await fs.access(target);
    throw new Error(`Refusing to overwrite existing ${label}: ${target}`);
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
}

await assertMissing(outputPath, "HTML output");
await assertMissing(assetsDir, "assets directory");

const extensionForMime = new Map([
  ["image/avif", ".avif"],
  ["image/gif", ".gif"],
  ["image/jpeg", ".jpg"],
  ["image/png", ".png"],
  ["image/svg+xml", ".svg"],
  ["image/webp", ".webp"],
]);

function detectImageMime(bytes) {
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return "image/png";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (bytes.length >= 6 && ["GIF87a", "GIF89a"].includes(bytes.subarray(0, 6).toString("ascii"))) {
    return "image/gif";
  }
  if (bytes.length >= 12 && bytes.subarray(0, 4).toString("ascii") === "RIFF" && bytes.subarray(8, 12).toString("ascii") === "WEBP") {
    return "image/webp";
  }
  const prefix = bytes.subarray(0, Math.min(bytes.length, 512)).toString("utf8").trimStart();
  if (prefix.startsWith("<svg") || /^<\?xml[\s\S]*?<svg\b/i.test(prefix)) {
    return "image/svg+xml";
  }
  return undefined;
}

const sourceHtml = await fs.readFile(inputPath, "utf8");
const dataImagePattern = /(<img\b[^>]*?\bsrc\s*=\s*)(["'])(data:([^;,]+);base64,([A-Za-z0-9+/=\s]+))\2/gi;
const matches = [...sourceHtml.matchAll(dataImagePattern)];

if (matches.length === 0) {
  throw new Error(`No Base64 <img src> resources found in ${inputPath}`);
}

const resources = new Map();
const replacements = [];

for (const match of matches) {
  const declaredMime = match[4].toLowerCase();

  const compactBase64 = match[5].replace(/\s+/g, "");
  const bytes = Buffer.from(compactBase64, "base64");
  if (bytes.length === 0) throw new Error(`Embedded ${declaredMime} image decoded to zero bytes`);

  const detectedMime = detectImageMime(bytes);
  if (!detectedMime) throw new Error(`Unable to identify embedded image declared as ${declaredMime}`);
  const extension = extensionForMime.get(detectedMime);
  if (!extension) throw new Error(`Unsupported detected image MIME type: ${detectedMime}`);

  const digest = crypto.createHash("sha256").update(bytes).digest("hex");
  const filename = `image-${digest.slice(0, 16)}${extension}`;
  const relativeAssetPath = path
    .relative(path.dirname(outputPath), path.join(assetsDir, filename))
    .split(path.sep).join("/");

  const previous = resources.get(digest);
  if (previous && (previous.detectedMime !== detectedMime || !previous.bytes.equals(bytes))) {
    throw new Error(`SHA-256 collision or inconsistent detected MIME type for ${digest}`);
  }
  if (!previous) {
    resources.set(digest, {
      digest,
      filename,
      detectedMime,
      declaredMimes: new Set(),
      bytes,
      uses: 0,
    });
  }
  resources.get(digest).declaredMimes.add(declaredMime);
  resources.get(digest).uses += 1;

  replacements.push({
    start: match.index,
    end: match.index + match[0].length,
    value: `${match[1]}${match[2]}${relativeAssetPath}${match[2]}`,
  });
}

let workHtml = sourceHtml;
for (const replacement of replacements.reverse()) {
  workHtml = workHtml.slice(0, replacement.start) + replacement.value + workHtml.slice(replacement.end);
}

await fs.mkdir(path.dirname(outputPath), { recursive: true });
await fs.mkdir(assetsDir, { recursive: false });

for (const resource of resources.values()) {
  await fs.writeFile(path.join(assetsDir, resource.filename), resource.bytes, { flag: "wx" });
}

const manifest = {
  version: 1,
  source: path.relative(path.dirname(manifestPath), inputPath).split(path.sep).join("/"),
  output: path.relative(path.dirname(manifestPath), outputPath).split(path.sep).join("/"),
  embeddedReferences: matches.length,
  uniqueAssets: resources.size,
  sourceBytes: Buffer.byteLength(sourceHtml),
  outputBytes: Buffer.byteLength(workHtml),
  assets: [...resources.values()].map(({ digest, filename, detectedMime, declaredMimes, bytes, uses }) => ({
    file: filename,
    declaredMimes: [...declaredMimes],
    detectedMime,
    declarationMatchesBytes: declaredMimes.size === 1 && declaredMimes.has(detectedMime),
    sha256: digest,
    bytes: bytes.length,
    uses,
  })),
};

await fs.writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, { flag: "wx" });
await fs.writeFile(outputPath, workHtml, { flag: "wx" });

console.log(JSON.stringify({
  input: inputPath,
  output: outputPath,
  assets: assetsDir,
  manifest: manifestPath,
  embeddedReferences: matches.length,
  uniqueAssets: resources.size,
  sourceBytes: manifest.sourceBytes,
  outputBytes: manifest.outputBytes,
}, null, 2));
