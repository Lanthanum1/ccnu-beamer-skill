#!/usr/bin/env node
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const temp = await mkdtemp(path.join(os.tmpdir(), "ccnu-shared-layout-"));
try {
  const modelPath = path.join(temp, "model.json");
  const outputPath = path.join(temp, "deck.html");
  await writeFile(path.join(temp, "fixture.svg"), '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="white"/><circle cx="200" cy="150" r="100" fill="#398297"/></svg>');
  await writeFile(modelPath, JSON.stringify({
    metadata: { title: "Fixture", subtitle: "", author: "A", institute: "I", shortTitle: "F", date: "2026年8月23日" },
    sections: [{ id: "s", label: "S" }],
    frames: [
      { id: "decision", kind: "content", section: "s", title: "Decision", components: [{ type: "decision", columns: [
        { label: "A", values: ["1"] }, { label: "B", values: ["2"] }, { label: "C", values: ["3"] },
      ] }] },
      { id: "closing", kind: "closing", section: "s", title: "Thanks", subtitle: "Questions", components: [] },
      { id: "cropped-image", kind: "content", section: "s", title: "Cropped", layout: { preset: "split", ratio: 0.6 }, components: [
        { type: "text", text: "Copy" },
        { type: "image", role: "primary", fit: "cover", aspectRatio: 1.3, src: "fixture.svg", alt: "Diagram", caption: "Diagram" },
      ] },
    ],
  }));
  const result = spawnSync(process.execPath, [path.join(root, "scripts/build_html.mjs"), modelPath, outputPath, path.join(root, "assets/logo/CCNU.jpg")], { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const html = await readFile(outputPath, "utf8");
  assert.match(html, /class="decision" style="--decision-cols:3"/);
  assert.match(html, /class="frame frame-kind-closing closing-frame"/);
  assert.match(html, /<div class="closing-body"><img class="closing-seal"[^>]+><h1>Thanks<\/h1><\/div>/);
  const closing = html.match(/<section class="frame frame-kind-closing closing-frame"[\s\S]*?<\/section>/)?.[0] || "";
  assert.ok(closing);
  assert.doesNotMatch(closing, /class="frame-title"/);
  assert.match(html, /\.components\.layout-text\{grid-auto-rows:max-content;align-content:center\}/);
  assert.match(html, /\.layout-text:has\(\.table-wrap:only-child\) \.table-wrap\{height:auto;align-self:center\}/);
  assert.match(html, /\.layout-text:has\(\.table-wrap:only-child\) \.table-wrap\{border:0\}/);
  assert.match(html, /\.layout-text:has\(\.table-wrap:only-child\) :is\(th,td\)\{padding-block:2\.4dvh\}/);
  assert.match(html, /class="image-fit-cover" data-image-fit="cover"[^>]+style="--image-aspect:1\.3"/);
  assert.match(html, /\.layout-split-visuals>\.image-panel>\.image-fit-cover\{[^}]*object-fit:cover/);
  console.log("Shared HTML layout and closing fixtures passed");
} finally {
  await rm(temp, { recursive: true, force: true });
}
