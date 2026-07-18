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
};
const FONT = "STKaiti";
const SECTIONS = ["研究背景", "方法与技术", "实践与总结"];
const TOTAL = 5;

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

function addSmoothbar(slide, activeIndex, progress = [1, 0, 0]) {
  const sectionWidth = WIDTH / SECTIONS.length;
  SECTIONS.forEach((section, index) => {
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
      section,
      { left: index * sectionWidth, top: 4, width: sectionWidth, height: 18 },
      { fontSize: 13, color: COLORS.white, alignment: "center" },
    );
    const dotCount = [4, 5, 4][index];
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

function addFooter(slide, page) {
  addShape(slide, "footer-upper", "rect", { left: 0, top: FOOT_TOP, width: WIDTH, height: FOOT_ROW_H }, COLORS.medium);
  addShape(slide, "footer-lower", "rect", { left: 0, top: FOOT_TOP + FOOT_ROW_H, width: WIDTH, height: FOOT_ROW_H }, COLORS.dark);
  addText(slide, "footer-author", "作者姓名", { left: 52, top: FOOT_TOP, width: 280, height: FOOT_ROW_H }, { fontSize: 11, color: COLORS.white });
  addText(slide, "footer-institute", "华中师范大学 · 所属院系", { left: 820, top: FOOT_TOP, width: 408, height: FOOT_ROW_H }, { fontSize: 11, color: COLORS.white, alignment: "right" });
  addText(slide, "footer-short-title", "演示文稿短标题", { left: 52, top: FOOT_TOP + FOOT_ROW_H, width: 480, height: FOOT_ROW_H }, { fontSize: 11, color: COLORS.white });
  addText(slide, "footer-counter", `${page} / ${TOTAL}`, { left: 1120, top: FOOT_TOP + FOOT_ROW_H, width: 108, height: FOOT_ROW_H }, { fontSize: 11, color: COLORS.white, alignment: "right" });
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

function addToc(slide, active = null) {
  const labels = ["研究背景", "方法与技术", "实践与总结"];
  labels.forEach((label, index) => {
    const isShaded = active !== null && index !== active;
    const color = isShaded ? "#BDC9CC" : COLORS.primary;
    addShape(slide, `toc-${index + 1}-circle`, "ellipse", { left: 52, top: 238 + index * 90, width: 30, height: 30 }, color);
    addText(slide, `toc-${index + 1}-number`, String(index + 1), { left: 52, top: 238 + index * 90, width: 30, height: 30 }, { fontSize: 16, color: COLORS.white, bold: true, alignment: "center" });
    addText(slide, `toc-${index + 1}-label`, label, { left: 102, top: 230 + index * 90, width: 620, height: 46 }, { fontSize: 27, color: isShaded ? COLORS.shade : COLORS.primary });
  });
}

async function readImageBlob(imagePath) {
  const bytes = await fs.readFile(imagePath);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

async function build(outputDir, logoPath) {
  await fs.mkdir(outputDir, { recursive: true });
  const presentation = Presentation.create({ slideSize: { width: WIDTH, height: HEIGHT } });

  const titleSlide = presentation.slides.add();
  titleSlide.background.fill = COLORS.white;
  addSmoothbar(titleSlide, 0, [1, 0, 0]);
  addShape(titleSlide, "title-white-separation", "rect", { left: 0, top: NAV_H, width: WIDTH, height: 49 }, COLORS.white);
  addShape(titleSlide, "title-band", "rect", { left: 80, top: 92, width: 1120, height: 105 }, COLORS.primary);
  addText(titleSlide, "deck-title", "演示文稿标题", { left: 120, top: 92, width: 1040, height: 105 }, { fontSize: 52, color: COLORS.white, bold: true, alignment: "center" });
  addText(titleSlide, "author", "作者姓名", { left: 390, top: 250, width: 500, height: 44 }, { fontSize: 32, bold: true, alignment: "center" });
  addText(titleSlide, "institute", "华中师范大学 · 所属院系", { left: 340, top: 306, width: 600, height: 40 }, { fontSize: 27, alignment: "center" });
  addText(titleSlide, "venue-date", "会议名称 · 2026", { left: 390, top: 352, width: 500, height: 38 }, { fontSize: 27, color: COLORS.muted, alignment: "center" });
  titleSlide.images.add({
    name: "ccnu-seal",
    blob: await readImageBlob(logoPath),
    contentType: "image/png",
    alt: "华中师范大学校徽",
    fit: "contain",
    position: { left: 590, top: 420, width: 100, height: 100 },
    geometry: "ellipse",
  });
  addFooter(titleSlide, 1);
  addNavigationSymbols(titleSlide);

  const contentsSlide = presentation.slides.add();
  contentsSlide.background.fill = COLORS.white;
  addSmoothbar(contentsSlide, 0, [1, 0, 0]);
  addFrameTitle(contentsSlide, "目录");
  addToc(contentsSlide);
  addFooter(contentsSlide, 2);
  addNavigationSymbols(contentsSlide);

  const overviewSlide = presentation.slides.add();
  overviewSlide.background.fill = COLORS.white;
  addSmoothbar(overviewSlide, 0, [1, 0, 0]);
  addFrameTitle(overviewSlide, "章节概览");
  addToc(overviewSlide, 0);
  addFooter(overviewSlide, 3);
  addNavigationSymbols(overviewSlide);

  const contentSlide = presentation.slides.add();
  contentSlide.background.fill = COLORS.white;
  addSmoothbar(contentSlide, 1, [4, 1, 0]);
  addFrameTitle(contentSlide, "核心概念：示例定义");
  addShape(contentSlide, "definition-body", "rect", { left: 70, top: 180, width: 1140, height: 132 }, COLORS.white);
  addShape(contentSlide, "definition-title-band", "rect", { left: 70, top: 180, width: 1140, height: 52 }, COLORS.primary);
  addText(contentSlide, "definition-title", "定义（示例）", { left: 84, top: 180, width: 1100, height: 52 }, { fontSize: 24, color: COLORS.white, bold: true });
  addText(contentSlide, "definition-copy", "在此放置不超过三行的定义、定理或核心方法说明。内容较多时，应拆分到后续页面。", { left: 84, top: 240, width: 1100, height: 64 }, { fontSize: 24 });
  addText(contentSlide, "editable-equation", "f(x) = Σᵢ₌₁ⁿ wᵢ φᵢ(x)", { left: 300, top: 366, width: 680, height: 58 }, { typeface: "Cambria Math", fontSize: 30, color: COLORS.dark, alignment: "center" });
  addShape(contentSlide, "takeaway-bullet", "ellipse", { left: 110, top: 524, width: 10, height: 10 }, COLORS.primary);
  addText(contentSlide, "takeaway", "核心直觉：用一句简洁、可口述的话说明听众应当记住什么。", { left: 140, top: 506, width: 1000, height: 48 }, { fontSize: 24 });
  addFooter(contentSlide, 4);
  addNavigationSymbols(contentSlide);

  const conclusionSlide = presentation.slides.add();
  conclusionSlide.background.fill = COLORS.white;
  addSmoothbar(conclusionSlide, 2, [4, 5, 1]);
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
  addFooter(conclusionSlide, 5);
  addNavigationSymbols(conclusionSlide);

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

build(outputDir, logoPath).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
