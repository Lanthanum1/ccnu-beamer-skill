import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_PROFILE = path.join(HERE, "metrics-profiles/ccnu-text-metrics.v1.json");
const SCHEMA = "ccnu-pptx-text-metrics/v1";

function round(value, digits = 3) {
  const factor = 10 ** digits;
  return Math.round(Number(value) * factor) / factor;
}

function normaliseFace(value) {
  return String(value || "").split(",")[0].trim().replace(/^["']|["']$/g, "") || "unknown";
}

function normaliseWeight(value) {
  const numeric = Number.parseInt(value, 10);
  if (Number.isFinite(numeric)) return String(numeric);
  const token = String(value || "400").toLowerCase();
  if (token === "bold") return "700";
  if (token === "normal") return "400";
  return "400";
}

function cssPixels(value, fallback = 0) {
  const pixels = Number.parseFloat(value);
  return Number.isFinite(pixels) ? pixels : fallback;
}

function metricsKey({
  sourceEngine = "chromium",
  sourceVersion = "unspecified",
  targetEngine = "@oai/artifact-tool",
  targetVersion = "unspecified",
  typeface,
  weight = "400",
  style = "normal",
  sizePx,
  lineHeight = "normal",
  letterSpacingPx = 0,
  script = "mixed",
  wrap = "none",
} = {}) {
  return [
    "v1",
    sourceEngine,
    sourceVersion,
    targetEngine,
    targetVersion,
    normaliseFace(typeface),
    normaliseWeight(weight),
    String(style || "normal"),
    String(round(sizePx, 2)),
    String(lineHeight ?? "normal"),
    String(round(letterSpacingPx, 3)),
    String(script || "mixed"),
    String(wrap || "none"),
  ].join("|");
}

function loadMetricsProfile(file = process.env.CCNU_PPTX_METRICS_PROFILE || DEFAULT_PROFILE) {
  const text = fs.readFileSync(file, "utf8");
  const profile = JSON.parse(text);
  if (profile.schema !== SCHEMA) throw new Error(`Unsupported metrics-profile schema: ${profile.schema || "missing"}`);
  const byKey = new Map();
  for (const entry of profile.entries || []) {
    if (!entry?.key || entry.status !== "approved") continue;
    byKey.set(entry.key, entry);
  }
  return { file, profile, byKey };
}

let cached = null;
function defaultProfile() {
  cached ||= loadMetricsProfile();
  return cached;
}

export function lookupTextMetrics(style = {}, {
  typeface,
  script = "mixed",
  wrap = "none",
  sourceEngine,
  sourceVersion,
  targetEngine,
  targetVersion,
  profile = defaultProfile(),
} = {}) {
  const sizePx = cssPixels(style.fontSize, 20);
  const key = metricsKey({
    sourceEngine: sourceEngine || profile.profile.source?.engine || "chromium",
    sourceVersion: sourceVersion || process.env.CCNU_PPTX_SOURCE_VERSION || profile.profile.source?.version || "unspecified",
    targetEngine: targetEngine || profile.profile.target?.engine || "@oai/artifact-tool",
    targetVersion: targetVersion || process.env.CCNU_PPTX_TARGET_VERSION || profile.profile.target?.version || "unspecified",
    typeface: typeface || style.fontFamilyActual || style.fontFamily,
    weight: style.fontWeight,
    style: style.fontStyle,
    sizePx,
    lineHeight: style.lineHeight,
    letterSpacingPx: cssPixels(style.letterSpacing, 0),
    script,
    wrap,
  });
  const entry = profile.byKey.get(key) || null;
  return { key, entry, sizePx };
}

export function applyTextMetrics(lineRect, lookup, { usedKeys } = {}) {
  usedKeys?.add(lookup.key);
  const originAdjustmentPx = lookup.entry?.originAdjustmentPx ?? 0;
  const extraWidthPx = lookup.entry?.frameEnvelopePx?.extraWidth ?? 0;
  const extraHeightPx = lookup.entry?.frameEnvelopePx?.extraHeight ?? 0;
  return {
    left: lineRect.left,
    top: lineRect.top + originAdjustmentPx,
    width: Math.max(lineRect.width + extraWidthPx, 2),
    height: Math.max(lineRect.height + extraHeightPx, Number.parseFloat(lookup.entry?.frameEnvelopePx?.minHeight) || lineRect.height),
    key: lookup.key,
    profileHit: Boolean(lookup.entry),
  };
}

export { metricsKey, loadMetricsProfile, DEFAULT_PROFILE, SCHEMA };
