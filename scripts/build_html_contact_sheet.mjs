#!/usr/bin/env node
/**
 * Build numbered HTML contact sheets from cached incremental-QA screenshots
 * or a directory of sequential slide PNGs. It never recaptures frames.
 */
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const usage = `usage: build_html_contact_sheet.mjs <cache-dir|preview-dir> [--output <dir>] [--cols 8] [--thumb-width 240] [--max-per-sheet 48] [--only-miss] [--ids id,id,...] [--label index|id]`;

function fail(message) {
  throw new Error(`${message}\n\n${usage}`);
}

function parseInteger(value, flag, min, max) {
  if (!/^(0|[1-9]\d*)$/.test(value || "")) fail(`${flag} must be a positive integer.`);
  const number = Number(value);
  if (number < min || number > max) fail(`${flag} must be between ${min} and ${max}.`);
  return number;
}

function parseArgs(argv) {
  if (argv.includes("--help") || argv.includes("-h")) {
    console.log(usage);
    process.exit(0);
  }
  const positional = [];
  const options = { cols: 8, thumbWidth: 240, maxPerSheet: 48, onlyMiss: false, ids: null, label: "index", output: null };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--only-miss") { options.onlyMiss = true; continue; }
    if (["--output", "--cols", "--thumb-width", "--max-per-sheet", "--ids", "--label"].includes(arg)) {
      const value = argv[++index];
      if (!value || value.startsWith("--")) fail(`Missing value for ${arg}.`);
      if (arg === "--output") options.output = value;
      if (arg === "--cols") options.cols = parseInteger(value, arg, 1, 16);
      if (arg === "--thumb-width") options.thumbWidth = parseInteger(value, arg, 80, 640);
      if (arg === "--max-per-sheet") options.maxPerSheet = parseInteger(value, arg, 1, 200);
      if (arg === "--ids") options.ids = new Set(value.split(",").map(item => item.trim()).filter(Boolean));
      if (arg === "--label") {
        if (!["index", "id"].includes(value)) fail("--label must be index or id.");
        options.label = value;
      }
      continue;
    }
    if (arg.startsWith("-")) fail(`Unknown option: ${arg}`);
    positional.push(arg);
  }
  if (positional.length !== 1) fail("Provide exactly one cache or preview directory.");
  return { sourceDir: path.resolve(positional[0]), ...options };
}

async function readJSON(file) {
  try { return JSON.parse(await fs.readFile(file, "utf8")); } catch { return null; }
}

async function pngFiles(directory) {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  return entries
    .filter(entry => entry.isFile() && /\.png$/i.test(entry.name))
    .map(entry => ({ name: entry.name, path: path.join(directory, entry.name) }))
    .sort((left, right) => left.name.localeCompare(right.name, "en", { numeric: true, sensitivity: "base" }));
}

async function loadPNG() {
  const require = createRequire(import.meta.url);
  const roots = [
    process.env.CODEX_NODE_MODULES,
    path.join(os.homedir(), ".cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules"),
    path.resolve("node_modules"),
  ].filter(Boolean);
  let entry;
  try { entry = require.resolve("pngjs", { paths: roots }); }
  catch { throw new Error("pngjs is required to compose contact sheets. Set CODEX_NODE_MODULES to a runtime containing it."); }
  const module = await import(pathToFileURL(entry));
  const PNG = module.PNG || module.default?.PNG || module.default;
  if (!PNG?.sync?.read || !PNG?.sync?.write) throw new Error(`Unsupported pngjs module: ${entry}`);
  return PNG;
}

