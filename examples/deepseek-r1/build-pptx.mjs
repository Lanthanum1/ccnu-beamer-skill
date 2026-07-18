import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FileBlob, Presentation, PresentationFile } from "@oai/artifact-tool";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const MODEL_PATH = path.join(ROOT, "slide-model.json");
const HTML_LAYOUT_PATH = path.join(ROOT, "html-layout.json");
const OUTPUT = path.join(ROOT, "deepseek-r1-ccnu-academic-slides.pptx");
const PREVIEW = path.join(ROOT, "preview");
const LAYOUT = path.join(ROOT, "layout");
const QA = path.join(ROOT, "qa");
const WIDTH = 1280;
const HEIGHT = 720;
const NAV_H = 43;
const TITLE_H = 50;
const FOOT_TOP = 667;
const FOOT_ROW_H = 26.5;
const RAIL_LEFT = 1248;
const FONT = "STKaiti";
const FONT_LATIN = "Latin Modern Roman";
const COLORS = {
  primary: "#398297",
  medium: "#398297",
  dark: "#1D414B",
  active: "#2E6879",
  pale: "#EAF3F5",
  ink: "#15262B",
  muted: "#52676E",
  white: "#FFFFFF",
  shade: "#A5B2B6",
  rail: "#D4D6D7",
  section: "#9EB8BF",
  current: "#F04419",
  rule: "#CBDCDF",
};
const GROUPS = [
  { id: "model", label: "模型与训练" },
  { id: "deploy", label: "部署与系统" },
  { id: "practice", label: "对比与实践" },
];

