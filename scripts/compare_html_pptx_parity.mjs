#!/usr/bin/env node
/**
 * Pixel-for-pixel parity report for rendered HTML and PPTX slide PNGs.
 *
 * This intentionally does not align, crop, or mask either image: every source
 * pixel participates in the statistics and in the generated visual evidence.
 */
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { createRequire } from "node:module";

const WIDTH = 1280;
const HEIGHT = 720;
const DEFAULT_CHROME_TOP = 72;
const DEFAULT_CHROME_BOTTOM = 48;
const THRESHOLDS = [0, 1, 8, 32];
const usage = `usage: compare_html_pptx_parity.mjs <reference-png-dir> <candidate-png-dir> --output-dir <new-directory> [--chrome-top <pixels>] [--chrome-bottom <pixels>] [--evidence failures|worst:N|all]

Compares direct PNG files in lexical filename order. The directories must have
the same non-zero PNG count; every image must be exactly 1280x720. The output
directory must not exist. Every pair always receives the same raw, equal-canvas
RGBA metrics and a difference bounding box in parity.json and triage.json. By
default (--evidence all), every slide also receives slide-###-diff.png
(per-channel absolute difference) and slide-###-overlay.png (a 50/50
source-pixel overlay), preserving the original full-evidence behavior.

Use --evidence failures to persist images only for slides with any raw RGBA
difference, or --evidence worst:N to persist the N slides with the largest raw
changed-pixel fraction (ties use MAE, maximum channel delta, then slide order).
No registration, cropping, masking, threshold-based suppression, or image
alignment is used. The fixed-chrome regions are the top 72px and bottom 48px
by default; use the two options above when the deck has a different fixed
header/footer height.`;

function fail(message) {
  throw new Error(`${message}\n\n${usage}`);
}

function parseInteger(value, flag, minimum, maximum) {
  if (!/^(0|[1-9]\d*)$/.test(value || "")) fail(`${flag} must be an integer.`);
  const number = Number(value);
  if (number < minimum || number > maximum) fail(`${flag} must be between ${minimum} and ${maximum}.`);
  return number;
}

function parseEvidence(value) {
  if (value === "all" || value === "failures") return { mode: value, count: null };
  const match = /^worst:([1-9]\d*)$/.exec(value || "");
  if (match) return { mode: "worst", count: Number(match[1]) };
  fail("--evidence must be all, failures, or worst:N (where N is a positive integer).");
}

function parseArgs(argv) {
  if (argv.includes("--help") || argv.includes("-h")) {
    console.log(usage);
    process.exit(0);
  }
  const positional = [];
  let outputDir;
  let chromeTop = DEFAULT_CHROME_TOP;
  let chromeBottom = DEFAULT_CHROME_BOTTOM;
  let evidence = { mode: "all", count: null };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--output-dir" || arg === "--chrome-top" || arg === "--chrome-bottom" || arg === "--evidence") {
      const value = argv[++index];
      if (!value || value.startsWith("--")) fail(`Missing value for ${arg}.`);
      if (arg === "--output-dir") outputDir = value;
      if (arg === "--chrome-top") chromeTop = parseInteger(value, arg, 0, HEIGHT);
      if (arg === "--chrome-bottom") chromeBottom = parseInteger(value, arg, 0, HEIGHT);
      if (arg === "--evidence") evidence = parseEvidence(value);
    } else if (arg.startsWith("-")) {
      fail(`Unknown option: ${arg}`);
    } else {
      positional.push(arg);
    }
  }
  if (positional.length !== 2 || !outputDir) fail("Provide two PNG directories and --output-dir.");
  if (chromeTop + chromeBottom >= HEIGHT) fail("Fixed chrome must leave at least one content row.");
  return { referenceDir: path.resolve(positional[0]), candidateDir: path.resolve(positional[1]), outputDir: path.resolve(outputDir), chromeTop, chromeBottom, evidence };
}

async function directory(pathname, label) {
  const stat = await fs.stat(pathname).catch(() => null);
  if (!stat?.isDirectory()) fail(`${label} is not a readable directory: ${pathname}`);
}

