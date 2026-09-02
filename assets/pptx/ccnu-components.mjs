import { applyTextMetrics, lookupTextMetrics } from "./metrics-profile.mjs";
export const CCNU_COLORS = Object.freeze({
  primary: "#398297",
  medium: "#398297",
  dark: "#1D414B",
  active: "#2E6879",
  pale: "#EAF3F5",
  ink: "#15262B",
  muted: "#52676E",
  white: "#FFFFFF",
  rule: "#CBDCDF",
  warning: "#D94A2B",
  positive: "#2C8C78",
});

export const CCNU_FONT = "STKaiti";
export const CCNU_FONT_LATIN = "Latin Modern Roman";
export const CCNU_FONT_MONO = "Menlo";

export function addEditableShape(slide, name, geometry, position, fill, line = "none") {
  return slide.shapes.add({
    name,
    geometry,
    position,
    fill,
    line: line === "none"
      ? { style: "solid", fill: "none", width: 0 }
      : typeof line === "object" && line.fill
        ? line
        : { style: "solid", fill: line, width: 1 },
  });
}

export function addEditableText(slide, name, text, position, options = {}) {
  const shape = addEditableShape(slide, name, "textbox", position, "none");
  shape.text = String(text ?? "");
  shape.text.style = {
    typeface: options.typeface || CCNU_FONT,
    fontSize: options.fontSize || 22,
    color: cssColorWithOpacity(options.color || CCNU_COLORS.ink, options.opacity),
    bold: Boolean(options.bold),
    italic: Boolean(options.italic),
    underline: options.underline || "none",
    characterSpacing: options.characterSpacing,
    alignment: options.alignment || "left",
    verticalAlignment: options.verticalAlignment || "middle",
    autoFit: options.autoFit || "shrinkText",
    wrap: options.wrap || "square",
    insets: options.insets || { top: 0, right: 0, bottom: 0, left: 0 },
  };
  return shape;
}

function gridRects(frame, count, columns, gap) {
  const rows = Math.ceil(count / columns);
  const width = (frame.width - gap * (columns - 1)) / columns;
  const height = (frame.height - gap * (rows - 1)) / rows;
  return Array.from({ length: count }, (_, index) => ({
    left: frame.left + (index % columns) * (width + gap),
    top: frame.top + Math.floor(index / columns) * (height + gap),
    width,
    height,
  }));
}

export function addCardGrid(slide, {
  cards,
  frame,
  columns = Math.min(3, cards.length),
  gap = 14,
  name = "card-grid",
} = {}) {
  const variants = {
    default: { fill: "#F8FBFC", line: "#BFD3D9" },
    positive: { fill: "#F1F8F6", line: "#A8CEC3" },
    warning: { fill: "#FDF4F1", line: "#E4AA9C" },
  };
  gridRects(frame, cards.length, columns, gap).forEach((rect, index) => {
    const card = cards[index];
    const variant = variants[card.variant] || variants.default;
    addEditableShape(slide, `${name}-${index + 1}`, "rect", rect, variant.fill, variant.line);
    addEditableText(
      slide,
      `${name}-${index + 1}-title`,
      card.title,
      { left: rect.left + 14, top: rect.top + 9, width: rect.width - 28, height: 30 },
      { fontSize: 20, color: CCNU_COLORS.dark, bold: true, verticalAlignment: "top" },
    );
    addEditableText(
      slide,
      `${name}-${index + 1}-body`,
      card.body,
      { left: rect.left + 14, top: rect.top + 41, width: rect.width - 28, height: rect.height - 50 },
      { fontSize: 18, verticalAlignment: "top" },
    );
  });
}

export function addCallout(slide, {
  label,
  text,
  frame,
  variant = "definition",
  name = "callout",
} = {}) {
  const styles = {
    definition: { fill: CCNU_COLORS.pale, accent: CCNU_COLORS.primary },
    takeaway: { fill: "#EDF7F4", accent: CCNU_COLORS.positive },
    warning: { fill: "#FDF1ED", accent: CCNU_COLORS.warning },
  };
  const style = styles[variant] || styles.definition;
  addEditableShape(slide, name, "rect", frame, style.fill);
  addEditableShape(slide, `${name}-accent`, "rect", { ...frame, width: 5 }, style.accent);
  addEditableText(
    slide,
    `${name}-label`,
    label,
    { left: frame.left + 17, top: frame.top + 7, width: frame.width - 29, height: 28 },
    { fontSize: 19, color: CCNU_COLORS.dark, bold: true, verticalAlignment: "top" },
  );
  addEditableText(
    slide,
    `${name}-body`,
    text,
    { left: frame.left + 17, top: frame.top + 36, width: frame.width - 29, height: frame.height - 43 },
    { fontSize: 18, verticalAlignment: "top" },
  );
}