function drawText(image, x, y, text) {
  // Tiny 5x7 bitmap for digits/letters used in labels. Missing glyphs are skipped.
  const glyphs = {
    "0": ["01110","10001","10011","10101","11001","10001","01110"],
    "1": ["00100","01100","00100","00100","00100","00100","01110"],
    "2": ["01110","10001","00001","00010","00100","01000","11111"],
    "3": ["11110","00001","00001","01110","00001","00001","11110"],
    "4": ["00010","00110","01010","10010","11111","00010","00010"],
    "5": ["11111","10000","11110","00001","00001","10001","01110"],
    "6": ["01110","10000","11110","10001","10001","10001","01110"],
    "7": ["11111","00001","00010","00100","01000","01000","01000"],
    "8": ["01110","10001","10001","01110","10001","10001","01110"],
    "9": ["01110","10001","10001","01111","00001","00001","01110"],
    "-": ["00000","00000","00000","11111","00000","00000","00000"],
    ".": ["00000","00000","00000","00000","00000","00100","00100"],
    " ": ["00000","00000","00000","00000","00000","00000","00000"],
    A: ["01110","10001","10001","11111","10001","10001","10001"],
    B: ["11110","10001","10001","11110","10001","10001","11110"],
    C: ["01110","10001","10000","10000","10000","10001","01110"],
    D: ["11100","10010","10001","10001","10001","10010","11100"],
    E: ["11111","10000","10000","11110","10000","10000","11111"],
    F: ["11111","10000","10000","11110","10000","10000","10000"],
    G: ["01110","10001","10000","10111","10001","10001","01110"],
    H: ["10001","10001","10001","11111","10001","10001","10001"],
    I: ["01110","00100","00100","00100","00100","00100","01110"],
    J: ["00111","00010","00010","00010","00010","10010","01100"],
    K: ["10001","10010","10100","11000","10100","10010","10001"],
    L: ["10000","10000","10000","10000","10000","10000","11111"],
    M: ["10001","11011","10101","10101","10001","10001","10001"],
    N: ["10001","11001","10101","10011","10001","10001","10001"],
    O: ["01110","10001","10001","10001","10001","10001","01110"],
    P: ["11110","10001","10001","11110","10000","10000","10000"],
    Q: ["01110","10001","10001","10001","10101","10010","01101"],
    R: ["11110","10001","10001","11110","10100","10010","10001"],
    S: ["01111","10000","10000","01110","00001","00001","11110"],
    T: ["11111","00100","00100","00100","00100","00100","00100"],
    U: ["10001","10001","10001","10001","10001","10001","01110"],
    V: ["10001","10001","10001","10001","10001","01010","00100"],
    W: ["10001","10001","10001","10101","10101","10101","01010"],
    X: ["10001","10001","01010","00100","01010","10001","10001"],
    Y: ["10001","10001","01010","00100","00100","00100","00100"],
    Z: ["11111","00001","00010","00100","01000","10000","11111"],
  };
  let cursor = x;
  for (const raw of String(text).toUpperCase()) {
    const glyph = glyphs[raw] || glyphs["-"];
    for (let row = 0; row < 7; row += 1) {
      for (let col = 0; col < 5; col += 1) {
        if (glyph[row][col] !== "1") continue;
        const px = cursor + col;
        const py = y + row;
        if (px < 0 || py < 0 || px >= image.width || py >= image.height) continue;
        const offset = (py * image.width + px) * 4;
        image.data[offset] = 21;
        image.data[offset + 1] = 38;
        image.data[offset + 2] = 43;
        image.data[offset + 3] = 255;
      }
    }
    cursor += 6;
  }
}

function scaleBilinear(source, width, height) {
  const target = Buffer.alloc(width * height * 4, 255);
  const xRatio = (source.width - 1) / Math.max(width - 1, 1);
  const yRatio = (source.height - 1) / Math.max(height - 1, 1);
  for (let y = 0; y < height; y += 1) {
    const srcY = y * yRatio;
    const y0 = Math.floor(srcY);
    const y1 = Math.min(source.height - 1, y0 + 1);
    const fy = srcY - y0;
    for (let x = 0; x < width; x += 1) {
      const srcX = x * xRatio;
      const x0 = Math.floor(srcX);
      const x1 = Math.min(source.width - 1, x0 + 1);
      const fx = srcX - x0;
      const dst = (y * width + x) * 4;
      for (let channel = 0; channel < 4; channel += 1) {
        const c00 = source.data[(y0 * source.width + x0) * 4 + channel];
        const c10 = source.data[(y0 * source.width + x1) * 4 + channel];
        const c01 = source.data[(y1 * source.width + x0) * 4 + channel];
        const c11 = source.data[(y1 * source.width + x1) * 4 + channel];
        target[dst + channel] = Math.round(c00 * (1 - fx) * (1 - fy) + c10 * fx * (1 - fy) + c01 * (1 - fx) * fy + c11 * fx * fy);
      }
    }
  }
  return { width, height, data: target };
}

function blit(destination, source, left, top) {
  for (let y = 0; y < source.height; y += 1) {
    const dy = top + y;
    if (dy < 0 || dy >= destination.height) continue;
    for (let x = 0; x < source.width; x += 1) {
      const dx = left + x;
      if (dx < 0 || dx >= destination.width) continue;
      const src = (y * source.width + x) * 4;
      const dst = (dy * destination.width + dx) * 4;
      destination.data[dst] = source.data[src];
      destination.data[dst + 1] = source.data[src + 1];
      destination.data[dst + 2] = source.data[src + 2];
      destination.data[dst + 3] = 255;
    }
  }
}

