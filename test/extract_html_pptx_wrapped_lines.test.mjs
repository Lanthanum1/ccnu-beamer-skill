#!/usr/bin/env node
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const temp = await mkdtemp(path.join(os.tmpdir(), "ccnu-wrapped-cjk-"));
try {
  const output = path.join(temp, "layout.json");
  const fixture = path.join(here, "fixtures", "html-pptx", "wrapped-cjk.html");
  const extractor = path.join(root, "scripts", "extract_html_pptx_layout.mjs");
  const result = spawnSync(process.execPath, [extractor, fixture, output], { cwd: root, encoding: "utf8", timeout: 120000 });
  assert.equal(result.status, 0, `extractor stdout:\n${result.stdout}\nstderr:\n${result.stderr}`);
  const layout = JSON.parse(await readFile(output, "utf8"));
  const item = layout.frames[0].paint.find(entry => entry.kind === "text" && entry.text?.includes("降低比特数"));
  assert.ok(item, "wrapped CJK paragraph must remain an editable text item");
  assert.ok(item.lines.length >= 2, "wrapped single-script CJK must emit multiple visual lines");
  assert.equal(item.lines.map(line => line.text).join(""), item.text, "visual-line text must concatenate exactly to the source text");
  assert.ok(item.lines.every(line => line.rect.width <= 342), "no extracted visual line may use the multi-line union width");
  console.log("Wrapped CJK visual-line extraction fixture passed");
} finally {
  await rm(temp, { recursive: true, force: true });
}