export function addStats(slide, {
  stats,
  frame,
  columns = stats.length,
  gap = 12,
  name = "stats",
} = {}) {
  gridRects(frame, stats.length, columns, gap).forEach((rect, index) => {
    const stat = stats[index];
    addEditableShape(slide, `${name}-${index + 1}`, "rect", rect, "#F5FAFB");
    addEditableShape(slide, `${name}-${index + 1}-accent`, "rect", { ...rect, height: 5 }, CCNU_COLORS.primary);
    addEditableText(
      slide,
      `${name}-${index + 1}-value`,
      stat.value,
      { left: rect.left + 9, top: rect.top + 14, width: rect.width - 18, height: 38 },
      { fontSize: 27, color: CCNU_COLORS.dark, bold: true, alignment: "center" },
    );
    addEditableText(
      slide,
      `${name}-${index + 1}-label`,
      stat.label,
      { left: rect.left + 9, top: rect.top + 52, width: rect.width - 18, height: 28 },
      { fontSize: 18, alignment: "center" },
    );
    if (stat.note) {
      addEditableText(
        slide,
        `${name}-${index + 1}-note`,
        stat.note,
        { left: rect.left + 9, top: rect.top + 81, width: rect.width - 18, height: rect.height - 88 },
        { fontSize: 13, color: CCNU_COLORS.muted, alignment: "center", verticalAlignment: "top" },
      );
    }
  });
}

export function addCodeBox(slide, {
  label,
  code,
  frame,
  name = "code-box",
} = {}) {
  const labelHeight = 27;
  addEditableShape(slide, name, "rect", frame, "#F4F8F9", "#AAC4CB");
  addEditableShape(slide, `${name}-label-background`, "rect", { ...frame, height: labelHeight }, CCNU_COLORS.medium);
  addEditableText(
    slide,
    `${name}-label`,
    label,
    { left: frame.left + 10, top: frame.top, width: frame.width - 20, height: labelHeight },
    { fontSize: 13, color: CCNU_COLORS.white },
  );
  addEditableText(
    slide,
    `${name}-code`,
    code,
    { left: frame.left + 12, top: frame.top + labelHeight + 8, width: frame.width - 24, height: frame.height - labelHeight - 16 },
    { typeface: CCNU_FONT_MONO, fontSize: 13, verticalAlignment: "top" },
  );
}

export function addStepStack(slide, {
  steps,
  frame,
  gap = 8,
  name = "step-stack",
} = {}) {
  const rowHeight = (frame.height - gap * (steps.length - 1)) / steps.length;
  steps.forEach((step, index) => {
    const top = frame.top + index * (rowHeight + gap);
    const marker = Math.min(34, rowHeight - 8);
    addEditableShape(
      slide,
      `${name}-${index + 1}-marker`,
      "ellipse",
      { left: frame.left, top: top + (rowHeight - marker) / 2, width: marker, height: marker },
      CCNU_COLORS.primary,
    );
    addEditableText(
      slide,
      `${name}-${index + 1}-number`,
      step.number ?? index + 1,
      { left: frame.left, top: top + (rowHeight - marker) / 2, width: marker, height: marker },
      { fontSize: 16, color: CCNU_COLORS.white, bold: true, alignment: "center" },
    );
    addEditableShape(
      slide,
      `${name}-${index + 1}-rule`,
      "rect",
      { left: frame.left + marker + 12, top: top + rowHeight - 1, width: frame.width - marker - 12, height: 1 },
      "#C6D8DD",
    );
    addEditableText(
      slide,
      `${name}-${index + 1}-title`,
      step.title,
      { left: frame.left + marker + 12, top: top + 2, width: frame.width - marker - 12, height: 27 },
      { fontSize: 18, bold: true, verticalAlignment: "top" },
    );
    addEditableText(
      slide,
      `${name}-${index + 1}-detail`,
      step.detail,
      { left: frame.left + marker + 12, top: top + 30, width: frame.width - marker - 12, height: rowHeight - 32 },
      { fontSize: 13, color: CCNU_COLORS.muted, verticalAlignment: "top" },
    );
  });
}

