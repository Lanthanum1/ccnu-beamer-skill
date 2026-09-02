#!/usr/bin/env node
/**
 * Extract an editable, full-frame DOM paint manifest from an approved HTML deck.
 * This intentionally records DOM geometry and computed paint only: it never takes
 * screenshots or emits a raster representation of a slide.
 *
 * Schema notes: CSS gradients/background images are retained as CSS strings, and
 * zOrder is a deterministic DOM/stacking-context approximation (not a browser
 * display-list dump). Canvas, SVG internals, and generated glyph outlines cannot
 * be converted into native PowerPoint objects by this manifest alone.
 */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const rawArgs = process.argv.slice(2);
const positional = [];
let executableArg;
let indexOnly = false;
let requestedFrameIds = null;
for (let index = 0; index < rawArgs.length; index += 1) {
  const arg = rawArgs[index];
  if (arg === "--index-only") { indexOnly = true; continue; }
  if (arg === "--frame-ids") {
    const value = rawArgs[++index];
    if (!value) throw new Error("--frame-ids requires a comma-separated list of frame ids.");
    requestedFrameIds = new Set(value.split(",").map(id => id.trim()).filter(Boolean));
    continue;
  }
  if (arg === "--chrome") {
    executableArg = rawArgs[++index];
    if (!executableArg) throw new Error("--chrome requires an executable path.");
    continue;
  }
  positional.push(arg);
}
const [htmlArg, outputArg, legacyExecutableArg] = positional;
if (legacyExecutableArg) executableArg ||= legacyExecutableArg;
if (!htmlArg || !outputArg) {
  console.error("usage: extract_html_pptx_layout.mjs <deck.html> <new-output.json> [chrome-executable] [--frame-ids id,id] [--index-only] [--chrome executable]");
  process.exit(2);
}

const htmlPath = path.resolve(htmlArg);
const outputPath = path.resolve(outputArg);
await fs.access(htmlPath);
try {
  await fs.access(outputPath);
  throw new Error(`Refusing to overwrite existing output: ${outputPath}`);
} catch (error) {
  if (error?.code !== "ENOENT") throw error;
}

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

function cssIdent(value) {
  return String(value).replace(/[^A-Za-z0-9_-]/g, char => `\\${char}`);
}

const executablePath = executableArg || (process.platform === "darwin"
  ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  : undefined);
