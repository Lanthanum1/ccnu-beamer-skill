#!/usr/bin/env node
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const [htmlArg, outputArg, executableArg] = process.argv.slice(2);
if (!htmlArg || !outputArg) {
  console.error("usage: render_html_pdf.mjs <deck.html> <output.pdf> [chrome-executable]");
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

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  await page.emulateMedia({ media: "screen", colorScheme: "light", reducedMotion: "reduce" });
  await page.goto(pathToFileURL(htmlPath).href, { waitUntil: "load" });
  await page.evaluate(async () => {
    const timeout = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
    await Promise.race([document.fonts?.ready || Promise.resolve(), timeout(5000)]);
    await Promise.race([Promise.all([...document.images].map(image => {
      if (image.complete) return undefined;
      return new Promise(resolve => {
        image.addEventListener("load", resolve, { once: true });
        image.addEventListener("error", resolve, { once: true });
      });
    })), timeout(10000)]);
  });
  await page.waitForTimeout(250);

  const frames = await page.locator(".frame").count();
  if (frames === 0) throw new Error("No .frame elements found in the HTML deck");

  await page.addStyleTag({ content: `
    @page { size: 13.333333in 7.5in; margin: 0; }
    html, body {
      width: 1280px !important;
      height: auto !important;
      margin: 0 !important;
      overflow: visible !important;
      scroll-snap-type: none !important;
      scroll-behavior: auto !important;
    }
    #deck { width: 1280px !important; height: auto !important; }
    .frame {
      width: 1280px !important;
      height: 720px !important;
      min-height: 720px !important;
      max-height: 720px !important;
      overflow: hidden !important;
      break-after: page !important;
      page-break-after: always !important;
      break-inside: avoid !important;
      page-break-inside: avoid !important;
    }
    .frame:last-child {
      break-after: auto !important;
      page-break-after: auto !important;
    }
    .slide-rail, .beamer-nav, .thumbnail-drawer { display: none !important; }
  ` });

  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await page.pdf({
    path: outputPath,
    width: "13.333333in",
    height: "7.5in",
    margin: { top: 0, right: 0, bottom: 0, left: 0 },
    printBackground: true,
    preferCSSPageSize: true,
    displayHeaderFooter: false,
  });

  const stat = await fs.stat(outputPath);
  console.log(JSON.stringify({
    html: htmlPath,
    output: outputPath,
    frames,
    bytes: stat.size,
    pageSize: "1280x720 CSS px (16:9)",
  }, null, 2));
} finally {
  await browser.close();
}