async function framesFromCache(sourceDir) {
  const report = await readJSON(path.join(sourceDir, "report.json"));
  if (!report?.frames) return null;
  const frames = [];
  for (const frame of report.frames) {
    const screenshot = path.join(sourceDir, frame.screenshot || `screenshots/${frame.hash}.png`);
    const miss = frame.cacheHit === false || frame.overflowFailed === true;
    frames.push({
      id: frame.id,
      index: frame.index,
      title: frame.title || "",
      path: screenshot,
      miss,
      cacheHit: Boolean(frame.cacheHit),
    });
  }
  return { kind: "cache", frames, report };
}

async function framesFromPreviews(sourceDir) {
  const files = await pngFiles(sourceDir);
  if (!files.length) fail(`No PNG files found in ${sourceDir}`);
  return {
    kind: "previews",
    frames: files.map((file, index) => ({
      id: path.basename(file.name, path.extname(file.name)),
      index: index + 1,
      title: "",
      path: file.path,
      miss: true,
      cacheHit: false,
    })),
  };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const stat = await fs.stat(options.sourceDir).catch(() => null);
  if (!stat?.isDirectory()) fail(`Source directory is not readable: ${options.sourceDir}`);
  const loaded = await framesFromCache(options.sourceDir) || await framesFromPreviews(options.sourceDir);
  const selectedIds = options.ids;
  const candidates = loaded.frames.filter(frame => {
    if (selectedIds && !selectedIds.has(frame.id) && !selectedIds.has(String(frame.index))) return false;
    if (options.onlyMiss) return frame.miss;
    return true;
  });
  const misses = loaded.frames.filter(frame => frame.miss).map(frame => frame.id);
  if (options.onlyMiss && !candidates.length) {
    console.log(JSON.stringify({
      source: options.sourceDir,
      frames: loaded.frames.length,
      misses,
      missCount: misses.length,
      hits: loaded.frames.length - misses.length,
      sheets: [],
      onlyMiss: true,
    }));
    return;
  }
  const PNG = await loadPNG();
  const outputDir = path.resolve(options.output || path.join(options.sourceDir, "contact-sheets"));
  await fs.mkdir(outputDir, { recursive: true });
  const gap = 12;
  const labelHeight = 18;
  const thumbHeight = Math.round(options.thumbWidth * 720 / 1280);
  const columns = options.cols;
  const sheetFrames = candidates.length ? candidates : loaded.frames;
  const sheets = [];
  for (let start = 0; start < sheetFrames.length; start += options.maxPerSheet) {
    const group = sheetFrames.slice(start, start + options.maxPerSheet);
    const rows = Math.ceil(group.length / columns);
    const width = gap + columns * (options.thumbWidth + gap);
    const height = gap + rows * (thumbHeight + labelHeight + gap);
    const canvas = new PNG({ width, height });
    canvas.data.fill(245);
    for (let index = 0; index < group.length; index += 1) {
      const frame = group[index];
      if (!(await fs.stat(frame.path).catch(() => null))?.isFile()) {
        fail(`Missing screenshot for ${frame.id}: ${frame.path}`);
      }
      const image = PNG.sync.read(await fs.readFile(frame.path));
      const thumb = scaleBilinear(image, options.thumbWidth, thumbHeight);
      const col = index % columns;
      const row = Math.floor(index / columns);
      const left = gap + col * (options.thumbWidth + gap);
      const top = gap + row * (thumbHeight + labelHeight + gap);
      blit(canvas, thumb, left, top);
      const label = options.label === "id" ? `${frame.index} ${frame.id}` : String(frame.index).padStart(2, "0");
      drawText(canvas, left, top + thumbHeight + 5, label);
    }
    const sheetName = `contact-${String(sheets.length + 1).padStart(2, "0")}.png`;
    await fs.writeFile(path.join(outputDir, sheetName), PNG.sync.write(canvas));
    sheets.push(path.join(outputDir, sheetName));
  }
  console.log(JSON.stringify({
    source: options.sourceDir,
    frames: loaded.frames.length,
    misses,
    missCount: misses.length,
    hits: loaded.frames.length - misses.length,
    sheets,
    onlyMiss: options.onlyMiss,
  }));
}

main().catch(error => {
  console.error(`build_html_contact_sheet: ${error.message}`);
  process.exitCode = 1;
});