export function addConstraintMap(slide, {
  items,
  frame,
  columns = 3,
  centerIndex = Math.floor(items.length / 2),
  gap = 10,
  name = "constraint-map",
} = {}) {
  gridRects(frame, items.length, columns, gap).forEach((rect, index) => {
    const center = index === centerIndex;
    addEditableShape(
      slide,
      `${name}-${index + 1}`,
      "rect",
      rect,
      center ? CCNU_COLORS.primary : CCNU_COLORS.white,
      center ? CCNU_COLORS.primary : "#B8D0D6",
    );
    addEditableText(
      slide,
      `${name}-${index + 1}-text`,
      items[index],
      { left: rect.left + 8, top: rect.top + 6, width: rect.width - 16, height: rect.height - 12 },
      {
        fontSize: center ? 22 : 18,
        color: center ? CCNU_COLORS.white : CCNU_COLORS.ink,
        bold: center,
        alignment: "center",
      },
    );
  });
}

export function addDecision(slide, {
  columns,
  frame,
  name = "decision",
} = {}) {
  const width = frame.width / columns.length;
  columns.forEach((column, index) => {
    const left = frame.left + index * width;
    const headerHeight = frame.height * .28;
    const rowHeight = (frame.height - headerHeight) / Math.max(1, column.values.length);
    addEditableShape(slide, `${name}-${index + 1}`, "rect", { left, top: frame.top, width, height: frame.height }, "none", "#B8D0D6");
    addEditableShape(slide, `${name}-${index + 1}-header`, "rect", { left, top: frame.top, width, height: headerHeight }, CCNU_COLORS.primary);
    addEditableText(
      slide,
      `${name}-${index + 1}-label`,
      column.label,
      { left: left + 5, top: frame.top, width: width - 10, height: headerHeight },
      { fontSize: 18, color: CCNU_COLORS.white, bold: true, alignment: "center" },
    );
    column.values.forEach((value, valueIndex) => {
      const top = frame.top + headerHeight + valueIndex * rowHeight;
      addEditableShape(slide, `${name}-${index + 1}-rule-${valueIndex + 1}`, "rect", { left, top, width, height: 1 }, "#D5E2E5");
      addEditableText(
        slide,
        `${name}-${index + 1}-value-${valueIndex + 1}`,
        value,
        { left: left + 5, top, width: width - 10, height: rowHeight },
        { fontSize: 17, alignment: "center" },
      );
    });
  });
}

export function addFormulaFlow(slide, {
  stages,
  frame,
  gap = 14,
  name = "formula-flow",
} = {}) {
  const arrowWidth = 24;
  const stageWidth = (frame.width - gap * (stages.length - 1) - arrowWidth * (stages.length - 1)) / stages.length;
  stages.forEach((stage, index) => {
    const left = frame.left + index * (stageWidth + gap + arrowWidth);
    addEditableShape(
      slide,
      `${name}-${index + 1}`,
      "rect",
      { left, top: frame.top, width: stageWidth, height: frame.height },
      stage.accent ? CCNU_COLORS.primary : "#F3F8F9",
      stage.accent ? CCNU_COLORS.primary : "#B7CED4",
    );
    addEditableText(
      slide,
      `${name}-${index + 1}-text`,
      stage.text,
      { left: left + 7, top: frame.top + 7, width: stageWidth - 14, height: frame.height - 14 },
      {
        fontSize: 18,
        color: stage.accent ? CCNU_COLORS.white : CCNU_COLORS.ink,
        bold: Boolean(stage.accent),
        alignment: "center",
      },
    );
    if (index < stages.length - 1) {
      addEditableText(
        slide,
        `${name}-arrow-${index + 1}`,
        "→",
        { left: left + stageWidth + gap / 2, top: frame.top, width: arrowWidth, height: frame.height },
        { fontSize: 26, color: CCNU_COLORS.primary, bold: true, alignment: "center" },
      );
    }
  });
}

