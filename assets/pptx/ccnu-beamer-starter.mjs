import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Presentation, PresentationFile } from "@oai/artifact-tool";

const WIDTH = 1280;
const HEIGHT = 720;
const NAV_H = 43;
const TITLE_H = 50;
const FOOT_TOP = 667;
const FOOT_ROW_H = 26.5;
const RAIL_LEFT = 1248;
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
const FONT = "STKaiti";
const DEFAULT_CONFIG = {
  title: "演示文稿标题",
  subtitle: "用一句话说明演示范围或核心问题",
  author: "作者姓名",
  institute: "华中师范大学计算机学院",
  shortTitle: "演示文稿短标题",
  date: "",
  sections: ["研究背景", "方法与技术", "实践与总结"],
};

function localChineseDate(value = new Date()) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error(`Invalid presentation date: ${value}`);
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
}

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
  shape.text = text;
  shape.text.style = {
    typeface: options.typeface || FONT,
    fontSize: options.fontSize || 24,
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

function addSmoothbar(slide, sections, activeIndex, progress = []) {
  const sectionWidth = WIDTH / sections.length;
  sections.forEach((section, index) => {
    addShape(
      slide,
      `nav-${index + 1}-background`,
      "rect",
      { left: index * sectionWidth, top: 0, width: sectionWidth, height: NAV_H },
      index === activeIndex ? COLORS.active : COLORS.dark,
      "#356776",
    );
    addText(
      slide,
      `nav-${index + 1}-label`,
      section.label,
      { left: index * sectionWidth, top: 4, width: sectionWidth, height: 18 },
      { fontSize: 13, color: COLORS.white, alignment: "center" },
    );
    const dotCount = section.dotCount || 4;
    const dotGap = 13;
    const dotsWidth = dotCount * 6 + (dotCount - 1) * (dotGap - 6);
    const start = index * sectionWidth + (sectionWidth - dotsWidth) / 2;
    for (let dot = 0; dot < dotCount; dot += 1) {
      addShape(
        slide,
        `nav-${index + 1}-dot-${dot + 1}`,
        "ellipse",
        { left: start + dot * dotGap, top: 25, width: 6, height: 6 },
        dot < progress[index] ? COLORS.white : "none",
        COLORS.white,
      );
    }
  });
}

function addFooter(slide, page, total, config) {
  addShape(slide, "footer-upper", "rect", { left: 0, top: FOOT_TOP, width: WIDTH, height: FOOT_ROW_H }, COLORS.medium);
  addShape(slide, "footer-lower", "rect", { left: 0, top: FOOT_TOP + FOOT_ROW_H, width: WIDTH, height: FOOT_ROW_H }, COLORS.dark);
  addText(slide, "footer-author", config.author, { left: 52, top: FOOT_TOP, width: 280, height: FOOT_ROW_H }, { fontSize: 11, color: COLORS.white });
  addText(slide, "footer-institute", config.institute, { left: 820, top: FOOT_TOP, width: 408, height: FOOT_ROW_H }, { fontSize: 11, color: COLORS.white, alignment: "right" });
  addText(slide, "footer-short-title", config.shortTitle, { left: 52, top: FOOT_TOP + FOOT_ROW_H, width: 560, height: FOOT_ROW_H }, { fontSize: 11, color: COLORS.white });
  addText(slide, "footer-counter", `${page} / ${total}`, { left: 1120, top: FOOT_TOP + FOOT_ROW_H, width: 108, height: FOOT_ROW_H }, { fontSize: 11, color: COLORS.white, alignment: "right" });
  addShape(slide, "footer-progress", "rect", { left: 0, top: HEIGHT - 2, width: WIDTH * page / total, height: 2 }, "#9FD1DC");
}

function addFrameTitle(slide, title) {
  addShape(slide, "frame-title-band", "rect", { left: 0, top: NAV_H, width: WIDTH, height: TITLE_H }, COLORS.primary);
  addText(slide, "frame-title", title, { left: 52, top: NAV_H, width: 1176, height: TITLE_H }, { fontSize: 32, color: COLORS.white, bold: true });
}

function addNavigationSymbols(slide) {
  const symbols = ["⌂", "◀", "▶", "■"];
  symbols.forEach((symbol, index) => {
    addText(
      slide,
      `beamer-nav-${index + 1}`,
      symbol,
      { left: 1140 + index * 24, top: 640, width: 20, height: 18 },
      { fontSize: 12, color: "#9BC0C9", alignment: "center" },
    );
  });
}

function addSideRail(slide, current, total, sectionIndexes) {
  addShape(slide, "side-rail-background", "rect", { left: RAIL_LEFT, top: NAV_H, width: WIDTH - RAIL_LEFT, height: FOOT_TOP - NAV_H }, COLORS.white, "#E4E7E8");
  addShape(slide, "side-rail-rule", "rect", { left: 1263.5, top: NAV_H, width: 1, height: FOOT_TOP - NAV_H }, "#E0E3E4");
  const usable = FOOT_TOP - NAV_H - 18;
  const step = usable / Math.max(1, total - 1);
  for (let index = 0; index < total; index += 1) {
    const active = index === current;
    const size = active ? 10 : 3.5;
    const fill = active ? COLORS.current : sectionIndexes.has(index) ? COLORS.section : COLORS.rail;
    addShape(slide, `side-rail-dot-${index + 1}`, "ellipse", {
      left: 1264 - size / 2,
      top: NAV_H + 9 + index * step - size / 2,
      width: size,
      height: size,
    }, fill);
  }
}

function addToc(slide, labels, active = null) {
  labels.forEach((label, index) => {
    const isShaded = active !== null && index !== active;
    const color = isShaded ? "#BDC9CC" : COLORS.primary;
    addShape(slide, `toc-${index + 1}-circle`, "ellipse", { left: 52, top: 238 + index * 90, width: 30, height: 30 }, color);
    addText(slide, `toc-${index + 1}-number`, String(index + 1), { left: 52, top: 238 + index * 90, width: 30, height: 30 }, { fontSize: 16, color: COLORS.white, bold: true, alignment: "center" });
    addText(slide, `toc-${index + 1}-label`, label, { left: 102, top: 230 + index * 90, width: 620, height: 46 }, { fontSize: 27, color: isShaded ? COLORS.shade : COLORS.primary });
  });
}

function addCardStack(slide, cards, frame) {
  const gap = 12;
  const cardHeight = (frame.height - gap * (cards.length - 1)) / cards.length;
  cards.forEach((card, index) => {
    const top = frame.top + index * (cardHeight + gap);
    const emphasized = Boolean(card.emphasized);
    addShape(slide, `content-card-${index + 1}`, "rect", { left: frame.left, top, width: frame.width, height: cardHeight }, emphasized ? COLORS.pale : "#F8FAFB", "#B9D0D6");
    if (emphasized) addShape(slide, `content-card-${index + 1}-accent`, "rect", { left: frame.left, top, width: 6, height: cardHeight }, "#2C8C78");
    const inset = emphasized ? 20 : 16;
    addText(slide, `content-card-${index + 1}-label`, card.label, { left: frame.left + inset, top: top + 8, width: frame.width - inset - 14, height: 30 }, { fontSize: 20, color: COLORS.dark, bold: true });
    addText(slide, `content-card-${index + 1}-detail`, card.detail, { left: frame.left + inset, top: top + 38, width: frame.width - inset - 14, height: cardHeight - 46 }, { fontSize: 19, verticalAlignment: "top" });
  });
}

function formatIEEEReference(reference, number, accessDate) {
  const source = reference.source ? ` ${reference.source}.` : "";
  const online = reference.url ? ` [Online]. Available: ${reference.url}. [Accessed: ${accessDate}].` : "";
  return `[${reference.number || number}] “${reference.title},”${source}${online}`;
}

async function readImageBlob(imagePath) {
  const bytes = await fs.readFile(imagePath);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

async function build(outputDir, logoPath, userConfig = {}) {
  await fs.mkdir(outputDir, { recursive: true });
  const config = { ...DEFAULT_CONFIG, ...userConfig };
  config.date = config.date ? localChineseDate(config.date) : localChineseDate();
  config.sections = config.sections.map(section => typeof section === "string" ? { label: section, dotCount: 4 } : section);
  const sectionLabels = config.sections.map(section => section.label);
  const total = 6;
  const sectionIndexes = new Set([2]);
  const presentation = Presentation.create({ slideSize: { width: WIDTH, height: HEIGHT } });

  const titleSlide = presentation.slides.add();
  titleSlide.background.fill = COLORS.white;
  addSmoothbar(titleSlide, config.sections, 0, [1, 0, 0]);
  addShape(titleSlide, "title-white-separation", "rect", { left: 0, top: NAV_H, width: WIDTH, height: 49 }, COLORS.white);
  addShape(titleSlide, "title-band", "rect", { left: 80, top: 92, width: 1120, height: 105 }, COLORS.primary);
  addText(titleSlide, "deck-title", config.title, { left: 120, top: 92, width: 1040, height: 105 }, { fontSize: 52, color: COLORS.white, bold: true, alignment: "center" });
  addText(titleSlide, "deck-subtitle", config.subtitle, { left: 260, top: 228, width: 760, height: 38 }, { fontSize: 25, color: COLORS.dark, alignment: "center" });
  addText(titleSlide, "author", config.author, { left: 390, top: 280, width: 500, height: 44 }, { fontSize: 32, bold: true, alignment: "center" });
  addText(titleSlide, "institute", config.institute, { left: 340, top: 332, width: 600, height: 40 }, { fontSize: 27, alignment: "center" });
  addText(titleSlide, "presentation-date", config.date, { left: 390, top: 378, width: 500, height: 38 }, { fontSize: 27, color: COLORS.muted, alignment: "center" });
  titleSlide.images.add({
    name: "ccnu-seal",
    blob: await readImageBlob(logoPath),
    contentType: "image/png",
    alt: "华中师范大学校徽",
    fit: "contain",
    position: { left: 590, top: 456, width: 100, height: 100 },
    geometry: "ellipse",
  });
  addFooter(titleSlide, 1, total, config);
  addNavigationSymbols(titleSlide);
  addSideRail(titleSlide, 0, total, sectionIndexes);

  const contentsSlide = presentation.slides.add();
  contentsSlide.background.fill = COLORS.white;
  addSmoothbar(contentsSlide, config.sections, 0, [1, 0, 0]);
  addFrameTitle(contentsSlide, "目录");
  addToc(contentsSlide, sectionLabels);
  addFooter(contentsSlide, 2, total, config);
  addNavigationSymbols(contentsSlide);
  addSideRail(contentsSlide, 1, total, sectionIndexes);

  const overviewSlide = presentation.slides.add();
  overviewSlide.background.fill = COLORS.white;
  addSmoothbar(overviewSlide, config.sections, 0, [1, 0, 0]);
  addFrameTitle(overviewSlide, "章节概览");
  addToc(overviewSlide, sectionLabels, 0);
  addFooter(overviewSlide, 3, total, config);
  addNavigationSymbols(overviewSlide);
  addSideRail(overviewSlide, 2, total, sectionIndexes);

  const contentSlide = presentation.slides.add();
  contentSlide.background.fill = COLORS.white;
  addSmoothbar(contentSlide, config.sections, 1, [4, 1, 0]);
  addFrameTitle(contentSlide, "核心概念：卡片与强调框");
  addCardStack(contentSlide, [
    { label: "定义", detail: "在此放置不超过三行的定义、定理或核心方法说明。" },
    { label: "方法", detail: "保留 HTML 中的卡片层级、边框、留白与文字角色。" },
    { label: "核心记忆点", detail: "不要把卡片、callout 或比较行平替为普通项目符号。", emphasized: true },
  ], { left: 70, top: 155, width: 1140, height: 420 });
  addFooter(contentSlide, 4, total, config);
  addNavigationSymbols(contentSlide);
  addSideRail(contentSlide, 3, total, sectionIndexes);

  const referencesSlide = presentation.slides.add();
  referencesSlide.background.fill = COLORS.white;
  addSmoothbar(referencesSlide, config.sections, 2, [4, 4, 1]);
  addFrameTitle(referencesSlide, "参考文献");
  const accessDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(new Date());
  const references = [
    { title: "文章或论文标题", source: "来源名称", url: "https://example.com/source-1" },
    { title: "第二条参考资料标题", source: "期刊、会议或网站", url: "https://example.com/source-2" },
  ];
  references.forEach((reference, index) => addText(
    referencesSlide,
    `reference-${index + 1}-ieee`,
    formatIEEEReference(reference, index + 1, accessDate),
    { left: 70, top: 155 + index * 150, width: 1140, height: 116 },
    { fontSize: 18, verticalAlignment: "top", insets: { top: 0, right: 0, bottom: 0, left: index ? 0 : 0 } },
  ));
  addFooter(referencesSlide, 5, total, config);
  addNavigationSymbols(referencesSlide);
  addSideRail(referencesSlide, 4, total, sectionIndexes);

  const conclusionSlide = presentation.slides.add();
  conclusionSlide.background.fill = COLORS.white;
  addSmoothbar(conclusionSlide, config.sections, 2, [4, 4, 4]);
  addFrameTitle(conclusionSlide, "核心结论");
  const conclusions = [
    "用一句话重申问题与核心方法。",
    "用一句话说明最重要的技术或研究结论。",
    "用一句话说明实践意义或下一步工作。",
  ];
  conclusions.forEach((text, index) => {
    addShape(conclusionSlide, `conclusion-${index + 1}-bullet`, "ellipse", { left: 52, top: 270 + index * 74, width: 10, height: 10 }, COLORS.primary);
    addText(conclusionSlide, `conclusion-${index + 1}`, text, { left: 76, top: 252 + index * 74, width: 1120, height: 48 }, { fontSize: 24 });
  });
  addFooter(conclusionSlide, 6, total, config);
  addNavigationSymbols(conclusionSlide);
  addSideRail(conclusionSlide, 5, total, sectionIndexes);

  for (const [index, slide] of presentation.slides.items.entries()) {
    const stem = `slide-${String(index + 1).padStart(2, "0")}`;
    const png = await presentation.export({ slide, format: "png", scale: 1 });
    await fs.writeFile(path.join(outputDir, `${stem}.png`), new Uint8Array(await png.arrayBuffer()));
    const layout = await slide.export({ format: "layout" });
    await fs.writeFile(path.join(outputDir, `${stem}.layout.json`), await layout.text());
  }

  const montage = await presentation.export({ format: "webp", montage: true, scale: 1 });
  await fs.writeFile(path.join(outputDir, "ccnu-beamer-montage.webp"), new Uint8Array(await montage.arrayBuffer()));
  const inspect = await presentation.inspect({ kind: "slide,textbox,shape,image,table,chart", maxChars: 30000 });
  await fs.writeFile(path.join(outputDir, "ccnu-beamer-inspect.ndjson"), inspect.ndjson);
  const pptx = await PresentationFile.exportPptx(presentation);
  await pptx.save(path.join(outputDir, "ccnu-beamer-editable.pptx"));
}

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const outputDir = path.resolve(process.argv[2] || "output");
const logoPath = path.resolve(process.argv[3] || path.join(scriptDir, "ccnu-logo.jpg"));
const configPath = process.argv[4] ? path.resolve(process.argv[4]) : null;

const userConfig = configPath ? JSON.parse(await fs.readFile(configPath, "utf8")) : {};
build(outputDir, logoPath, userConfig).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
