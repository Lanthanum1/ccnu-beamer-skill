#!/usr/bin/env node
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const [htmlArg, outputArg, executableArg] = process.argv.slice(2);
if (!htmlArg || !outputArg) {
  console.error("usage: extract_html_layout.mjs <deck.html> <layout.json> [chrome-executable]");
  process.exit(2);
}

const htmlPath = path.resolve(htmlArg);
const outputPath = path.resolve(outputArg);
const require = createRequire(import.meta.url);
const moduleRoots = [
  process.env.CODEX_NODE_MODULES,
  path.join(os.homedir(), ".cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules"),
  path.resolve("node_modules"),
].filter(Boolean);
const playwrightEntry = require.resolve("playwright", { paths: moduleRoots });
const playwright = await import(pathToFileURL(playwrightEntry));
const chromium = playwright.chromium || playwright.default?.chromium;
if (!chromium) throw new Error(`Unable to load Chromium from ${playwrightEntry}`);
const executablePath = executableArg || (
  process.platform === "darwin"
    ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    : undefined
);
const browser = await chromium.launch({ headless: true, executablePath });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
await page.goto(`file://${htmlPath}`);
await page.waitForTimeout(800);

const layouts = await page.evaluate(() => {
  const round = value => Math.round(value * 100) / 100;
  const clean = value => value.replace(/\s+/g, " ").trim();
  const richSelector = [
    ".callout>strong",
    ".decision b", ".decision span",
    ".big-method b", ".big-method span",
    ".formula-flow b", ".formula-flow strong", ".formula-flow span",
    ".step-stack b", ".step-stack strong", ".step-stack span",
    ".constraint-map>span", ".constraint-map>strong",
  ].join(",");

  function isTextTarget(element) {
    if (element.closest(".speaker-notes,.image-fallback")) return false;
    if (element.closest(".reference-list")) return element.matches(".reference-list>li");
    if (element.matches(`.item-list>li,.enum-list>li,th,td,figcaption,pre,.source-note,.equation,.code-label,${richSelector}`)) return true;
    if (element.matches("h1,h2,h3,h4,p")) return true;
    return element.matches("strong,span,small")
      && element.parentElement?.matches(".stat,.big-method,.decision,.toc-entry,.meta,.title-body,.closing-body");
  }

  function visualLines(element, frameRect) {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const groups = [];
    let node;
    while ((node = walker.nextNode())) {
      for (let index = 0; index < node.data.length; index += 1) {
        const range = document.createRange();
        range.setStart(node, index);
        range.setEnd(node, index + 1);
        const rect = range.getBoundingClientRect();
        if (!rect.width && !rect.height) continue;
        let group = groups.find(candidate => Math.abs(candidate.top - rect.top) < 2);
        if (!group) {
          group = { top: rect.top, left: rect.left, right: rect.right, bottom: rect.bottom, text: "" };
          groups.push(group);
        }
        group.left = Math.min(group.left, rect.left);
        group.right = Math.max(group.right, rect.right);
        group.bottom = Math.max(group.bottom, rect.bottom);
        group.text += node.data[index];
      }
    }
    groups.sort((a, b) => a.top - b.top || a.left - b.left);
    if (element.matches(".item-list>li") && groups[0]) groups[0].text = `• ${groups[0].text}`;
    if (element.matches(".enum-list>li") && groups[0]) {
      groups[0].text = `${Array.from(element.parentElement.children).indexOf(element) + 1}. ${groups[0].text}`;
    }
    return groups.map(group => ({
      text: clean(group.text),
      rect: {
        left: round(group.left - frameRect.left),
        top: round(group.top - frameRect.top),
        width: round(group.right - group.left),
        height: round(group.bottom - group.top),
      },
    })).filter(line => line.text);
  }

  return [...document.querySelectorAll(".frame")].map((frame, frameIndex) => {
    const frameRect = frame.getBoundingClientRect();
    const localRect = element => {
      const rect = element.getBoundingClientRect();
      return {
        left: round(rect.left - frameRect.left),
        top: round(rect.top - frameRect.top),
        width: round(rect.width),
        height: round(rect.height),
      };
    };
    const content = frame.querySelector(".frame-content");
    if (!content) return { index: frameIndex + 1, boxes: [], texts: [], images: [] };
    const elements = [...content.querySelectorAll("*")];
    const boxes = elements.filter(element => {
      if (element.matches("img,svg,*[hidden],.image-fallback")) return false;
      const style = getComputedStyle(element);
      const hasBackground = style.backgroundColor
        && style.backgroundColor !== "rgba(0, 0, 0, 0)"
        && style.backgroundColor !== "transparent";
      const hasBorder = ["Top", "Right", "Bottom", "Left"].some(side =>
        parseFloat(style[`border${side}Width`]) > 0 && style[`border${side}Style`] !== "none");
      const rect = element.getBoundingClientRect();
      return (hasBackground || hasBorder) && rect.width > 1 && rect.height > 1;
    }).map((element, index) => {
      const style = getComputedStyle(element);
      return {
        name: `html-box-${index + 1}`,
        tag: element.tagName.toLowerCase(),
        className: element.className || "",
        rect: localRect(element),
        style: {
          backgroundColor: style.backgroundColor,
          borderTopColor: style.borderTopColor,
          borderRightColor: style.borderRightColor,
          borderBottomColor: style.borderBottomColor,
          borderLeftColor: style.borderLeftColor,
          borderTopWidth: parseFloat(style.borderTopWidth) || 0,
          borderRightWidth: parseFloat(style.borderRightWidth) || 0,
          borderBottomWidth: parseFloat(style.borderBottomWidth) || 0,
          borderLeftWidth: parseFloat(style.borderLeftWidth) || 0,
          borderRadius: parseFloat(style.borderRadius) || 0,
        },
      };
    });
    const texts = elements.filter(isTextTarget).map((element, index) => {
      const style = getComputedStyle(element);
      return {
        name: `html-text-${index + 1}`,
        tag: element.tagName.toLowerCase(),
        className: element.className || "",
        text: clean(element.textContent || ""),
        rect: localRect(element),
        lines: visualLines(element, frameRect),
        style: {
          fontFamily: style.fontFamily,
          fontSize: parseFloat(style.fontSize) || 20,
          fontWeight: style.fontWeight,
          fontStyle: style.fontStyle,
          color: style.color,
          textAlign: style.textAlign,
          lineHeight: parseFloat(style.lineHeight) || 0,
        },
      };
    }).filter(item => item.text && item.rect.width > 1 && item.rect.height > 1);
    const images = [...content.querySelectorAll("figure.image-panel img")].map((element, index) => ({
      name: `html-image-${index + 1}`,
      alt: element.alt || "",
      rect: localRect(element),
      fit: getComputedStyle(element).objectFit || "contain",
    }));
    return {
      index: frameIndex + 1,
      title: clean(frame.querySelector(".frame-title,.headline")?.textContent || ""),
      boxes,
      texts,
      images,
    };
  });
});

await browser.close();
await fs.mkdir(path.dirname(outputPath), { recursive: true });
await fs.writeFile(outputPath, `${JSON.stringify(layouts, null, 2)}\n`);
console.log(JSON.stringify({
  html: htmlPath,
  output: outputPath,
  frames: layouts.length,
  boxes: layouts.reduce((sum, frame) => sum + frame.boxes.length, 0),
  texts: layouts.reduce((sum, frame) => sum + frame.texts.length, 0),
  images: layouts.reduce((sum, frame) => sum + frame.images.length, 0),
}, null, 2));