export function addBigMethod(slide, {
  steps,
  frame,
  columns = Math.min(3, steps.length),
  gap = 16,
  name = "big-method",
} = {}) {
  gridRects(frame, steps.length, columns, gap).forEach((rect, index) => {
    const step = steps[index];
    addEditableShape(slide, `${name}-${index + 1}`, "rect", rect, "#F2F8F9", "#BFD4D9");
    addEditableText(
      slide,
      `${name}-${index + 1}-number`,
      step.number ?? String(index + 1).padStart(2, "0"),
      { left: rect.left + 12, top: rect.top + 8, width: Math.min(68, rect.width * .24), height: rect.height - 16 },
      { fontSize: 31, color: CCNU_COLORS.primary, bold: true, alignment: "center" },
    );
    addEditableText(
      slide,
      `${name}-${index + 1}-text`,
      step.text,
      { left: rect.left + Math.min(82, rect.width * .28), top: rect.top + 8, width: rect.width - Math.min(94, rect.width * .32), height: rect.height - 16 },
      { fontSize: 19 },
    );
  });
}

export function cssColor(value, fallback = "#000000") {
  if (!value || value === "transparent" || value === "rgba(0, 0, 0, 0)") return fallback;
  if (value.startsWith("#")) {
    const hex = value.slice(1);
    if (/^[\da-f]{8}$/i.test(hex)) return `#${hex.slice(0, 6)}`;
    return value;
  }
  const channels = value.match(/[\d.]+/g)?.slice(0, 3).map(Number);
  if (!channels || channels.length < 3) return fallback;
  return `#${channels.map(channel => Math.round(channel).toString(16).padStart(2, "0")).join("")}`;
}

// Artifact Tool v4 preserves CSS rgba alpha in a native solid fill/text fill;
// shape.opacity is not part of its shape API. Keep this conversion centralized
// so background, pseudo-element, rail, border, and text alpha use the same
// PowerPoint-native representation.
function cssColorWithOpacity(value, opacity, fallback = "#000000") {
  const base = cssColor(value, fallback);
  const effectiveOpacity = normalizedOpacity(opacity) * cssAlpha(value);
  if (base === "none" || effectiveOpacity >= 0.999) return base;
  // Artifact Tool v4 maps this to DrawingML's native alpha transform. It is
  // more reliable than a non-existent shape/text-level opacity property.
  return { type: "rgb", value: base, transform: { opacity: effectiveOpacity } };
}

function nativeSolidFill(value, opacity, fallback = "#000000") {
  const color = cssColorWithOpacity(value, opacity, fallback);
  return color === "none" ? "none" : typeof color === "string" ? color : { type: "solid", color };
}

export function htmlTypeface(value) {
  if (/mono|Typewriter|Consolas|Menlo/i.test(value)) return CCNU_FONT_MONO;
  if (/Latin Modern|CMU Serif|Source Serif|Noto Serif|Georgia/i.test(value)) return CCNU_FONT_LATIN;
  if (/STKaiti|KaiTi/i.test(value)) return CCNU_FONT;
  return CCNU_FONT_LATIN;
}

function addMeasuredBox(slide, box, colors) {
  addMeasuredPaintShape(slide, { ...box, kind: "shape" }, colors);
}

function isTransparent(value) {
  return !value || value === "transparent" || value === "rgba(0, 0, 0, 0)";
}

function normalizedOpacity(value) {
  const opacity = Number(value);
  return Number.isFinite(opacity) ? Math.max(0, Math.min(1, opacity)) : 1;
}

function cssAlpha(value) {
  const source = String(value || "").trim();
  const rgba = source.match(/^rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)$/i);
  if (rgba) return normalizedOpacity(rgba[1]);
  const hex = source.match(/^#([\da-f]{8})$/i);
  return hex ? Number.parseInt(hex[1].slice(6, 8), 16) / 255 : 1;
}

function cssPixels(value) {
  const pixels = Number.parseFloat(value);
  return Number.isFinite(pixels) ? pixels : 0;
}

function cssLetterSpacingToCentipoints(value) {
  // CSSOM returns computed letter spacing in px. OOXML characterSpacing is in
  // 1/100 pt, so 1 CSS px at 96dpi becomes 75 centipoints.
  return Math.round(cssPixels(value) * 75);
}

function hasDecoration(style, token) {
  return String(style.textDecoration || "").split(/\s+/).includes(token);
}

function scriptTypeface(script, style, text) {
  // A browser element may contain both STKaiti and Times New Roman. CDP's
  // platform-font summary picks the face with the largest glyph count, which
  // is useful evidence for a single-script element but is not a safe whole
  // textbox typeface for mixed Chinese/Latin visual lines. The extractor
  // supplies scriptRuns precisely to preserve this boundary in editable PPTX.
  if (script === "cjk") return CCNU_FONT;
  if (script === "latin") return "Times New Roman";
  return /[\u3400-\u9fff\uf900-\ufaff]/.test(String(text || ""))
    ? CCNU_FONT
    : (style.fontFamilyActual || htmlTypeface(style.fontFamily));
}

