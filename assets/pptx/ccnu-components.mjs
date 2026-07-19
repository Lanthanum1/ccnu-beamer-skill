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
      : { style: "solid", fill: line, width: 1 },
  });
}

export function addEditableText(slide, name, text, position, options = {}) {
  const shape = addEditableShape(slide, name, "textbox", position, "none");
  shape.text = String(text ?? "");
  shape.text.style = {
    typeface: options.typeface || CCNU_FONT,
    fontSize: options.fontSize || 22,
    color: options.color || CCNU_COLORS.ink,
    bold: Boolean(options.bold),
    italic: Boolean(options.italic),
    alignment: options.alignment || "left",
    verticalAlignment: options.verticalAlignment || "middle",
    autoFit: options.autoFit || "shrinkText",
    wrap: "square",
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
  if (value.startsWith("#")) return value;
  const channels = value.match(/[\d.]+/g)?.slice(0, 3).map(Number);
  if (!channels || channels.length < 3) return fallback;
  return `#${channels.map(channel => Math.round(channel).toString(16).padStart(2, "0")).join("")}`;
}

export function htmlTypeface(value) {
  if (/STKaiti|KaiTi/i.test(value)) return CCNU_FONT;
  if (/mono|Typewriter|Consolas|Menlo/i.test(value)) return CCNU_FONT_MONO;
  return CCNU_FONT_LATIN;
}

function addMeasuredBox(slide, box, colors) {
  const { left, top, width, height } = box.rect;
  const style = box.style;
  const fill = style.backgroundColor === "rgba(0, 0, 0, 0)"
    ? "none"
    : cssColor(style.backgroundColor, "none");
  addEditableShape(slide, box.name, "rect", { left, top, width, height }, fill);
  const edges = [
    ["top", style.borderTopWidth, style.borderTopColor, { left, top, width, height: style.borderTopWidth }],
    ["right", style.borderRightWidth, style.borderRightColor, { left: left + width - style.borderRightWidth, top, width: style.borderRightWidth, height }],
    ["bottom", style.borderBottomWidth, style.borderBottomColor, { left, top: top + height - style.borderBottomWidth, width, height: style.borderBottomWidth }],
    ["left", style.borderLeftWidth, style.borderLeftColor, { left, top, width: style.borderLeftWidth, height }],
  ];
  edges.forEach(([edge, edgeWidth, color, position]) => {
    if (edgeWidth > 0) {
      addEditableShape(slide, `${box.name}-border-${edge}`, "rect", position, cssColor(color, colors.rule));
    }
  });
}

function addMeasuredText(slide, item, colors) {
  const alignment = item.style.textAlign === "center"
    ? "center"
    : item.style.textAlign === "right" || item.style.textAlign === "end"
      ? "right"
      : "left";
  const lines = item.lines?.length ? item.lines : [{ text: item.text, rect: item.rect }];
  lines.forEach((line, lineIndex) => {
    addEditableText(
      slide,
      `${item.name}-line-${lineIndex + 1}`,
      line.text,
      {
        left: item.rect.left,
        top: line.rect.top,
        width: item.rect.width,
        height: Math.max(line.rect.height + 5, item.style.lineHeight || line.rect.height),
      },
      {
        typeface: htmlTypeface(item.style.fontFamily),
        fontSize: item.style.fontSize,
        color: cssColor(item.style.color, colors.ink),
        bold: Number.parseInt(item.style.fontWeight, 10) >= 600,
        italic: item.style.fontStyle === "italic",
        alignment,
        verticalAlignment: "top",
        autoFit: "shrinkText",
        insets: { top: 0, right: 0, bottom: 0, left: 0 },
      },
    );
  });
}

export async function renderMeasuredHtmlLayout(slide, layout, {
  resolveImage,
  colors = CCNU_COLORS,
} = {}) {
  layout.boxes.forEach(box => addMeasuredBox(slide, box, colors));
  for (const [index, image] of layout.images.entries()) {
    if (!resolveImage) continue;
    const resolved = await resolveImage(image, index);
    if (!resolved?.blob) continue;
    slide.images.add({
      name: image.name,
      blob: resolved.blob,
      contentType: resolved.contentType || "image/png",
      alt: resolved.alt || image.alt || "演示配图",
      fit: resolved.fit || (image.fit === "cover" ? "cover" : "contain"),
      position: image.rect,
    });
  }
  layout.texts.forEach(item => addMeasuredText(slide, item, colors));
  return {
    boxes: layout.boxes.length,
    texts: layout.texts.length,
    images: layout.images.length,
  };
}
