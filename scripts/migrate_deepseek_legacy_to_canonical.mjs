#!/usr/bin/env node
/**
 * Deterministically wrap the trusted DeepSeek legacy frame array in the
 * canonical model contract. This is deliberately lossless: every legacy
 * field remains on its corresponding canonical frame alongside stable ids.
 */
import fs from "node:fs/promises";
import path from "node:path";

const [inputArg, outputArg] = process.argv.slice(2);
if (!inputArg || !outputArg) {
  console.error("usage: migrate_deepseek_legacy_to_canonical.mjs <legacy-array.json> <new-canonical-model.json>");
  process.exit(2);
}

const input = path.resolve(inputArg);
const output = path.resolve(outputArg);
const exists = async target => fs.access(target).then(() => true).catch(() => false);
if (input === output) throw new Error("input and output must differ");
if (await exists(output)) throw new Error(`refusing to overwrite output: ${output}`);

const legacy = JSON.parse(await fs.readFile(input, "utf8"));
if (!Array.isArray(legacy) || legacy.length !== 81) {
  throw new Error("DeepSeek legacy input must be a top-level array with exactly 81 frames");
}

const groupToSection = {
  model: "model-training",
  deploy: "deployment-systems",
  practice: "comparison-practice",
};
const sections = [
  { id: "model-training", label: "模型与训练" },
  { id: "deployment-systems", label: "部署与系统" },
  { id: "comparison-practice", label: "对比与实践" },
];
const title = legacy[0];
if (!title || title.kind !== "title") throw new Error("legacy frame 1 must be the title frame");

const frames = legacy.map((frame, position) => {
  if (!frame || typeof frame !== "object" || Array.isArray(frame)) throw new Error(`legacy frame ${position + 1} is not an object`);
  if (frame.index !== position + 1) throw new Error(`legacy frame position ${position + 1} has unexpected index ${frame.index}`);
  const section = groupToSection[frame.group];
  if (!section) throw new Error(`legacy frame ${frame.index} uses unsupported group: ${frame.group}`);
  const kind = frame.index === 3 ? "contents" : frame.index >= 75 && frame.index <= 80 ? "references" : frame.kind;
  if (!['title', 'contents', 'section', 'content', 'references', 'closing'].includes(kind)) {
    throw new Error(`legacy frame ${frame.index} uses unsupported kind: ${frame.kind}`);
  }
  return {
    ...frame,
    id: `source-${String(position + 1).padStart(3, "0")}`,
    kind,
    section,
    source: { legacyIndex: frame.index, legacyGroup: frame.group },
    includeIn: position >= 73 && position <= 79 ? ["full"] : ["presentation", "full"],
  };
});

const model = {
  profiles: {
    presentation: { label: "演讲版", description: "正文与结束页，不包含参考资料附录。" },
    full: { label: "完整版", description: "包含全部参考资料附录。" },
  },
  metadata: {
    title: title.title,
    subtitle: title.subtitle || "",
    author: title.author,
    institute: title.institute,
    shortTitle: title.title,
    date: title.date || "",
    source: { format: "deepseek-legacy-array", file: path.basename(input), frames: legacy.length },
  },
  sections,
  frames,
};

await fs.mkdir(path.dirname(output), { recursive: true });
await fs.writeFile(output, `${JSON.stringify(model, null, 2)}\n`, "utf8");
console.log(JSON.stringify({ input, output, sourceFrames: legacy.length, canonicalFrames: frames.length, profiles: Object.keys(model.profiles), presentationFrames: frames.filter(frame => frame.includeIn.includes("presentation")).length, fullFrames: frames.filter(frame => frame.includeIn.includes("full")).length }, null, 2));