function addShape(slide, name, geometry, position, fill, line = "none") {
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

function addText(slide, name, text, position, options = {}) {
  const shape = addShape(slide, name, "textbox", position, "none");
  shape.text = String(text ?? "");
  shape.text.style = {
    typeface: options.typeface || FONT,
    fontSize: options.fontSize || 22,
    color: options.color || COLORS.ink,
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

function addSmoothbar(slide, activeGroup, slideIndex, groupIndexes) {
  const sectionWidth = WIDTH / GROUPS.length;
  GROUPS.forEach((group, groupIndex) => {
    const active = group.id === activeGroup;
    addShape(
      slide,
      `nav-${group.id}-background`,
      "rect",
      { left: groupIndex * sectionWidth, top: 0, width: sectionWidth, height: NAV_H },
      active ? COLORS.active : COLORS.dark,
      "#356776",
    );
    addText(
      slide,
      `nav-${group.id}-label`,
      group.label,
      { left: groupIndex * sectionWidth, top: 4, width: sectionWidth, height: 18 },
      { fontSize: 13, color: COLORS.white, alignment: "center" },
    );
    const indexes = groupIndexes[group.id] || [];
    const currentPosition = Math.max(0, indexes.indexOf(slideIndex));
    const activeDot = Math.min(3, Math.floor((currentPosition / Math.max(1, indexes.length - 1)) * 4));
    const dotCount = 4;
    const dotGap = 13;
    const start = groupIndex * sectionWidth + (sectionWidth - (dotCount - 1) * dotGap - 6) / 2;
    for (let dot = 0; dot < dotCount; dot += 1) {
      addShape(
        slide,
        `nav-${group.id}-dot-${dot + 1}`,
        "ellipse",
        { left: start + dot * dotGap, top: 25, width: 6, height: 6 },
        dot <= activeDot ? COLORS.white : "none",
        COLORS.white,
      );
    }
  });
}

function addFooter(slide, page, total) {
  addShape(slide, "footer-upper", "rect", { left: 0, top: FOOT_TOP, width: WIDTH, height: FOOT_ROW_H }, COLORS.medium);
  addShape(slide, "footer-lower", "rect", { left: 0, top: FOOT_TOP + FOOT_ROW_H, width: WIDTH, height: FOOT_ROW_H }, COLORS.dark);
  addText(slide, "footer-author", "", { left: 38, top: FOOT_TOP, width: 280, height: FOOT_ROW_H }, { fontSize: 11, color: COLORS.white });
  addText(slide, "footer-institute", "华中师范大学计算机学院", { left: 820, top: FOOT_TOP, width: 408, height: FOOT_ROW_H }, { fontSize: 11, color: COLORS.white, alignment: "right" });
  addText(slide, "footer-short-title", "DeepSeek-R1 技术解读及推理部署", { left: 38, top: FOOT_TOP + FOOT_ROW_H, width: 560, height: FOOT_ROW_H }, { fontSize: 11, color: COLORS.white });
  addText(slide, "footer-counter", `${page} / ${total}`, { left: 1110, top: FOOT_TOP + FOOT_ROW_H, width: 118, height: FOOT_ROW_H }, { fontSize: 11, color: COLORS.white, alignment: "right" });
  addShape(slide, "footer-progress", "rect", { left: 0, top: HEIGHT - 2, width: WIDTH * page / total, height: 2 }, "#9FD1DC");
}

function addFrameTitle(slide, title) {
  addShape(slide, "frame-title-band", "rect", { left: 0, top: NAV_H, width: WIDTH, height: TITLE_H }, COLORS.primary);
  addText(slide, "frame-title", title, { left: 42, top: NAV_H, width: 1180, height: TITLE_H }, { fontSize: 32, color: COLORS.white, bold: true });
}

function addNavigationSymbols(slide) {
  ["⌂", "◀", "▶", "■"].forEach((symbol, index) => {
    addText(
      slide,
      `beamer-nav-${index + 1}`,
      symbol,
      { left: 1142 + index * 23, top: 642, width: 20, height: 18 },
      { fontSize: 12, color: "#9BC0C9", alignment: "center" },
    );
  });
}

function addSideRail(slide, current, total, sectionIndexes) {
  addShape(slide, "side-rail-background", "rect", { left: RAIL_LEFT, top: NAV_H, width: WIDTH - RAIL_LEFT, height: FOOT_TOP - NAV_H }, "#FFFFFF", "#E4E7E8");
  addShape(slide, "side-rail-rule", "rect", { left: 1263.5, top: NAV_H, width: 1, height: FOOT_TOP - NAV_H }, "#E0E3E4");
  const usable = FOOT_TOP - NAV_H - 18;
  const step = usable / Math.max(1, total - 1);
  for (let index = 0; index < total; index += 1) {
    const active = index === current;
    const size = active ? 10 : 3.5;
    const fill = active ? COLORS.current : sectionIndexes.has(index) ? COLORS.section : COLORS.rail;
    addShape(
      slide,
      `side-rail-dot-${index + 1}`,
      "ellipse",
      { left: 1264 - size / 2, top: NAV_H + 9 + index * step - size / 2, width: size, height: size },
      fill,
    );
  }
}

async function readImageBlob(imagePath) {
  const bytes = await fs.readFile(imagePath);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

function textLines(model) {
  const imageLabels = new Set(model.images.map(image => image.alt));
  const tableText = new Set(model.tables.flat(2));
  return model.lines
    .filter(line => !imageLabels.has(line))
    .filter(line => !tableText.has(line))
    .filter(line => line !== "图片加载失败，请检查网络连接")
    .filter(line => line !== "打开来源 ↗");
}

function splitReferenceTitle(value) {
  const match = String(value).match(/^(.*)(?:\s+)?from\s+(.+)$/i);
  return match
    ? { title: match[1].trim(), source: match[2].trim() }
    : { title: String(value).trim(), source: "" };
}

function formatIEEEReference(reference, fallbackNumber) {
  const { title, source } = splitReferenceTitle(reference.text);
  const number = reference.number || fallbackNumber;
  const accessDate = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date()).replace(/^([A-Z][a-z]{2}) /, "$1. ");
  const venue = source ? ` ${source}.` : "";
  const online = reference.url
    ? ` [Online]. Available: ${reference.url}. [Accessed: ${accessDate}].`
    : "";
  return `[${number}] “${title},”${venue}${online}`;
}

function pairCardLines(lines) {
  if (lines.length < 4 || lines.length > 8 || lines.length % 2 !== 0) return null;
  const pairs = [];
  for (let index = 0; index < lines.length; index += 2) {
    const label = lines[index];
    const detail = lines[index + 1];
    if (label.length > 20 || detail.length <= label.length) return null;
    pairs.push({ label, detail });
  }
  return pairs;
}

function addCardStack(slide, pairs, frame) {
  const gap = 12;
  const availableHeight = frame.height - gap * (pairs.length - 1);
  const weights = pairs.map(({ detail }) => 1 + Math.min(0.8, detail.length / 60));
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  let cursorTop = frame.top;
  pairs.forEach(({ label, detail }, index) => {
    const cardHeight = index === pairs.length - 1
      ? frame.top + frame.height - cursorTop
      : availableHeight * weights[index] / totalWeight;
    const top = cursorTop;
    const emphasized = index === pairs.length - 1
      && /工作流|结论|关键|建议|记住|要点|策略|组合/.test(label);
    addShape(
      slide,
      `content-card-${index + 1}`,
      "rect",
      { left: frame.left, top, width: frame.width, height: cardHeight },
      emphasized ? COLORS.pale : "#F8FAFB",
      "#B9D0D6",
    );
    if (emphasized) {
      addShape(
        slide,
        `content-card-${index + 1}-accent`,
        "rect",
        { left: frame.left, top, width: 6, height: cardHeight },
        "#2C8C78",
      );
    }
    const inset = emphasized ? 20 : 16;
    addText(
      slide,
      `content-card-${index + 1}-label`,
      label,
      { left: frame.left + inset, top: top + 8, width: frame.width - inset - 14, height: 30 },
      { fontSize: pairs.length <= 3 ? 20 : 18, color: COLORS.dark, bold: true, verticalAlignment: "middle" },
    );
    addText(
      slide,
      `content-card-${index + 1}-detail`,
      detail,
      { left: frame.left + inset, top: top + 38, width: frame.width - inset - 14, height: cardHeight - 46 },
      { fontSize: pairs.length <= 3 ? 20 : 17, color: COLORS.ink, verticalAlignment: "top" },
    );
    cursorTop += cardHeight + gap;
  });
}

function addBulletList(slide, lines, frame, options = {}) {
  if (!lines.length) return;
  const maxLines = Math.max(1, lines.length);
  const rowHeight = frame.height / maxLines;
  const fontSize = options.fontSize || (maxLines <= 5 ? 24 : maxLines <= 8 ? 21 : 18);
  lines.forEach((line, index) => {
    const top = frame.top + index * rowHeight;
    addShape(slide, `body-bullet-${index + 1}`, "ellipse", { left: frame.left, top: top + Math.min(16, rowHeight * .42), width: 8, height: 8 }, COLORS.primary);
    addText(
      slide,
      `body-line-${index + 1}`,
      line,
      { left: frame.left + 18, top, width: frame.width - 18, height: rowHeight },
      { fontSize, verticalAlignment: "middle" },
    );
  });
}

async function addImages(slide, images, frame) {
  if (!images.length) return;
  const gap = 12;
  const height = (frame.height - gap * (images.length - 1)) / images.length;
  for (const [index, image] of images.entries()) {
    if (!image.path) continue;
    const contentType = image.contentType || (image.path.endsWith(".jpg") ? "image/jpeg" : "image/png");
    const imageHeight = height - 26;
    const top = frame.top + index * (height + gap);
    slide.images.add({
      name: `content-image-${index + 1}`,
      blob: await readImageBlob(path.isAbsolute(image.path) ? image.path : path.join(ROOT, image.path)),
      contentType,
      alt: image.alt || "演示配图",
      fit: "contain",
      position: { left: frame.left, top, width: frame.width, height: imageHeight },
    });
    addText(
      slide,
      `content-image-caption-${index + 1}`,
      image.alt || "",
      { left: frame.left, top: top + imageHeight + 4, width: frame.width, height: 20 },
      { fontSize: 12, color: COLORS.muted, alignment: "center" },
    );
  }
}

function addNativeTable(slide, rows, frame) {
  if (!rows?.length || !rows[0]?.length) return;
  const table = slide.tables.add({
    rows: rows.length,
    columns: rows[0].length,
    left: frame.left,
    top: frame.top,
    width: frame.width,
    height: frame.height,
    values: rows,
  });
  table.borders.assign({ style: "solid", fill: COLORS.rule, width: 1 });
  const all = table.cells.block({ row: 0, column: 0, rowCount: rows.length, columnCount: rows[0].length });
  all.textStyle.fontSize = rows.length > 6 ? 14 : 17;
  all.textStyle.typeface = FONT;
  all.textStyle.color = COLORS.ink;
  if (rows.length > 0) {
    const header = table.cells.block({ row: 0, column: 0, rowCount: 1, columnCount: rows[0].length });
    header.fill = COLORS.primary;
    header.textStyle.color = COLORS.white;
    header.textStyle.bold = true;
  }
}

function cssColor(value, fallback = "#000000") {
  if (!value || value === "transparent" || value === "rgba(0, 0, 0, 0)") return fallback;
  if (value.startsWith("#")) return value;
  const channels = value.match(/[\d.]+/g)?.slice(0, 3).map(Number);
  if (!channels || channels.length < 3) return fallback;
  return `#${channels.map(channel => Math.round(channel).toString(16).padStart(2, "0")).join("")}`;
}

function addHtmlBox(slide, box) {
  const { left, top, width, height } = box.rect;
  const style = box.style;
  const fill = style.backgroundColor === "rgba(0, 0, 0, 0)"
    ? "none"
    : cssColor(style.backgroundColor, "none");
  addShape(slide, box.name, "rect", { left, top, width, height }, fill);
  const edges = [
    ["top", style.borderTopWidth, style.borderTopColor, { left, top, width, height: style.borderTopWidth }],
    ["right", style.borderRightWidth, style.borderRightColor, { left: left + width - style.borderRightWidth, top, width: style.borderRightWidth, height }],
    ["bottom", style.borderBottomWidth, style.borderBottomColor, { left, top: top + height - style.borderBottomWidth, width, height: style.borderBottomWidth }],
    ["left", style.borderLeftWidth, style.borderLeftColor, { left, top, width: style.borderLeftWidth, height }],
  ];
  edges.forEach(([edge, edgeWidth, color, position]) => {
    if (edgeWidth > 0) addShape(slide, `${box.name}-border-${edge}`, "rect", position, cssColor(color, COLORS.rule));
  });
}

function htmlTypeface(value) {
  if (/STKaiti|KaiTi/i.test(value)) return FONT;
  if (/mono/i.test(value)) return "Menlo";
  return FONT_LATIN;
}

function addHtmlText(slide, item) {
  const alignment = item.style.textAlign === "center"
    ? "center"
    : item.style.textAlign === "right" || item.style.textAlign === "end"
      ? "right"
      : "left";
  const lines = item.lines?.length
    ? item.lines
    : [{ text: item.text, rect: item.rect }];
  lines.forEach((line, lineIndex) => {
    addText(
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
        color: cssColor(item.style.color, COLORS.ink),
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

async function addHtmlImage(slide, image, model, imageIndex) {
  const source = model.images.find(candidate => candidate.alt === image.alt) || model.images[imageIndex];
  if (!source?.path) return;
  const sourcePath = path.isAbsolute(source.path) ? source.path : path.join(ROOT, source.path);
  const contentType = source.contentType || (sourcePath.toLowerCase().endsWith(".jpg") ? "image/jpeg" : "image/png");
  slide.images.add({
    name: image.name,
    blob: await readImageBlob(sourcePath),
    contentType,
    alt: image.alt || "演示配图",
    fit: image.fit === "cover" ? "cover" : "contain",
    position: image.rect,
  });
}

async function addHtmlContent(presentation, model, htmlLayout, index, total, groupIndexes, sectionIndexes) {
  const slide = presentation.slides.add();
  slide.background.fill = COLORS.white;
  addSmoothbar(slide, model.group, index, groupIndexes);
  addFrameTitle(slide, model.title);
  htmlLayout.boxes.forEach(box => addHtmlBox(slide, box));
  for (const [imageIndex, image] of htmlLayout.images.entries()) {
    await addHtmlImage(slide, image, model, imageIndex);
  }
  htmlLayout.texts.forEach(item => addHtmlText(slide, item));
  addFooter(slide, index + 1, total);
  addNavigationSymbols(slide);
  addSideRail(slide, index, total, sectionIndexes);
  slide.speakerNotes.textFrame.setText(model.notes || "");
}

async function addTitleSlide(presentation, model, index, total, logo, groupIndexes, sectionIndexes) {
  const slide = presentation.slides.add();
  slide.background.fill = COLORS.white;
  addSmoothbar(slide, model.group, index, groupIndexes);
  addShape(slide, "title-white-separation", "rect", { left: 0, top: NAV_H, width: WIDTH, height: 49 }, COLORS.white);
  addShape(slide, "title-band", "rect", { left: 80, top: 92, width: 1120, height: 105 }, COLORS.primary);
  addText(slide, "deck-title", model.title, { left: 108, top: 92, width: 1064, height: 105 }, { fontSize: 52, color: COLORS.white, bold: true, alignment: "center" });
  addText(slide, "deck-subtitle", model.subtitle, { left: 260, top: 256, width: 760, height: 44 }, { fontSize: 25, color: COLORS.dark, alignment: "center" });
  addText(slide, "author", model.author || "", { left: 390, top: 320, width: 500, height: 42 }, { fontSize: 31, bold: true, alignment: "center" });
  addText(slide, "institute", model.institute || "华中师范大学计算机学院", { left: 330, top: 370, width: 620, height: 38 }, { fontSize: 27, alignment: "center" });
  addText(slide, "presentation-date", model.date, { left: 390, top: 414, width: 500, height: 38 }, { fontSize: 27, color: COLORS.muted, alignment: "center" });
  slide.images.add({
    name: "ccnu-seal",
    blob: logo,
    contentType: "image/jpeg",
    alt: "华中师范大学校徽",
    fit: "contain",
    position: { left: 594, top: 470, width: 92, height: 92 },
    geometry: "ellipse",
  });
  addFooter(slide, index + 1, total);
  addNavigationSymbols(slide);
  addSideRail(slide, index, total, sectionIndexes);
  slide.speakerNotes.textFrame.setText(model.notes || "");
}

function addSectionSlide(presentation, model, index, total, groupIndexes, sectionIndexes) {
  const slide = presentation.slides.add();
  slide.background.fill = COLORS.white;
  addSmoothbar(slide, model.group, index, groupIndexes);
  addText(slide, "section-number", model.sectionNumber, { left: 80, top: 155, width: 1120, height: 120 }, { fontSize: 92, color: "#C9DEE3", bold: true, alignment: "center" });
  addText(slide, "section-title", model.title, { left: 100, top: 285, width: 1080, height: 78 }, { fontSize: 48, color: COLORS.dark, bold: true, alignment: "center" });
  addText(slide, "section-subtitle", model.subtitle, { left: 170, top: 374, width: 940, height: 58 }, { fontSize: 25, color: COLORS.muted, alignment: "center" });
  addShape(slide, "section-rule", "rect", { left: 550, top: 466, width: 180, height: 6 }, COLORS.primary);
  addFooter(slide, index + 1, total);
  addNavigationSymbols(slide);
  addSideRail(slide, index, total, sectionIndexes);
  slide.speakerNotes.textFrame.setText(model.notes || "");
}

function addReferenceSlide(presentation, model, index, total, groupIndexes, sectionIndexes) {
  const slide = presentation.slides.add();
  slide.background.fill = COLORS.white;
  addSmoothbar(slide, model.group, index, groupIndexes);
  addFrameTitle(slide, model.title);
  const perColumn = Math.ceil(model.references.length / 2);
  const colWidth = 550;
  const rowHeight = 530 / perColumn;
  model.references.forEach((reference, refIndex) => {
    const column = Math.floor(refIndex / perColumn);
    const row = refIndex % perColumn;
    const left = 44 + column * 612;
    const top = 108 + row * rowHeight;
    const fallbackNumber = Number(model.title.match(/(\d+)/)?.[1] || 1) + refIndex;
    addText(
      slide,
      `reference-${refIndex + 1}-ieee`,
      formatIEEEReference(reference, fallbackNumber),
      { left, top, width: colWidth, height: rowHeight - 5 },
      { fontSize: perColumn >= 8 ? 11.5 : 13, verticalAlignment: "top" },
    );
  });
  addFooter(slide, index + 1, total);
  addNavigationSymbols(slide);
  addSideRail(slide, index, total, sectionIndexes);
  slide.speakerNotes.textFrame.setText(model.notes || "");
}

function addTocSlide(presentation, model, index, total, groupIndexes, sectionIndexes) {
  const slide = presentation.slides.add();
  slide.background.fill = COLORS.white;
  addSmoothbar(slide, model.group, index, groupIndexes);
  addFrameTitle(slide, "目录");
  const entries = [
    ["01", "模型与训练范式", "R1、MLA、MoE、GRPO 与蒸馏"],
    ["02", "推理部署", "从 32B 蒸馏模型到 671B 全参数模型"],
    ["03", "开源基础设施", "五个代码库与一套推理系统"],
    ["04", "其他推理模型", "从架构差异到部署选型"],
    ["05", "理论研究与最佳实践", "推理能力从哪里来，怎样用得更好"],
    ["A", "参考资料附录", "来源与延伸阅读"],
  ];
  entries.forEach(([number, title, subtitle], entryIndex) => {
    const column = entryIndex % 2;
    const row = Math.floor(entryIndex / 2);
    const left = 80 + column * 600;
    const top = 145 + row * 150;
    addShape(slide, `toc-${entryIndex + 1}-circle`, "ellipse", { left, top: top + 16, width: 54, height: 54 }, number === "A" ? COLORS.section : COLORS.primary);
    addText(slide, `toc-${entryIndex + 1}-number`, number, { left, top: top + 16, width: 54, height: 54 }, { fontSize: 21, color: COLORS.white, bold: true, alignment: "center" });
    addText(slide, `toc-${entryIndex + 1}-title`, title, { left: left + 76, top, width: 440, height: 48 }, { fontSize: 24, color: COLORS.dark, bold: true });
    addText(slide, `toc-${entryIndex + 1}-subtitle`, subtitle, { left: left + 76, top: top + 50, width: 440, height: 44 }, { fontSize: 16, color: COLORS.muted, verticalAlignment: "top" });
  });
  addFooter(slide, index + 1, total);
  addNavigationSymbols(slide);
  addSideRail(slide, index, total, sectionIndexes);
  slide.speakerNotes.textFrame.setText(model.notes || "");
}

async function addContentSlide(presentation, model, index, total, groupIndexes, sectionIndexes) {
  const slide = presentation.slides.add();
  slide.background.fill = COLORS.white;
  addSmoothbar(slide, model.group, index, groupIndexes);
  addFrameTitle(slide, model.title);
  const lines = textLines(model);
  if (model.tables.length) {
    const intro = lines.slice(0, 3);
    if (intro.length) addBulletList(slide, intro, { left: 58, top: 112, width: 1160, height: 92 }, { fontSize: 19 });
    addNativeTable(slide, model.tables[0], { left: 58, top: intro.length ? 215 : 125, width: 1150, height: intro.length ? 390 : 485 });
  } else if (model.images.length) {
    const cardPairs = pairCardLines(lines);
    if (cardPairs) {
      const cardStackHeight = cardPairs.length === 2 ? 280 : cardPairs.length === 3 ? 354 : 460;
      addCardStack(slide, cardPairs, { left: 40, top: 386 - cardStackHeight / 2, width: 585, height: cardStackHeight });
      await addImages(slide, model.images.slice(0, 2), { left: 650, top: 196, width: 575, height: 382 });
    } else {
      addBulletList(slide, lines, { left: 48, top: 122, width: 577, height: 492 });
      await addImages(slide, model.images.slice(0, 2), { left: 650, top: 112, width: 575, height: 516 });
    }
  } else {
    addBulletList(slide, lines, { left: 66, top: 125, width: 1135, height: 485 });
  }
  addFooter(slide, index + 1, total);
  addNavigationSymbols(slide);
  addSideRail(slide, index, total, sectionIndexes);
  slide.speakerNotes.textFrame.setText(model.notes || "");
}

async function addClosingSlide(presentation, model, index, total, logo, groupIndexes, sectionIndexes) {
  const slide = presentation.slides.add();
  slide.background.fill = COLORS.white;
  addSmoothbar(slide, model.group, index, groupIndexes);
  slide.images.add({
    name: "closing-seal",
    blob: logo,
    contentType: "image/jpeg",
    alt: "华中师范大学校徽",
    fit: "contain",
    position: { left: 570, top: 180, width: 140, height: 140 },
  });
  addText(slide, "closing-title", model.title, { left: 220, top: 345, width: 840, height: 80 }, { fontSize: 54, color: COLORS.dark, bold: true, alignment: "center" });
  addText(slide, "closing-subtitle", model.subtitle, { left: 260, top: 438, width: 760, height: 48 }, { fontSize: 26, color: COLORS.muted, alignment: "center" });
  addFooter(slide, index + 1, total);
  addNavigationSymbols(slide);
  addSideRail(slide, index, total, sectionIndexes);
  slide.speakerNotes.textFrame.setText(model.notes || "");
}

async function writeBlob(file, blob) {
  await fs.writeFile(file, new Uint8Array(await blob.arrayBuffer()));
}

async function main() {
  await Promise.all([fs.mkdir(PREVIEW, { recursive: true }), fs.mkdir(LAYOUT, { recursive: true }), fs.mkdir(QA, { recursive: true }), fs.mkdir(path.dirname(OUTPUT), { recursive: true })]);
  const models = JSON.parse(await fs.readFile(MODEL_PATH, "utf8"));
  const htmlLayouts = JSON.parse(await fs.readFile(HTML_LAYOUT_PATH, "utf8"));
  const total = models.length;
  if (htmlLayouts.length !== total) {
    throw new Error(`HTML layout count ${htmlLayouts.length} does not match model count ${total}`);
  }
  const presentation = Presentation.create({ slideSize: { width: WIDTH, height: HEIGHT } });
  const logo = await readImageBlob(path.join(ROOT, "assets", "ccnu-logo.jpg"));
  const groupIndexes = Object.fromEntries(GROUPS.map(group => [group.id, models.map((model, index) => ({ model, index })).filter(entry => entry.model.group === group.id).map(entry => entry.index)]));
  const sectionIndexes = new Set(models.map((model, index) => model.kind === "section" ? index : -1).filter(index => index >= 0));

  for (const [index, model] of models.entries()) {
    if (model.kind === "title") await addTitleSlide(presentation, model, index, total, logo, groupIndexes, sectionIndexes);
    else if (model.kind === "section") addSectionSlide(presentation, model, index, total, groupIndexes, sectionIndexes);
    else if (model.kind === "closing") await addClosingSlide(presentation, model, index, total, logo, groupIndexes, sectionIndexes);
    else await addHtmlContent(presentation, model, htmlLayouts[index], index, total, groupIndexes, sectionIndexes);
  }

  for (const [index, slide] of presentation.slides.items.entries()) {
    const stem = `slide-${String(index + 1).padStart(2, "0")}`;
    await writeBlob(path.join(PREVIEW, `${stem}.png`), await presentation.export({ slide, format: "png", scale: 1 }));
    await fs.writeFile(path.join(LAYOUT, `${stem}.layout.json`), await (await slide.export({ format: "layout" })).text());
  }
  await writeBlob(path.join(QA, "deck-montage.webp"), await presentation.export({ format: "webp", montage: true, scale: 1 }));
  const inspect = await presentation.inspect({ kind: "slide,textbox,shape,image,table,chart,notes", maxChars: 120000 });
  await fs.writeFile(path.join(QA, "inspect.ndjson"), inspect.ndjson);
  const pptx = await PresentationFile.exportPptx(presentation);
  await pptx.save(OUTPUT);

  const imported = await PresentationFile.importPptx(await FileBlob.load(OUTPUT));
  const importedInspect = await imported.inspect({ kind: "slide,textbox,shape,image,table,chart,notes", maxChars: 120000 });
  await fs.writeFile(path.join(QA, "imported-inspect.ndjson"), importedInspect.ndjson);
  await writeBlob(path.join(QA, "imported-montage.webp"), await imported.export({ format: "webp", montage: true, scale: 1 }));

  console.log(JSON.stringify({
    output: OUTPUT,
    slides: total,
    referenceSlides: models.filter(model => model.kind === "references").length,
    references: models.reduce((sum, model) => sum + model.references.length, 0),
    images: models.reduce((sum, model) => sum + model.images.length, 0),
  }, null, 2));
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