const browser = await chromium.launch({ headless: true, executablePath });

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(htmlPath).href, { waitUntil: "domcontentloaded", timeout: 30_000 });
  // The drawer is intentionally hidden rather than measured: it is not initially visible.
  await page.addStyleTag({ content: "#thumbnail-drawer,.thumbnail-drawer{display:none!important}" });
  await page.evaluate(async () => {
    await Promise.race([document.fonts?.ready, new Promise(resolve => setTimeout(resolve, 8_000))]);
    const images = [...document.images];
    await Promise.race([
      Promise.all(images.map(image => image.complete ? undefined : new Promise(resolve => {
        image.addEventListener("load", resolve, { once: true });
        image.addEventListener("error", resolve, { once: true });
      }))),
      new Promise(resolve => setTimeout(resolve, 8_000)),
    ]);
  });
  const frameInventory = await page.evaluate(() => {
    const digest = value => {
      // FNV-1a is deliberately used only as a compact change detector. The
      // cache orchestrator pairs it with stronger on-disk dependency hashes.
      let hash = 2166136261;
      for (let index = 0; index < value.length; index += 1) {
        hash ^= value.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
      }
      return `fnv1a-${(hash >>> 0).toString(16)}`;
    };
    const frames = [...document.querySelectorAll(".frame")];
    const clone = document.documentElement.cloneNode(true);
    clone.querySelectorAll(".frame").forEach(frame => frame.remove());
    return {
      globalDomDigest: digest(clone.outerHTML),
      frames: frames.map((frame, index) => ({
        id: frame.id || `frame-${index + 1}`,
        index: index + 1,
        dataIndex: frame.dataset.index ?? null,
        sourceFrame: frame.dataset.sourceFrame ?? null,
        group: frame.dataset.group ?? null,
        classes: typeof frame.className === "string" ? frame.className.trim().replace(/\\s+/g, " ") : "",
        title: (frame.querySelector(".frame-title,h1")?.textContent || "").trim().replace(/\\s+/g, " "),
        domDigest: digest(frame.outerHTML),
        resourceUrls: [...frame.querySelectorAll("[src],[href],source[srcset]")].flatMap(element => {
          const urls = [];
          if (element.hasAttribute("src")) urls.push(element.getAttribute("src"));
          if (element.hasAttribute("href")) urls.push(element.getAttribute("href"));
          if (element.hasAttribute("srcset")) urls.push(...element.getAttribute("srcset").split(",").map(item => item.trim().split(/\\s+/)[0]));
          return urls.filter(Boolean);
        }),
      })),
    };
  });
  const frameCount = frameInventory.frames.length;
  if (new Set(frameInventory.frames.map(frame => frame.id)).size !== frameCount) throw new Error("Frame ids must be unique for frame-scoped extraction.");
  if (requestedFrameIds) {
    const unknown = [...requestedFrameIds].filter(id => !frameInventory.frames.some(frame => frame.id === id));
    if (unknown.length) throw new Error(`Unknown --frame-ids: ${unknown.join(", ")}`);
  }
  if (!indexOnly) {
    const fontSelector = requestedFrameIds
      ? [...requestedFrameIds].map(id => `#${cssIdent(id)} *`).join(",") || ".frame *"
      : ".frame *";
    const fontKeys = await page.evaluate(selector => {
      let index = 0;
      const textTags = /^(h[1-6]|p|li|td|th|figcaption|pre|code|strong|b|span|small|time|a)$/i;
      return [...document.querySelectorAll(selector)].filter(element => {
        const directText = [...element.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.data.trim());
        return directText || textTags.test(element.tagName);
      }).map(element => {
        const key = `pptx-font-${++index}`;
        element.setAttribute("data-pptx-font-key", key);
        return key;
      });
    }, fontSelector);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("DOM.enable");
    await cdp.send("CSS.enable");
    const documentRoot = await cdp.send("DOM.getDocument", { depth: 1 });
    const fontNodeIds = await cdp.send("DOM.querySelectorAll", { nodeId: documentRoot.root.nodeId, selector: "[data-pptx-font-key]" });
    const platformFontRecords = {};
    let nextFontNode = 0;
    await Promise.all(Array.from({ length: Math.min(16, fontNodeIds.nodeIds.length) }, async () => {
      while (nextFontNode < fontNodeIds.nodeIds.length) {
        const position = nextFontNode++;
        try {
          const result = await cdp.send("CSS.getPlatformFontsForNode", { nodeId: fontNodeIds.nodeIds[position] });
          const platformFonts = (result.fonts || []).map(font => ({ familyName: font.familyName, glyphCount: Number(font.glyphCount) || 0, isCustomFont: Boolean(font.isCustomFont) }));
          platformFontRecords[fontKeys[position]] = platformFonts;
        } catch {
          // Optional CDP method; extraction remains usable without it.
        }
      }
    }));
    await page.evaluate(records => { window.__pptxPlatformFonts = records; }, platformFontRecords);
  }
  const frames = [];
  for (let frameNumber = 0; frameNumber < frameCount; frameNumber += 1) {
    if (indexOnly) continue;
    if (requestedFrameIds && !requestedFrameIds.has(frameInventory.frames[frameNumber]?.id)) continue;
    const frame = await page.evaluate(async index => {
      const round = value => Math.round(value * 100) / 100;
      const clean = value => (value || "").replace(/\s+/g, " ").trim();
      const frames = [...document.querySelectorAll(".frame")];
      const root = frames[index];
      if (!root) throw new Error(`Missing .frame at index ${index}`);
      root.scrollIntoView({ block: "start", behavior: "instant" });
      // The rail state is maintained by IntersectionObserver. Settle two paint
      // frames so the extracted active/section dots match a screenshot of the
      // same physical frame rather than the previously visible frame.
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

      const rectOf = (element, frameRect) => {
        const rect = element.getBoundingClientRect();
        return { left: round(rect.left - frameRect.left), top: round(rect.top - frameRect.top), width: round(rect.width), height: round(rect.height) };
      };
      const pseudoRectOf = (element, pseudoStyle, frameRect) => {
        const host = element.getBoundingClientRect();
        const width = Number.parseFloat(pseudoStyle.width);
        const height = Number.parseFloat(pseudoStyle.height);
        const left = Number.parseFloat(pseudoStyle.left);
        const top = Number.parseFloat(pseudoStyle.top);
        // CSSOM resolves positioned pseudo-element dimensions to pixels. Use
        // those bounds instead of the host box (which would turn a list bullet
        // into a full-width rectangle in the native PPTX).
        if (Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0
          && pseudoStyle.position !== "static") {
          return {
            left: round(host.left - frameRect.left + (Number.isFinite(left) ? left : 0)),
            top: round(host.top - frameRect.top + (Number.isFinite(top) ? top : 0)),
            width: round(width),
            height: round(height),
          };
        }
        return rectOf(element, frameRect);
      };
      const serialClass = element => typeof element.className === "string" ? clean(element.className) : "";
      const elementPath = (element, boundary) => {
        if (element === boundary) return ":frame";
        const parts = [];
        for (let node = element; node && node.nodeType === Node.ELEMENT_NODE && node !== boundary; node = node.parentElement) {
          const parent = node.parentElement;
          if (!parent) { parts.unshift(`${node.tagName.toLowerCase()}:root`); break; }
          const siblings = [...parent.children].filter(candidate => candidate.tagName === node.tagName);
          parts.unshift(`${node.tagName.toLowerCase()}:nth-of-type(${siblings.indexOf(node) + 1})`);
        }
        return `${element.closest(".slide-rail") ? ":chrome-rail>" : element.closest(".beamer-nav") ? ":chrome-nav>" : ""}${parts.join(">")}`;
      };
      const visible = (element, frameRect) => {
        const style = getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return style.display !== "none" && style.visibility !== "hidden" && Number.parseFloat(style.opacity || "1") > 0
          && rect.width > 0.1 && rect.height > 0.1
          && rect.right > frameRect.left && rect.left < frameRect.right && rect.bottom > frameRect.top && rect.top < frameRect.bottom;
      };
      const colorAlpha = color => {
        const match = String(color).match(/^rgba?\([^,]+,[^,]+,[^,]+(?:,\s*([\d.]+))?\)$/i);
        return match ? Number(match[1] ?? 1) : 1;
      };
      const painted = (element, pseudo = null) => {
        const style = getComputedStyle(element, pseudo);
        const hasBackground = (style.backgroundImage && style.backgroundImage !== "none")
          || (style.backgroundColor && style.backgroundColor !== "transparent" && colorAlpha(style.backgroundColor) > 0);
        const hasBorder = ["Top", "Right", "Bottom", "Left"].some(side =>
          Number.parseFloat(style[`border${side}Width`]) > 0 && style[`border${side}Style`] !== "none" && style[`border${side}Color`] !== "transparent");
        return hasBackground || hasBorder || style.boxShadow !== "none" || style.outlineStyle !== "none";
      };
      const paint = (style, domOrder, element) => ({
        backgroundColor: style.backgroundColor,
        backgroundOpacity: round(colorAlpha(style.backgroundColor) * Number.parseFloat(style.opacity || "1")),
        backgroundImage: style.backgroundImage,
        border: Object.fromEntries(["top", "right", "bottom", "left"].map(side => {
          const cap = side[0].toUpperCase() + side.slice(1);
          return [side, { width: Number.parseFloat(style[`border${cap}Width`]) || 0, color: style[`border${cap}Color`], style: style[`border${cap}Style`] }];
        })),
        borderRadius: { topLeft: style.borderTopLeftRadius, topRight: style.borderTopRightRadius, bottomRight: style.borderBottomRightRadius, bottomLeft: style.borderBottomLeftRadius },
        boxShadow: style.boxShadow === "none" ? null : style.boxShadow,
        outline: style.outlineStyle === "none" ? null : { width: style.outlineWidth, color: style.outlineColor, style: style.outlineStyle },
        opacity: Number.parseFloat(style.opacity || "1"),
        zOrder: { zIndex: style.zIndex === "auto" ? null : Number(style.zIndex), position: style.position, domOrder, stackingContext: style.transform !== "none" || style.opacity !== "1" || style.position === "fixed" || style.zIndex !== "auto" },
        pointerEvents: style.pointerEvents,
        tag: element.tagName.toLowerCase(),
      });
      const fontFamilies = value => String(value || "").split(",").map(family => family.trim().replace(/^(?:"|')|(?:"|')$/g, "")).filter(Boolean);
      // CSSOM exposes the resolved family *list*, but not the per-glyph fallback
      // face Chromium ultimately selected. Keep that boundary explicit instead of
      // incorrectly claiming an actual font for mixed CJK/Latin text.
      const registeredFontFamilies = new Set([...document.fonts].map(face => String(face.family).replace(/^(?:"|')|(?:"|')$/g, "")));
      const platformFontsFor = element => window.__pptxPlatformFonts?.[element?.getAttribute?.("data-pptx-font-key")] || null;
      const textStyleOf = (style, element = null) => {
        const platformFonts = platformFontsFor(element);
        const actual = platformFonts?.slice().sort((a, b) => b.glyphCount - a.glyphCount || a.familyName.localeCompare(b.familyName))[0]?.familyName || null;
        return {
        fontFamily: style.fontFamily,
        fontFamilyComputed: style.fontFamily,
        fontFamilyCandidates: fontFamilies(style.fontFamily).map(family => ({ family, registered: registeredFontFamilies.has(family) })),
        fontFamilyActual: actual,
        platformFonts,
        fontResolution: platformFonts ? "CDP CSS.getPlatformFontsForNode; highest glyphCount selected as fontFamilyActual." : "CSSOM exposes the computed family chain; CDP platform-font data unavailable for this node.",
        font: style.font,
        fontSize: style.fontSize,
        fontWeight: style.fontWeight,
        fontStyle: style.fontStyle,
        fontStretch: style.fontStretch,
        fontVariationSettings: style.fontVariationSettings,
        fontFeatureSettings: style.fontFeatureSettings,
        letterSpacing: style.letterSpacing,
        wordSpacing: style.wordSpacing,
        color: style.color,
        opacity: Number.parseFloat(style.opacity || "1"),
        textAlign: style.textAlign,
        textDecoration: style.textDecorationLine,
        textDecorationLine: style.textDecorationLine,
        textDecorationStyle: style.textDecorationStyle,
        textDecorationColor: style.textDecorationColor,
        textDecorationThickness: style.textDecorationThickness,
        textUnderlineOffset: style.textUnderlineOffset,
        textTransform: style.textTransform,
        lineHeight: style.lineHeight,
        whiteSpace: style.whiteSpace,
        direction: style.direction,
        transform: style.transform,
        transformOrigin: style.transformOrigin,
        };
      };
      const inlineRunsOf = (element, frameRect, directOnly = false) => {
        const runs = [];
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, { acceptNode(node) {
          if (directOnly && node.parentElement !== element) return NodeFilter.FILTER_REJECT;
          return node.parentElement?.closest(".speaker-notes,.image-fallback") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
        }});
        let node; let runIndex = 0;
        while ((node = walker.nextNode())) {
          const text = clean(node.data);
          if (!text) continue;
          const range = document.createRange(); range.selectNodeContents(node);
          const rects = [...range.getClientRects()].filter(rect => rect.width > 0.05 || rect.height > 0.05).map(rect => ({
            left: round(rect.left - frameRect.left), top: round(rect.top - frameRect.top), width: round(rect.width), height: round(rect.height),
          }));
          if (!rects.length) continue;
          const host = node.parentElement;
          const link = host?.closest("a");
          runs.push({
            index: ++runIndex,
            text,
            rects,
            sourceTag: host?.tagName.toLowerCase() || null,
            classes: host ? serialClass(host) : "",
            link: link ? { href: link.href, text: clean(link.textContent), target: link.target || null } : null,
            style: textStyleOf(getComputedStyle(host || element), host || element),
          });
        }
        return runs;
      };
      const visualLines = (element, frameRect, directOnly = false) => {
        const scriptOf = char => {
          // Keep the typography decision at glyph granularity.  CSS/CDP can
          // report one "actual" family for a mixed CJK/Latin node, but that is
          // necessarily lossy: Chromium may use STKaiti for Han glyphs and
          // Times for ASCII glyphs on the same visual line.
          if (/[\u3400-\u9fff\uf900-\ufaff\u2010-\u2015\u2018-\u201f\u2026\u3000-\u303f\uff01-\uff0f\uff1a-\uff20\uff3b-\uff40\uff5b-\uff65]/u.test(char)) return "cjk";
          if (/[A-Za-z0-9\u0021-\u002f\u003a-\u0040\u005b-\u0060\u007b-\u007e]/.test(char)) return "latin";
          return "neutral";
        };
        const rectUnion = chars => {
          const left = Math.min(...chars.map(char => char.rect.left));
          const top = Math.min(...chars.map(char => char.rect.top));
          const right = Math.max(...chars.map(char => char.rect.right));
          const bottom = Math.max(...chars.map(char => char.rect.bottom));
          return { left: round(left - frameRect.left), top: round(top - frameRect.top), width: round(right - left), height: round(bottom - top) };
        };
        const scriptRunsOf = group => {
          const runs = [];
          let pendingNeutral = [];
          for (const char of group.chars) {
            const script = scriptOf(char.text);
            if (script === "neutral") {
              if (runs.length) runs.at(-1).chars.push(char);
              else pendingNeutral.push(char);
              continue;
            }
            if (!runs.length || runs.at(-1).script !== script) {
              runs.push({ script, chars: [...pendingNeutral, char] });
              pendingNeutral = [];
            } else {
              runs.at(-1).chars.push(char);
            }
          }
          // A line composed solely of neutral glyphs is unusual, but keeping it
          // editable is preferable to dropping it.  CJK is the deck default.
          if (pendingNeutral.length) {
            if (runs.length) runs.at(-1).chars.push(...pendingNeutral);
            else runs.push({ script: "cjk", chars: pendingNeutral });
          }
          // Preserve interior boundary whitespace (e.g. `冷启动 SFT`), but
          // match the enclosing visual line's `clean()` contract at its two
          // outer edges. A DOM node frequently has an invisible trailing
          // space whose Range still has a rect; retaining it would make the
          // editable rich-run text fail its exact line-text integrity check.
          const measured = runs.map(run => ({ text: run.chars.map(char => char.text).join(""), script: run.script, rect: rectUnion(run.chars) })).filter(run => run.text.trim());
          if (measured.length) {
            measured[0].text = measured[0].text.replace(/^\s+/, "");
            measured.at(-1).text = measured.at(-1).text.replace(/\s+$/, "");
          }
          return measured.filter(run => run.text);
        };
        const groups = [];
        const measureRange = (node, start, end) => {
          const range = document.createRange(); range.setStart(node, start); range.setEnd(node, end);
          return range.getBoundingClientRect();
        };
        const mixedScript = text => {
          let seen = null;
          for (const char of text) {
            const script = scriptOf(char);
            if (script === "neutral") continue;
            if (!seen) seen = script;
            else if (seen !== script) return true;
          }
          return false;
        };
        const pushChar = (node, offset, rect, ch) => {
          if (rect.width < 0.05 && rect.height < 0.05) return;
          let group = groups.find(candidate => (!directOnly || candidate.node === node)
            && Math.abs(candidate.top - rect.top) < 1.5 && Math.abs(candidate.bottom - rect.bottom) < 2);
          if (!group) { group = { node: directOnly ? node : null, top: rect.top, left: rect.left, right: rect.right, bottom: rect.bottom, text: "", chars: [] }; groups.push(group); }
          group.left = Math.min(group.left, rect.left); group.right = Math.max(group.right, rect.right); group.bottom = Math.max(group.bottom, rect.bottom); group.text += ch;
          group.chars.push({ text: ch, rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom } });
        };
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, { acceptNode(node) {
          if (directOnly && node.parentElement !== element) return NodeFilter.FILTER_REJECT;
          return node.parentElement?.closest(".speaker-notes,.image-fallback") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
        }});
        let node;
        while ((node = walker.nextNode())) {
          const value = node.data;
          const katexGap = Boolean(node.parentElement?.closest(".katex"));
          const nodeRange = document.createRange();
          nodeRange.selectNodeContents(node);
          const nodeLineRects = [...nodeRange.getClientRects()].filter(rect => rect.width >= 0.05 || rect.height >= 0.05);
          // The fast proportional path is valid only for a text node that
          // paints on one visual line. A single-script CJK node may wrap even
          // though it has no Latin/CJK font boundary; collapsing its multiple
          // client rects into one bounding box makes the editable PPTX receive
          // one overlong textbox that paints across the adjacent column.
          if (!directOnly && !katexGap && value.length && !mixedScript(value) && nodeLineRects.length <= 1) {
            const rect = nodeLineRects[0] || measureRange(node, 0, value.length);
            if (rect.width >= 0.05 || rect.height >= 0.05) {
              const unit = value.length ? rect.width / value.length : rect.width;
              for (let offset = 0; offset < value.length; offset += 1) {
                const left = rect.left + unit * offset;
                pushChar(node, offset, { left, top: rect.top, right: left + unit, bottom: rect.bottom, width: unit, height: rect.height }, value[offset]);
              }
              continue;
            }
          }
          for (let offset = 0; offset < value.length; offset += 1) {
            const rect = measureRange(node, offset, offset + 1);
            pushChar(node, offset, rect, value[offset]);
          }
        }
        return groups.sort((a, b) => a.top - b.top || a.left - b.left).map(group => ({ text: clean(group.text), rect: { left: round(group.left - frameRect.left), top: round(group.top - frameRect.top), width: round(group.right - group.left), height: round(group.bottom - group.top) }, scriptRuns: scriptRunsOf(group) })).filter(line => line.text);
      };

      const frameRect = root.getBoundingClientRect();
      // Give every *display* KaTeX instance a stable, document-local identity
      // before extracting text.  A formula fallback must target these exact
      // visible glyph owners, never a coincident rectangle or a TeX substring
      // that may also occur in ordinary copy or an inline formula.
      const displayEquationElements = [...root.querySelectorAll(".equation .katex-display > .katex")]
        .filter(element => visible(element, frameRect));
      const displayEquationByElement = new Map();
      const displayEquations = displayEquationElements.map((element, equationIndex) => {
        const id = `display-equation:${root.id || `frame-${index + 1}`}:${equationIndex + 1}`;
        const tex = element.querySelector('annotation[encoding="application/x-tex"]')?.textContent?.trim() || "";
        const rect = rectOf(element, frameRect);
        if (!tex || rect.width < 1 || rect.height < 1) throw new Error(`Unable to identify visible display KaTeX ${id}.`);
        element.setAttribute("data-pptx-display-equation-id", id);
        displayEquationByElement.set(element, id);
        return { id, tex, rect, textPaintIds: [] };
      });
      const displayEquationFor = element => {
        const rootElement = element?.closest?.("[data-pptx-display-equation-id]");
        return rootElement ? displayEquationByElement.get(rootElement) || rootElement.getAttribute("data-pptx-display-equation-id") : null;
      };
      const scoped = [root, ...root.querySelectorAll("*")].filter(element => !element.closest(".speaker-notes,.image-fallback") && visible(element, frameRect));
      // Fixed presentation chrome is painted on every physical frame; preserve it
      // per-frame so a PPTX renderer can reproduce the user-visible viewport.
      const chrome = [...document.querySelectorAll(".slide-rail,.beamer-nav")].flatMap(element => [element, ...element.querySelectorAll("*")])
        .filter(element => visible(element, frameRect));
      const elements = [...new Set([...scoped, ...chrome])];
      const boxes = [];
      const texts = [];
      const images = [];
      const pseudoElements = [];
      elements.forEach((element, domOrder) => {
        const style = getComputedStyle(element);
        const frameLocalRect = rectOf(element, frameRect);
        const id = element.id ? `#${element.id}` : elementPath(element, root);
        const isRail = element.matches(".slide-rail");
        const inRail = Boolean(element.closest(".slide-rail"));
        const elementPaint = paint(style, domOrder, element);
        // A fixed rail forms its own stacking context. Its background must be
        // above the slide but below its dots; raw child z-index values are
        // `auto`, so preserve that context explicitly in the IR.
        if (isRail) elementPaint.zOrder.zIndex = 950;
        else if (inRail) elementPaint.zOrder.zIndex = 952;
        if (painted(element) && !element.matches("img,svg,canvas")) boxes.push({ id: `box:${id}`, tag: element.tagName.toLowerCase(), classes: serialClass(element), rect: frameLocalRect, paint: elementPaint });
        for (const pseudo of ["::before", "::after"]) {
          const pseudoStyle = getComputedStyle(element, pseudo);
          if (pseudoStyle.content !== "none" && pseudoStyle.content !== "normal" && painted(element, pseudo)) {
            const pseudoPaint = paint(pseudoStyle, domOrder + (pseudo === "::before" ? -0.1 : 0.1), element);
            if (isRail) pseudoPaint.zOrder.zIndex = 951;
            else if (inRail) pseudoPaint.zOrder.zIndex = 952;
            pseudoElements.push({ id: `pseudo:${id}${pseudo}`, hostId: id, pseudo, content: pseudoStyle.content, rect: pseudoRectOf(element, pseudoStyle, frameRect), paint: pseudoPaint });
          }
        }
        const ownText = clean([...element.childNodes].filter(node => node.nodeType === Node.TEXT_NODE).map(node => node.data).join(" "));
        const textEligible = ownText || /^(h[1-6]|p|li|td|th|figcaption|pre|code|strong|b|span|small|time)$/i.test(element.tagName);
        // KaTeX keeps a visually-hidden MathML accessibility subtree beside
        // the visible HTML glyph subtree. Extracting both produces duplicate
        // inline variables (M/P/Q on frame 34); the visible HTML branch is the
        // only editable-text candidate for ordinary inline math.
        if (textEligible && clean(element.textContent) && !element.closest("script,style,button,.katex-mathml")) {
          const hasTextualChildren = [...element.children].some(child => clean(child.textContent));
          // A mixed node such as `<span>label<br><small>note</small></span>`
          // owns its label, while its child owns the note. Measuring the whole
          // subtree in both places duplicates the note in the PPTX. Measure
          // only direct text nodes for the mixed parent; its child elements are
          // extracted separately with their own computed styles and bounds.
          const directTextOnly = Boolean(ownText && hasTextualChildren);
          const lines = visualLines(element, frameRect, directTextOnly);
          // A semantic wrapper such as `<span><strong>title</strong><small>note</small></span>`
          // has no text node of its own. Rendering both the wrapper and its
          // leaf children produces visibly doubled text in PPTX (notably every
          // item on the contents page). Keep direct-text containers such as
          // `<li><b>label</b> body</li>` intact, but skip a pure aggregate
          // wrapper whenever its children already own all visible text.
          const isPureAggregateWrapper = !ownText && hasTextualChildren;
          if (lines.length && !isPureAggregateWrapper && ![...element.children].some(child => clean(child.textContent) === clean(element.textContent))) {
            texts.push({ id: `text:${id}`, tag: element.tagName.toLowerCase(), classes: serialClass(element), text: directTextOnly ? ownText : clean(element.textContent), rect: frameLocalRect, lines, inlineRuns: inlineRunsOf(element, frameRect, directTextOnly), zOrder: elementPaint.zOrder, style: textStyleOf(style, element), displayEquationId: displayEquationFor(element) });
          }
        }
        if (element instanceof HTMLImageElement) images.push({ id: `image:${id}`, classes: serialClass(element), alt: element.alt || "", src: element.currentSrc || element.src, localSrc: element.getAttribute("src") || "", rect: frameLocalRect, intrinsic: { width: element.naturalWidth, height: element.naturalHeight }, fit: style.objectFit || "fill", objectPosition: style.objectPosition, opacity: Number.parseFloat(style.opacity || "1"), zOrder: elementPaint.zOrder });
      });
      const sortableOrder = item => {
        const z = item.paint?.zOrder || item.zOrder || {};
        return [(z.zIndex ?? 0), z.domOrder ?? 0];
      };
      const rendererStyle = style => ({
        backgroundColor: style.backgroundColor,
        backgroundOpacity: style.backgroundOpacity,
        opacity: style.opacity,
        borderRadius: Number.parseFloat(style.borderRadius?.topLeft) || 0,
        borderTopWidth: style.border?.top?.width || 0, borderTopColor: style.border?.top?.color,
        borderRightWidth: style.border?.right?.width || 0, borderRightColor: style.border?.right?.color,
        borderBottomWidth: style.border?.bottom?.width || 0, borderBottomColor: style.border?.bottom?.color,
        borderLeftWidth: style.border?.left?.width || 0, borderLeftColor: style.border?.left?.color,
      });
      const geometryFor = item => {
        const radii = Object.values(item.paint?.borderRadius || {});
        const minSide = Math.min(item.rect.width, item.rect.height);
        const fullyRounded = radii.length === 4 && radii.every(radius => {
          const value = String(radius || "").trim();
          return value === "50%" || (Number.parseFloat(value) >= minSide / 2 && minSide > 0);
        });
        if (fullyRounded) return "ellipse";
        if (radii.some(radius => Number.parseFloat(radius) > 0)) return "roundRect";
        return "rect";
      };
      const nativeTables = [...root.querySelectorAll("table")].filter(table => visible(table, frameRect) && !table.closest(".speaker-notes")).map((table, tableIndex) => {
        const owner = table.closest(".table-wrap") || table;
        const rows = [...table.rows];
        if (!rows.length) return null;
        const columnCount = Math.max(...rows.map(row => row.cells.length));
        const firstRow = rows[0];
        const columnWidths = [...firstRow.cells].map(cell => round(cell.getBoundingClientRect().width));
        const rowHeights = rows.map(row => round(row.getBoundingClientRect().height));
        const cells = [];
        rows.forEach((row, r) => {
          const rowStyle = getComputedStyle(row);
          [...row.cells].forEach((cell, c) => {
            const style = getComputedStyle(cell);
            const cellRect = rectOf(cell, frameRect);
            const cellFill = style.backgroundColor;
            const effectiveFill = cellFill === "transparent" || cellFill === "rgba(0, 0, 0, 0)"
              ? rowStyle.backgroundColor
              : cellFill;
            cells.push({
              r, c,
              rowspan: cell.rowSpan || 1,
              colspan: cell.colSpan || 1,
              header: cell.tagName === "TH" || r === 0,
              text: clean(cell.textContent),
              rect: cellRect,
              // Row striping is frequently declared on <tr>; computed cell
              // backgrounds stay transparent even though the row visibly
              // paints behind them. Preserve that effective fill for the
              // native editable table.
              fill: effectiveFill,
              color: style.color,
              fontSize: style.fontSize,
              fontWeight: style.fontWeight,
              textAlign: style.textAlign,
              verticalAlign: style.verticalAlign,
              borders: {
                top: { width: Number.parseFloat(style.borderTopWidth) || 0, color: style.borderTopColor },
                right: { width: Number.parseFloat(style.borderRightWidth) || 0, color: style.borderRightColor },
                bottom: { width: Number.parseFloat(style.borderBottomWidth) || 0, color: style.borderBottomColor },
                left: { width: Number.parseFloat(style.borderLeftWidth) || 0, color: style.borderLeftColor },
              },
            });
          });
        });
        // The wrapper can be substantially taller than the painted table (for
        // example when a table-only slide vertically centers its table).  A
        // native PPTX table must use the table's measured border box; using the
        // composition owner's box stretches every row and breaks HTML parity.
        const tableRect = rectOf(table, frameRect);
        const ownerStyle = getComputedStyle(owner);
        return {
          kind: "table",
          name: `table:${elementPath(table, root)}`,
          rect: tableRect,
          rows: rows.length,
          columns: columnCount,
          columnWidths,
          rowHeights,
          values: rows.map(row => [...row.cells].map(cell => clean(cell.textContent))),
          cells,
          zOrder: paint(ownerStyle, 0, owner).zOrder,
        };
      }).filter(Boolean);
      const tableOwnerIds = new Set(nativeTables.map(item => item.name.replace(/^table:/, "")));
      const isTableDescendant = item => {
        const id = String(item.id || item.name || "");
        return /(?:^|:)(table|thead|tbody|tr|th|td|table-wrap)\b/i.test(id) || [...tableOwnerIds].some(owner => id.includes(owner));
      };
      // `paint` is the renderer-facing back-to-front IR. The grouped arrays above
      // remain useful for auditing, while this ordered stream preserves overlap.
      const orderedPaint = [
        ...boxes.filter(item => !isTableDescendant(item)).map(item => ({ kind: "shape", name: item.id, rect: item.rect, geometry: geometryFor(item), style: rendererStyle(item.paint), zOrder: item.paint.zOrder })),
        ...pseudoElements.filter(item => !isTableDescendant(item)).map(item => ({ kind: "shape", name: item.id, rect: item.rect, geometry: geometryFor(item), style: rendererStyle(item.paint), zOrder: item.paint.zOrder, pseudo: item.pseudo, content: item.content })),
        ...texts.filter(item => !isTableDescendant(item) && !/^(td|th)$/i.test(item.tag)).map(item => ({ kind: "text", name: item.id, text: item.text, rect: item.rect, lines: item.lines, inlineRuns: item.inlineRuns, style: item.style, zOrder: item.zOrder, displayEquationId: item.displayEquationId || undefined })),
        ...images.map(item => ({ kind: "image", name: item.id, src: item.src, source: item.src, localSrc: item.localSrc, alt: item.alt, rect: item.rect, fit: item.fit, objectPosition: item.objectPosition, zOrder: item.zOrder })),
        ...nativeTables,
      ].sort((a, b) => {
        const [az, ao] = sortableOrder(a); const [bz, bo] = sortableOrder(b);
        return az - bz || ao - bo || a.name.localeCompare(b.name);
      });
      for (const equation of displayEquations) {
        equation.textPaintIds = orderedPaint.filter(item => item.kind === "text" && item.displayEquationId === equation.id).map(item => item.name);
        if (!equation.textPaintIds.length) throw new Error(`No visible KaTeX text paint was extracted for ${equation.id}.`);
      }
      return { id: root.id || `frame-${index + 1}`, index: index + 1, classes: serialClass(root), dataIndex: root.dataset.index ?? null, sourceFrame: root.dataset.sourceFrame ?? null, group: root.dataset.group ?? null, kind: root.classList.contains("title-frame") ? "title" : root.classList.contains("section-frame") ? "section" : root.classList.contains("closing-frame") ? "closing" : "content", title: clean(root.querySelector(".frame-title,h1")?.textContent || ""), viewport: { width: round(frameRect.width), height: round(frameRect.height) }, paint: orderedPaint, boxes, texts, images, pseudoElements, displayEquations, tables: nativeTables };
    }, frameNumber);
    frames.push(frame);
  }

  const browserVersion = await browser.version();
  const manifest = indexOnly
    ? { schema: "ccnu-html-pptx-frame-index/v1", source: { html: htmlPath, viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, chromeExecutable: executablePath || null, browserVersion, extractedAt: new Date().toISOString() }, globalDomDigest: frameInventory.globalDomDigest, frames: frameInventory.frames }
    : { schema: "ccnu-html-pptx-full-frame-layout/v1", source: { html: htmlPath, viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, chromeExecutable: executablePath || null, browserVersion, extractedAt: new Date().toISOString() }, limitations: ["No raster frame capture is produced.", "zOrder is a deterministic DOM/computed-style approximation; CSS stacking and compositing are not browser display-list exports.", "Pseudo-elements record their host geometry because browsers do not expose a standalone pseudo-element bounding box.", "Canvas, SVG internals, filters, and text glyph outlines require a separate editable conversion strategy."], frames };
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.writeFile(outputPath, `${JSON.stringify(manifest, null, 2)}\n`, { flag: "wx" });
  console.log(JSON.stringify(indexOnly ? { html: htmlPath, output: outputPath, indexOnly: true, frames: frameCount, browserVersion } : { html: htmlPath, output: outputPath, frames: frames.length, boxes: frames.reduce((sum, frame) => sum + frame.boxes.length, 0), texts: frames.reduce((sum, frame) => sum + frame.texts.length, 0), images: frames.reduce((sum, frame) => sum + frame.images.length, 0), pseudoElements: frames.reduce((sum, frame) => sum + frame.pseudoElements.length, 0) }, null, 2));
} finally {
  await browser.close();
}