function normalizedScriptRuns(line) {
  const text = String(line.text || "");
  const runs = Array.isArray(line.scriptRuns) ? line.scriptRuns.filter(run => run && run.text) : [];
  if (runs.length < 2) return runs;

  // Ranges are applied through the artifact tool's JS-string TextRange API,
  // so lengths/offsets must use UTF-16 code units rather than code points.
  let offset = 0;
  const normalized = [];
  for (const run of runs) {
    const value = String(run.text);
    if (!value) continue;
    normalized.push({ ...run, text: value, start: offset, length: value.length });
    offset += value.length;
  }
  return offset === text.length ? normalized : [];
}

function addMeasuredTextDecoration(slide, item, line, lineIndex, style, colors, opacity) {
  const rect = line.rect || item.rect;
  const textColor = nativeSolidFill(style.color, opacity, colors.ink);
  const thickness = Math.max(1, Math.min(2, (Number.parseFloat(style.fontSize) || 20) * 0.055));
  const decorations = [
    ["overline", rect.top],
    ["line-through", rect.top + rect.height * 0.52],
  ];
  decorations.forEach(([kind, top]) => {
    if (hasDecoration(style, kind)) {
      addEditableShape(slide, `${item.name}-line-${lineIndex + 1}-${kind}`, "rect", {
        left: rect.left,
        top: top - thickness / 2,
        width: Math.max(rect.width, 1),
        height: thickness,
      }, textColor);
    }
  });
}

function inferredGeometry(item, style = {}) {
  const requested = item.geometry || item.shape || item.type;
  if (["rect", "ellipse", "roundRect"].includes(requested)) return requested;
  if (style.borderRadius > 0 || style.radius > 0) return "roundRect";
  return "rect";
}

function addMeasuredPaintShape(slide, item, colors) {
  const { left, top, width, height } = item.rect;
  const style = item.style || {};
  const backgroundColor = style.backgroundColor ?? style.fill ?? item.fill;
  const opacity = normalizedOpacity(style.backgroundOpacity ?? style.opacity ?? item.opacity);
  const fill = isTransparent(backgroundColor) || opacity === 0
    ? "none"
    : nativeSolidFill(backgroundColor, opacity, "none");
  const geometry = inferredGeometry(item, style);
  const borderWidths = [style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth];
  const borderColors = [style.borderTopColor, style.borderRightColor, style.borderBottomColor, style.borderLeftColor];
  // A CSS circular dot has one rounded outline. Synthesising it from four
  // rectangular edge shapes turns the circle into a square in WPS/Office.
  // Preserve a uniform ellipse/rounded-rectangle outline as the native shape
  // line instead; unequal CSS borders keep the existing editable edge path.
  const uniformRoundedBorder = (geometry === "ellipse" || geometry === "roundRect")
    && borderWidths.every(width => width > 0 && width === borderWidths[0])
    && borderColors.every(color => color === borderColors[0]);
  const nativeLine = uniformRoundedBorder
    ? { style: "solid", fill: nativeSolidFill(borderColors[0], normalizedOpacity(style.opacity), colors.rule), width: borderWidths[0] }
    : "none";
  const shape = addEditableShape(
    slide,
    item.name,
    geometry,
    { left, top, width, height },
    fill,
    nativeLine,
  );

  const edges = [
    ["top", style.borderTopWidth, style.borderTopColor, { left, top, width, height: style.borderTopWidth }],
    ["right", style.borderRightWidth, style.borderRightColor, { left: left + width - style.borderRightWidth, top, width: style.borderRightWidth, height }],
    ["bottom", style.borderBottomWidth, style.borderBottomColor, { left, top: top + height - style.borderBottomWidth, width, height: style.borderBottomWidth }],
    ["left", style.borderLeftWidth, style.borderLeftColor, { left, top, width: style.borderLeftWidth, height }],
  ];
  edges.forEach(([edge, edgeWidth, color, position]) => {
    if (!uniformRoundedBorder && edgeWidth > 0) {
      addEditableShape(slide, `${item.name}-border-${edge}`, "rect", position, nativeSolidFill(color, normalizedOpacity(style.opacity), colors.rule));
    }
  });
}

