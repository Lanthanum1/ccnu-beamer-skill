#!/usr/bin/env node
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const validator = path.join(root, "scripts", "validate_html_incremental.mjs");
const fixtures = path.join(here, "fixtures", "html-composition");

async function runFixture(filename, expectedStatus) {
  const temp = await mkdtemp(path.join(os.tmpdir(), "ccnu-composition-"));
  try {
    const cache = path.join(temp, "qa");
    const result = spawnSync(process.execPath, [validator, path.join(fixtures, filename), "--cache-dir", cache, "--full"], {
      cwd: root,
      encoding: "utf8",
      timeout: 120000,
    });
    assert.equal(result.status, expectedStatus, `${filename} stdout:\n${result.stdout}\nstderr:\n${result.stderr}`);
    return JSON.parse(await readFile(path.join(cache, "report.json"), "utf8"));
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

const passing = await runFixture("passing.html", 0);
assert.equal(passing.composition.failureCount, 0, "passing fixtures must not trip composition checks");
assert.equal(passing.overflow.failureCount, 0, "passing fixtures must not overflow");
assert.deepEqual(
  passing.composition.frames.filter(frame => ["title", "section", "closing"].includes(frame.kind)).map(frame => frame.failures),
  [[], [], []],
  "intentional title, section, and closing whitespace must remain exempt",
);
assert.equal(passing.composition.frames.find(frame => frame.id === "narrow").narrow, true, "explicit narrow layout must be recorded");

const failing = await runFixture("failing.html", 1);
const reasons = new Set(failing.composition.failures.map(failure => failure.reason));
for (const reason of [
  "content-underoccupied",
  "unintended-overlap",
  "unintended-containment",
  "image-caption-missing",
  "formula-visual-collision",
  "body-font-too-small",
  "footer-intrusion",
  "rail-intrusion",
  "section-visual-center-offset",
  "split-text-safety-gutter",
  "fragmented-text-stack",
  "semantic-container-underfilled",
  "wide-primary-visual-underallocated",
  "primary-visual-ink-underused",
]) assert.ok(reasons.has(reason), `expected deliberate failure: ${reason}`);

console.log("HTML composition validation fixtures passed");