async function pngFiles(directoryPath) {
  const entries = await fs.readdir(directoryPath, { withFileTypes: true });
  return entries
    .filter(entry => entry.isFile() && /\.png$/i.test(entry.name))
    .map(entry => ({ name: entry.name, path: path.join(directoryPath, entry.name) }))
    .sort((left, right) => left.name.localeCompare(right.name, "en", { numeric: true, sensitivity: "base" }));
}

function containedBy(child, parent) {
  const relative = path.relative(parent, child);
  return relative === "" || (!relative.startsWith(`..${path.sep}`) && relative !== "..");
}

function boundingBox() {
  return { left: WIDTH, top: HEIGHT, right: -1, bottom: -1 };
}

function finalBox(box) {
  if (box.right < box.left) return null;
  return { x: box.left, y: box.top, width: box.right - box.left + 1, height: box.bottom - box.top + 1 };
}

function newStats() {
  return {
    pixels: 0,
    channelAbsoluteSum: 0,
    maxChannelAbsoluteDifference: 0,
    changedPixels: Object.fromEntries(THRESHOLDS.map(threshold => [threshold, 0])),
  };
}

function record(stats, deltas) {
  const maximum = Math.max(...deltas);
  stats.pixels += 1;
  stats.channelAbsoluteSum += deltas.reduce((sum, value) => sum + value, 0);
  stats.maxChannelAbsoluteDifference = Math.max(stats.maxChannelAbsoluteDifference, maximum);
  for (const threshold of THRESHOLDS) if (maximum > threshold) stats.changedPixels[threshold] += 1;
}

function finishStats(stats) {
  const changedFraction = Object.fromEntries(THRESHOLDS.map(threshold => [
    `gt_${threshold}`,
    stats.pixels ? stats.changedPixels[threshold] / stats.pixels : 0,
  ]));
  return {
    pixels: stats.pixels,
    mae: stats.pixels ? stats.channelAbsoluteSum / (stats.pixels * 4) : 0,
    maxChannelAbsoluteDifference: stats.maxChannelAbsoluteDifference,
    changedPixels: Object.fromEntries(THRESHOLDS.map(threshold => [`gt_${threshold}`, stats.changedPixels[threshold]])),
    changedFraction,
  };
}

const require = createRequire(import.meta.url);
const moduleRoots = [
  process.env.CODEX_NODE_MODULES,
  path.join(os.homedir(), ".cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules"),
  path.resolve("node_modules"),
].filter(Boolean);

async function loadPNG() {
  let entry;
  try { entry = require.resolve("pngjs", { paths: moduleRoots }); }
  catch { throw new Error("pngjs is required to read and write parity PNGs. Set CODEX_NODE_MODULES to a directory containing it."); }
  const module = await import(entry);
  const PNG = module.PNG || module.default?.PNG || module.default;
  if (!PNG?.sync?.read || !PNG?.sync?.write) throw new Error(`Unsupported pngjs module: ${entry}`);
  return PNG;
}

async function readPNG(PNG, filename) {
  let image;
  try { image = PNG.sync.read(await fs.readFile(filename)); }
  catch (error) { throw new Error(`Cannot decode PNG ${filename}: ${error.message}`); }
  if (image.width !== WIDTH || image.height !== HEIGHT) {
    throw new Error(`Expected ${WIDTH}x${HEIGHT} PNG, got ${image.width}x${image.height}: ${filename}`);
  }
  return image;
}

async function writePNG(PNG, filename, data) {
  const image = new PNG({ width: WIDTH, height: HEIGHT });
  image.data = data;
  await fs.writeFile(filename, PNG.sync.write(image));
}