function addMeasuredText(slide, item, colors) {
  const style = item.style || {};
  const fontSize = Number.parseFloat(style.fontSize) || 20;
  const textOpacity = normalizedOpacity(style.opacity);
  const characterSpacing = cssLetterSpacingToCentipoints(style.letterSpacing);
  const lines = item.lines?.length ? item.lines : [{ text: item.text, rect: item.rect }];
  lines.forEach((line, lineIndex) => {
    // The browser has already resolved wrapping and the glyph bounds. Use the
    // measured line rect rather than re-centering/re-wrapping within the
    // element box, which materially drifts mixed Chinese/Latin HTML layouts.
    const lineRect = line.rect || item.rect;
    const scriptRuns = normalizedScriptRuns(line);
    const baseTypeface = scriptRuns.length
      ? scriptTypeface(scriptRuns[0].script, style, scriptRuns[0].text)
      : scriptTypeface(null, style, line.text);
    const metrics = lookupTextMetrics(style, { typeface: baseTypeface, script: scriptRuns[0]?.script || "mixed", wrap: "none" });
    const nativeBox = applyTextMetrics(lineRect, metrics);
    const shape = addEditableText(
      slide,
      `${item.name}-line-${lineIndex + 1}`,
      line.text,
      {
        left: nativeBox.left,
        top: nativeBox.top,
        width: nativeBox.width,
        height: nativeBox.height,
      },
      {
        // Do not use a mixed element's single CDP-resolved font for its whole
        // line: PowerPoint would then render its Chinese fallback as Times.
        // Rich ranges below restore the browser's per-script font choice.
        typeface: baseTypeface,
        fontSize,
        color: style.color || colors.ink,
        bold: Number.parseInt(style.fontWeight, 10) >= 600,
        italic: style.fontStyle === "italic",
        underline: hasDecoration(style, "underline") ? "sng" : "none",
        characterSpacing: characterSpacing || undefined,
        alignment: "left",
        verticalAlignment: "top",
        // Every DOM visual line is already measured. Shrinking it would alter
        // its line break and baseline, so explicitly disable fallback fitting.
        autoFit: "none",
        wrap: "none",
        opacity: textOpacity,
        insets: { top: 0, right: 0, bottom: 0, left: 0 },
      },
    );
    if (scriptRuns.length) {
      for (const run of scriptRuns) {
        shape.text.getRange(run.start, run.length).typeface = scriptTypeface(run.script, style, run.text);
      }
    }
    addMeasuredTextDecoration(slide, item, line, lineIndex, style, colors, textOpacity);
  });
}

