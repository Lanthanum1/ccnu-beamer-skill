#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";

function fail(message) {
  console.error(`slide-model: ${message}`);
  process.exitCode = 2;
}

const input = process.argv[2];
if (!input) {
  fail("usage: validate_slide_model.mjs <slide-model.json>");
} else {
  const absolute = path.resolve(input);
  const model = JSON.parse(await fs.readFile(absolute, "utf8"));
  const errors = [];
  if (!model || typeof model !== "object" || Array.isArray(model)) errors.push("root must be an object");
  if (!model.metadata?.title) errors.push("metadata.title is required");
  if (!model.metadata?.author) errors.push("metadata.author is required");
  if (!model.metadata?.institute) errors.push("metadata.institute is required");
  if (!Array.isArray(model.sections) || model.sections.length === 0) errors.push("sections must be a non-empty array");
  if (!Array.isArray(model.frames) || model.frames.length === 0) errors.push("frames must be a non-empty array");

  const sectionIds = new Set();
  for (const [index, section] of (model.sections || []).entries()) {
    if (!section?.id || !section?.label) errors.push(`sections[${index}] requires id and label`);
    if (sectionIds.has(section.id)) errors.push(`duplicate section id: ${section.id}`);
    sectionIds.add(section.id);
  }

  const frameIds = new Set();
  const allowedKinds = new Set(["title", "contents", "section", "content", "references", "closing"]);
  for (const [index, frame] of (model.frames || []).entries()) {
    if (!frame?.id) errors.push(`frames[${index}].id is required`);
    if (frameIds.has(frame.id)) errors.push(`duplicate frame id: ${frame.id}`);
    frameIds.add(frame.id);
    if (!allowedKinds.has(frame?.kind)) errors.push(`frames[${index}].kind is invalid`);
    if (!sectionIds.has(frame?.section)) errors.push(`frames[${index}].section does not match a section id`);
    if (typeof frame?.title !== "string") errors.push(`frames[${index}].title is required`);
    for (const [componentIndex, component] of (frame.components || []).entries()) {
      if (!component?.type) errors.push(`frames[${index}].components[${componentIndex}].type is required`);
    }
  }

  if (errors.length) {
    errors.forEach(fail);
  } else {
    console.log(JSON.stringify({
      file: absolute,
      sections: model.sections.length,
      frames: model.frames.length,
      uniqueFrameIds: frameIds.size,
      status: "valid",
    }, null, 2));
  }
}