function evidenceCandidates(slides, evidence) {
  if (evidence.mode === "all") return slides;
  if (evidence.mode === "failures") return slides.filter(slide => slide.changedPixels.gt_0 > 0);
  return [...slides]
    .sort((left, right) => (
      right.changedFraction.gt_0 - left.changedFraction.gt_0 ||
      right.mae - left.mae ||
      right.maxChannelAbsoluteDifference - left.maxChannelAbsoluteDifference ||
      left.slide - right.slide
    ))
    .slice(0, Math.min(evidence.count, slides.length));
}

async function writeEvidence(PNG, outputDir, slides) {
  for (const slide of slides) {
    const [reference, candidate] = await Promise.all([readPNG(PNG, slide.reference.path), readPNG(PNG, slide.candidate.path)]);
    const diff = Buffer.alloc(WIDTH * HEIGHT * 4);
    const overlay = Buffer.alloc(WIDTH * HEIGHT * 4);
    for (let offset = 0; offset < diff.length; offset += 4) {
      for (let channel = 0; channel < 4; channel += 1) {
        diff[offset + channel] = Math.abs(reference.data[offset + channel] - candidate.data[offset + channel]);
        overlay[offset + channel] = Math.round((reference.data[offset + channel] + candidate.data[offset + channel]) / 2);
      }
    }
    await Promise.all([
      writePNG(PNG, path.join(outputDir, slide.diffImage), diff),
      writePNG(PNG, path.join(outputDir, slide.overlayImage), overlay),
    ]);
  }
}

function compactSlide(slide) {
  return {
    slide: slide.slide,
    reference: slide.reference.filename,
    candidate: slide.candidate.filename,
    mae: slide.mae,
    maxChannelAbsoluteDifference: slide.maxChannelAbsoluteDifference,
    changedPixelsGt0: slide.changedPixels.gt_0,
    changedFractionGt0: slide.changedFraction.gt_0,
    diffBoundingBox: slide.diffBoundingBox,
    evidence: slide.evidence,
  };
}

const stableJSON = value => `${JSON.stringify(value, null, 2)}\n`;