async function resolveMeasuredImage(image, index, resolveImage) {
  if (resolveImage) {
    const resolved = await resolveImage(image, index);
    if (resolved?.blob) return resolved;
  }
  const source = image.source ?? image.src;
  if (!source) return null;
  if (typeof source === "object" && source.blob) return source;
  if (image.blob) return image;
  // Frame IR may carry a URL/data URL directly. The artifact image API accepts
  // a Blob, so materialize it without requiring a per-deck resolver callback.
  if (typeof source === "string" && /^(data:|https?:)/i.test(source)) {
    const response = await fetch(source);
    if (!response.ok) throw new Error(`Unable to load measured image: ${source}`);
    return { blob: await response.blob(), contentType: response.headers.get("content-type") || undefined };
  }
  if (typeof source === "string") {
    const { readFile } = await import("node:fs/promises");
    const path = source.startsWith("file:") ? new URL(source) : source;
    const bytes = await readFile(path);
    const extension = source.split(/[?#]/)[0].split(".").pop()?.toLowerCase();
    const contentTypes = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml" };
    return { blob: new Blob([bytes]), contentType: contentTypes[extension] || undefined };
  }
  return null;
}

async function addMeasuredImage(slide, image, index, resolveImage) {
  const resolved = await resolveMeasuredImage(image, index, resolveImage);
  if (!resolved?.blob) return false;
  slide.images.add({
    name: image.name,
    blob: resolved.blob,
    contentType: resolved.contentType || image.contentType || "image/png",
    alt: resolved.alt || image.alt || "演示配图",
    fit: resolved.fit || (image.fit === "cover" ? "cover" : "contain"),
    position: image.rect,
  });
  return true;
}

/**
 * Render a full-frame, back-to-front paint IR emitted by
 * scripts/extract_html_pptx_layout.mjs. A frame is:
 * { paint: Array<{kind: "shape"|"text"|"image"|"table", name, rect, ...}> }
 *
 * Shape items accept geometry/type (`rect`, `ellipse`, or `roundRect`) or infer
 * `roundRect` from style.borderRadius; style accepts CSS-like backgroundColor,
 * backgroundOpacity/opacity, and per-edge border{Top,Right,Bottom,Left}{Width,Color}.
 * Text items accept measured `lines: [{text, rect}]` and style. Image items use
 * `source`/`src` directly when it is a Blob payload or a data/http(s) URL.
 */
function addMeasuredTable(slide, item, colors) {
  if (!slide.tables?.add) {
    throw new Error(`Native tables.add is unavailable for ${item.name}; refusing to flatten a measured HTML table.`);
  }
  const values = item.values || (item.cells || []).reduce((rows, cell) => {
    rows[cell.r] ||= [];
    rows[cell.r][cell.c] = cell.text || "";
    return rows;
  }, []);
  const rows = item.rows || values.length;
  const columns = item.columns || Math.max(0, ...values.map(row => row.length));
  const table = slide.tables.add({
    name: item.name,
    rows,
    columns,
    left: item.rect.left,
    top: item.rect.top,
    width: item.rect.width,
    height: item.rect.height,
    values,
    columnWidths: item.columnWidths,
  });
  if (item.name) table.name = item.name;
  const sampleCell = item.cells?.find?.(cell => !cell.header) || item.cells?.[0];
  const sampleBorder = sampleCell?.borders?.right || sampleCell?.borders?.bottom || sampleCell?.borders?.top;
  const tableBorder = {
    style: "solid",
    fill: cssColor(sampleBorder?.color, "#CBDCDF"),
    width: Number(sampleBorder?.width) || 1,
  };
  table.borders?.assign?.(tableBorder);
  table.cells?.block?.({ row: 0, column: 0, rowCount: rows, columnCount: columns })?.assign?.({
    textStyle: {
      typeface: CCNU_FONT,
      color: colors.ink,
      fontSize: Number.parseFloat(sampleCell?.fontSize) || 16,
      alignment: "left",
    },
    borders: tableBorder,
  });
  const header = table.cells?.block?.({ row: 0, column: 0, rowCount: 1, columnCount: columns });
  header?.assign?.({
    fill: colors.primary,
    textStyle: { bold: true, typeface: CCNU_FONT, color: colors.white, fontSize: Number.parseFloat(item.cells?.[0]?.fontSize) || 16, alignment: "center" },
  });
  for (const cell of item.cells || []) {
    if (cell.header || !table.getCell) continue;
    const native = table.getCell(cell.r, cell.c);
    if (!native) continue;
    if (cell.fill && cell.fill !== "transparent" && !String(cell.fill).includes("rgba(0, 0, 0, 0)")) {
      try { native.fill = cssColor(cell.fill, colors.pale); } catch {}
    }
  }
  return table;
}

export async function renderMeasuredHtmlFrame(slide, frame, {
  resolveImage,
  colors = CCNU_COLORS,
} = {}) {
  const paint = frame.paint || frame.items || [];
  const counts = { shapes: 0, texts: 0, images: 0, tables: 0 };
  for (const [index, item] of paint.entries()) {
    const kind = item.kind || item.type;
    if (kind === "image") {
      if (await addMeasuredImage(slide, item, index, resolveImage)) counts.images += 1;
    } else if (kind === "text") {
      addMeasuredText(slide, item, colors);
      counts.texts += 1;
    } else if (kind === "table") {
      addMeasuredTable(slide, item, colors);
      counts.tables += 1;
    } else if (kind === "shape" || kind === "rect" || kind === "ellipse" || kind === "roundRect") {
      addMeasuredPaintShape(slide, item, colors);
      counts.shapes += 1;
    }
  }
  return counts;
}

export async function renderMeasuredHtmlLayout(slide, layout, {
  resolveImage,
  colors = CCNU_COLORS,
} = {}) {
  layout.boxes.forEach(box => addMeasuredBox(slide, box, colors));
  for (const [index, image] of layout.images.entries()) {
    await addMeasuredImage(slide, image, index, resolveImage);
  }
  layout.texts.forEach(item => addMeasuredText(slide, item, colors));
  return {
    boxes: layout.boxes.length,
    texts: layout.texts.length,
    images: layout.images.length,
  };
}