async function main() {
  const options = parseArgs(process.argv.slice(2));
  await directory(options.referenceDir, "Reference input");
  await directory(options.candidateDir, "Candidate input");
  if (options.referenceDir === options.candidateDir) fail("Reference and candidate directories must be different.");
  if (options.outputDir === path.parse(options.outputDir).root || containedBy(options.outputDir, options.referenceDir) || containedBy(options.outputDir, options.candidateDir)) {
    fail("Output directory must be a new directory outside both input directories and cannot be a filesystem root.");
  }
  if (await fs.lstat(options.outputDir).catch(() => null)) fail(`Output directory already exists: ${options.outputDir}`);

  const [referenceFiles, candidateFiles] = await Promise.all([pngFiles(options.referenceDir), pngFiles(options.candidateDir)]);
  if (!referenceFiles.length) fail(`No direct PNG files found in ${options.referenceDir}`);
  if (referenceFiles.length !== candidateFiles.length) fail(`PNG counts differ: reference=${referenceFiles.length}, candidate=${candidateFiles.length}`);

  const PNG = await loadPNG();
  // Create only after all preconditions which do not require decoding have passed.
  await fs.mkdir(options.outputDir, { recursive: false });
  const slides = [];
  const total = newStats();
  try {
    for (let index = 0; index < referenceFiles.length; index += 1) {
      const [reference, candidate] = await Promise.all([readPNG(PNG, referenceFiles[index].path), readPNG(PNG, candidateFiles[index].path)]);
      const slideStats = newStats();
      const chromeStats = newStats();
      const contentStats = newStats();
      const box = boundingBox();
      for (let y = 0; y < HEIGHT; y += 1) for (let x = 0; x < WIDTH; x += 1) {
        const offset = (y * WIDTH + x) * 4;
        const deltas = [0, 1, 2, 3].map(channel => Math.abs(reference.data[offset + channel] - candidate.data[offset + channel]));
        record(slideStats, deltas);
        record(total, deltas);
        record(y < options.chromeTop || y >= HEIGHT - options.chromeBottom ? chromeStats : contentStats, deltas);
        if (Math.max(...deltas) > 0) {
          box.left = Math.min(box.left, x); box.right = Math.max(box.right, x);
          box.top = Math.min(box.top, y); box.bottom = Math.max(box.bottom, y);
        }
      }
      const number = String(index + 1).padStart(3, "0");
      const diffName = `slide-${number}-diff.png`;
      const overlayName = `slide-${number}-overlay.png`;
      slides.push({
        slide: index + 1,
        reference: { filename: referenceFiles[index].name, path: referenceFiles[index].path },
        candidate: { filename: candidateFiles[index].name, path: candidateFiles[index].path },
        diffImage: diffName,
        overlayImage: overlayName,
        ...finishStats(slideStats),
        diffBoundingBox: finalBox(box),
        fixedChrome: finishStats(chromeStats),
        content: finishStats(contentStats),
      });
    }
    const evidenceSlides = evidenceCandidates(slides, options.evidence);
    const selectedSlides = new Set(evidenceSlides.map(slide => slide.slide));
    for (const slide of slides) {
      const selected = selectedSlides.has(slide.slide);
      slide.evidence = selected
        ? { persisted: true, diffImage: slide.diffImage, overlayImage: slide.overlayImage }
        : { persisted: false, diffImage: null, overlayImage: null };
      if (!selected) {
        slide.diffImage = null;
        slide.overlayImage = null;
      }
    }
    await writeEvidence(PNG, options.outputDir, evidenceSlides);
    const report = {
      version: 2,
      generatedAt: new Date().toISOString(),
      comparison: "Raw, same-coordinate RGBA pixel comparison. No registration, cropping, masking, or threshold-based suppression was applied.",
      dimensions: { width: WIDTH, height: HEIGHT },
      pairing: "Direct PNG files sorted by locale-aware lexical filename order; matching names are reported but are not required.",
      fixedChromeRegions: { top: { x: 0, y: 0, width: WIDTH, height: options.chromeTop }, bottom: { x: 0, y: HEIGHT - options.chromeBottom, width: WIDTH, height: options.chromeBottom } },
      thresholds: THRESHOLDS.map(threshold => ({ key: `gt_${threshold}`, rule: `A pixel changes when any RGBA channel differs by more than ${threshold}.` })),
      inputs: { referenceDir: options.referenceDir, candidateDir: options.candidateDir, slideCount: slides.length },
      evidence: {
        requested: options.evidence.mode === "worst" ? `worst:${options.evidence.count}` : options.evidence.mode,
        persistedSlideCount: evidenceSlides.length,
        persistedSlides: evidenceSlides.map(slide => slide.slide),
        selection: "Raw metrics are calculated for every equal-canvas pair. Evidence selection changes only persisted diff/overlay files, never the comparison inputs or metrics.",
      },
      overall: finishStats(total),
      slides,
    };
    await fs.writeFile(path.join(options.outputDir, "parity.json"), stableJSON(report));
    const triage = {
      version: 1,
      generatedAt: report.generatedAt,
      comparison: report.comparison,
      inputs: { slideCount: slides.length, referenceDir: options.referenceDir, candidateDir: options.candidateDir },
      evidence: report.evidence,
      overall: report.overall,
      differingSlideCount: slides.filter(slide => slide.changedPixels.gt_0 > 0).length,
      identicalSlideCount: slides.filter(slide => slide.changedPixels.gt_0 === 0).length,
      worstSlides: [...slides]
        .sort((left, right) => right.changedFraction.gt_0 - left.changedFraction.gt_0 || right.mae - left.mae || left.slide - right.slide)
        .slice(0, Math.min(10, slides.length))
        .map(compactSlide),
      slides: slides.map(compactSlide),
    };
    await fs.writeFile(path.join(options.outputDir, "triage.json"), stableJSON(triage));
  } catch (error) {
    // Keep the partially generated evidence rather than deleting user-visible
    // files; the error names the bad input and the output remains isolated.
    throw error;
  }
}

main().catch(error => {
  console.error(`compare_html_pptx_parity: ${error.message}`);
  process.exitCode = 1;
});
