#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";

const args = process.argv.slice(2);
let profile;
const positional = [];
for (let index = 0; index < args.length; index += 1) {
  const arg = args[index];
  if (arg === "--profile") {
    profile = args[index + 1];
    if (!profile || profile.startsWith("--")) {
      console.error("build-html: --profile requires a profile name");
      process.exit(2);
    }
    index += 1;
  } else if (arg.startsWith("--")) {
    console.error(`build-html: unknown option: ${arg}`);
    process.exit(2);
  } else {
    positional.push(arg);
  }
}
const [modelArg, outputArg, logoArg] = positional;
if (!modelArg || !outputArg || positional.length > 3) {
  console.error("usage: build_html.mjs <slide-model.json> <output.html> [logo] [--profile <name>]");
  process.exit(2);
}

const modelPath = path.resolve(modelArg);
const outputPath = path.resolve(outputArg);
const logoPath = path.resolve(logoArg || path.join(path.dirname(modelPath), "CCNU.jpg"));
const outputStem = path.basename(outputPath, path.extname(outputPath));
const outputAssetsDir = path.join(path.dirname(outputPath), `${outputStem}.assets`);
const logoFilename = `ccnu-logo${path.extname(logoPath).toLowerCase() || ".jpg"}`;
const copiedLogoPath = path.join(outputAssetsDir, logoFilename);
const logo = path
  .relative(path.dirname(outputPath), copiedLogoPath)
  .split(path.sep)
  .map(segment => encodeURIComponent(segment))
  .join("/");
const model = JSON.parse(await fs.readFile(modelPath, "utf8"));
const profiles = model.profiles || {};
const requestedProfile = profile;
const selectedProfile = profile || (Object.hasOwn(profiles, "presentation") ? "presentation" : undefined);
if (selectedProfile && !Object.hasOwn(profiles, selectedProfile)) {
  throw new Error(`unknown profile: ${selectedProfile}`);
}
const profileNames = new Set(Object.keys(profiles));
for (const frame of model.frames || []) {
  if (!Array.isArray(frame.includeIn)) continue;
  for (const profileName of frame.includeIn) {
    if (!profileNames.has(profileName)) {
      throw new Error(`frame ${frame.id} references unknown profile: ${profileName}`);
    }
  }
}
const sourceFrames = model.frames.length;
const frames = selectedProfile
  ? model.frames.filter(frame => !frame.includeIn || frame.includeIn.includes(selectedProfile))
  : model.frames;
if (frames.length === 0) {
  throw new Error(`profile ${selectedProfile} selects zero frames`);
}
const componentCss = await fs.readFile(new URL("../assets/html/ccnu-components.css", import.meta.url), "utf8");
const date = model.metadata.date || new Intl.DateTimeFormat("zh-CN", {
  year: "numeric", month: "long", day: "numeric",
}).format(new Date());
const sections = model.sections.filter(section => frames.some(frame => frame.section === section.id));

const escape = value => String(value ?? "")
  .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;");

function nav(frame) {
  return `<header class="smoothbars">${sections.map(section => {
    const active = section.id === frame.section ? " active" : "";
    const sectionFrames = frames.filter(item => item.section === section.id);
    const current = Math.max(0, sectionFrames.findIndex(item => item.id === frame.id));
    const dots = Array.from({ length: Math.min(5, Math.max(4, sectionFrames.length)) }, (_, index) =>
      `<i class="dot${index <= Math.floor(current / Math.max(1, sectionFrames.length - 1) * 3) ? " on" : ""}"></i>`).join("");
    return `<div class="nav-section${active}"><span>${escape(section.label)}</span><div class="dots">${dots}</div></div>`;
  }).join("")}</header>`;
}

function component(item, index) {
  if (item.type === "cards" || item.type === "card-grid") {
    const items = item.items || [];
    const columns = item.columns || Math.min(3, Math.max(1, items.length));
    return `<div class="card-grid cols-${columns}">${items.map(card => {
      const variant = card.variant || (card.emphasized ? "positive" : "");
      return `<article class="card${variant ? ` ${escape(variant)}` : ""}"><h3>${escape(card.title || card.label)}</h3><p>${escape(card.body || card.detail)}</p></article>`;
    }).join("")}</div>`;
  }
  if (item.type === "callout" || item.type === "block") {
    const variant = item.variant ? ` ${escape(item.variant)}` : "";
    return `<aside class="callout${variant}"><strong>${escape(item.label || item.title)}</strong><p>${escape(item.text)}</p></aside>`;
  }
  if (item.type === "stats") return `<div class="stats">${(item.items || []).map(stat =>
    `<div class="stat"><strong>${escape(stat.value)}</strong><span>${escape(stat.label)}</span>${stat.note ? `<small>${escape(stat.note)}</small>` : ""}</div>`).join("")}</div>`;
  if (item.type === "code-box") return `<div class="code-box"><div class="code-label">${escape(item.label || item.language || "Code")}</div><pre><code>${escape(item.code || item.text)}</code></pre></div>`;
  if (item.type === "step-stack") return `<div class="step-stack">${(item.items || item.steps || []).map((step, stepIndex) =>
    `<div><b>${escape(step.number ?? stepIndex + 1)}</b><span><strong>${escape(step.title || step.label)}</strong><small>${escape(step.detail || step.text)}</small></span></div>`).join("")}</div>`;
  if (item.type === "constraint-map") {
    const items = item.items || [];
    const centerIndex = item.centerIndex ?? Math.floor(items.length / 2);
    return `<div class="constraint-map">${items.map((entry, itemIndex) => {
      const tag = itemIndex === centerIndex ? "strong" : "span";
      const text = typeof entry === "string" ? entry : entry.text;
      return `<${tag}>${escape(text)}</${tag}>`;
    }).join("")}</div>`;
  }
  if (item.type === "decision") return `<div class="decision">${(item.columns || item.items || []).map(column =>
    `<div><b>${escape(column.label || column.title)}</b>${(column.values || []).map(value => `<span>${escape(value)}</span>`).join("")}</div>`).join("")}</div>`;
  if (item.type === "formula-flow") return `<div class="formula-flow">${(item.stages || item.items || []).map((stage, stageIndex, stages) => {
    const text = typeof stage === "string" ? stage : stage.text;
    const accent = typeof stage === "object" && stage.accent ? " class=\"accent\"" : "";
    return `<span${accent}>${escape(text)}</span>${stageIndex < stages.length - 1 ? "<b>→</b>" : ""}`;
  }).join("")}</div>`;
  if (item.type === "big-method") return `<div class="big-method">${(item.items || item.steps || []).map((step, stepIndex) =>
    `<div><b>${escape(step.number ?? String(stepIndex + 1).padStart(2, "0"))}</b><span>${escape(step.text || step.title)}</span></div>`).join("")}</div>`;
  if (item.type === "bullets") return `<ul class="item-list">${(item.items || []).map(text => `<li>${escape(text)}</li>`).join("")}</ul>`;
  if (item.type === "equation") return `<div class="equation">${escape(item.text || item.tex)}</div>`;
  if (item.type === "image") {
    if (/^data:/i.test(item.src || "")) {
      throw new Error("Base64/data URI images are not allowed in the default HTML build; use a local asset path and run embed_html_assets.mjs only for an explicitly requested standalone deliverable");
    }
    return `<figure class="image-panel${item.mini ? " mini" : ""}"><img src="${escape(item.src)}" alt="${escape(item.alt)}"><figcaption>${escape(item.caption || item.alt)}</figcaption></figure>`;
  }
  if (item.type === "table") return `<div class="table-wrap"><table${item.compact ? " class=\"compact-table\"" : ""}><tbody>${(item.rows || []).map((row, rowIndex) => `<tr>${row.map(cell => `<${rowIndex ? "td" : "th"}>${escape(cell)}</${rowIndex ? "td" : "th"}>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  return `<p class="body-copy">${escape(item.text)}</p>`;
}

function ieee(reference, fallback) {
  const number = reference.number || fallback;
  const source = reference.source ? ` ${escape(reference.source)}.` : "";
  const online = reference.url ? ` [Online]. Available: <a href="${escape(reference.url)}">${escape(reference.url)}</a>.` : "";
  return `<li><span>[${number}]</span> “${escape(reference.title)},”${source}${online}</li>`;
}

function frame(frame, index) {
  const titleFrame = frame.kind === "title";
  const sectionFrame = frame.kind === "section";
  let body;
  if (titleFrame) {
    body = `<div class="title-band"><h1>${escape(model.metadata.title)}</h1></div><div class="title-meta"><p class="subtitle">${escape(model.metadata.subtitle)}</p><strong>${escape(model.metadata.author)}</strong><span>${escape(model.metadata.institute)}</span><time>${escape(date)}</time><img class="seal" src="${logo}" alt="华中师范大学校徽"></div>`;
  } else if (sectionFrame) {
    body = `<div class="section-body"><span>${escape(frame.number || String(index).padStart(2, "0"))}</span><h1>${escape(frame.title)}</h1><p>${escape(frame.subtitle)}</p></div>`;
  } else if (frame.kind === "contents") {
    body = `<div class="toc">${sections.map((section, sectionIndex) => `<div><b>${String(sectionIndex + 1).padStart(2, "0")}</b><span>${escape(section.label)}</span></div>`).join("")}</div>`;
  } else if (frame.kind === "references") {
    body = `<ol class="references reference-list">${(frame.references || []).map(ieee).join("")}</ol>`;
  } else {
    body = `<div class="components">${(frame.components || []).map(component).join("")}</div>`;
  }
  return `<section class="frame${sectionFrame ? " section-frame" : ""}" id="${escape(frame.id)}" data-title="${escape(frame.title)}">${nav(frame)}${titleFrame || sectionFrame ? "" : `<div class="frame-title">${escape(frame.title)}</div>`}<main class="frame-content">${body}</main><footer><div><span>${escape(model.metadata.author)}</span><span>${escape(model.metadata.institute)}</span></div><div><span>${escape(model.metadata.shortTitle || model.metadata.title)}</span><span>${index + 1} / ${frames.length}</span></div></footer></section>`;
}

const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(model.metadata.title)}</title><style>
:root{--primary:#398297;--dark:#1d414b;--active:#2e6879;--ink:#15262b;--muted:#52676e;--pale:#eaf3f5;--nav:5.972dvh;--title:6.944dvh;--footer:7.361dvh}*{box-sizing:border-box}html{scroll-snap-type:y mandatory}body{margin:0;color:var(--ink);font-family:"STKaiti","KaiTi",serif}.frame{width:100vw;height:100vh;height:100dvh;overflow:hidden;display:flex;flex-direction:column;scroll-snap-align:start}.smoothbars{height:var(--nav);display:flex;background:var(--dark);color:#fff}.nav-section{flex:1;text-align:center;padding:.5dvh;border-right:1px solid #356776}.nav-section.active{background:var(--active)}.nav-section span{display:block;font-size:clamp(11px,1.4dvh,15px)}.dots{display:flex;justify-content:center;gap:7px;margin-top:4px}.dot{width:6px;height:6px;border:1px solid #fff;border-radius:50%}.dot.on{background:#fff}.frame-title{height:var(--title);padding:0 3.3vw;display:flex;align-items:center;background:var(--primary);color:#fff;font-size:clamp(26px,4.3dvh,36px);font-weight:700}main{flex:1;min-height:0;overflow:hidden;padding:3.5dvh 4.2vw}.title-band{margin:0 4vw;height:14.58dvh;background:var(--primary);color:#fff;display:flex;align-items:center;justify-content:center}.title-band h1{font-size:clamp(38px,7dvh,58px);margin:0}.title-meta{height:65dvh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1.6dvh;font-size:clamp(22px,3.75dvh,31px)}.title-meta .subtitle{font-size:clamp(20px,3.2dvh,27px)}.seal{width:13dvh;height:13dvh;object-fit:contain}.section-body{text-align:center;padding-top:8dvh}.section-body>span{font-size:12dvh;color:#c9dee3;font-weight:bold}.section-body h1{font-size:6.5dvh;margin:1dvh}.section-body p{font-size:3.3dvh;color:var(--muted)}.components{height:100%;display:grid;gap:2dvh}.card-stack{display:grid;gap:1.7dvh}.card{border:1px solid #b9d0d6;background:#f8fafb;padding:1.2dvh 1.4vw}.card.emphasized{background:var(--pale);border-left:6px solid #2c8c78}.card h3{margin:0 0 .8dvh;font-size:clamp(20px,3dvh,26px)}.card p,.body-copy,.bullet-list{margin:0;font-size:clamp(20px,3dvh,25px);line-height:1.5}.callout{border:1px solid #b9d0d6;border-left:6px solid #2c8c78;background:var(--pale);padding:2dvh 2vw}.toc{display:grid;grid-template-columns:1fr 1fr;gap:4dvh 5vw}.toc div{display:flex;align-items:center;gap:1.5vw;font-size:3.3dvh}.toc b{width:7dvh;height:7dvh;border-radius:50%;background:var(--primary);color:#fff;display:grid;place-items:center}.references{columns:2;column-gap:4vw;padding-left:0;margin:0;list-style:none;font-size:clamp(13px,1.8dvh,17px)}.references li{break-inside:avoid;margin:0 0 1.4dvh;padding-left:2.8em;text-indent:-2.8em}figure{margin:0;text-align:center}figure img{max-width:100%;max-height:45dvh;object-fit:contain}figcaption{color:var(--muted)}table{width:100%;border-collapse:collapse;font-size:2.5dvh}th{background:var(--primary);color:#fff}th,td{border:1px solid #cbdcdf;padding:1dvh}footer{height:var(--footer);color:#fff;font-size:1.55dvh}footer div{height:50%;display:flex;align-items:center;justify-content:space-between;padding:0 3.3vw;background:var(--primary)}footer div+div{background:var(--dark)}.slide-rail{position:fixed;z-index:10;right:0;top:var(--nav);bottom:var(--footer);width:32px;background:#fff;border-left:1px solid #e4e7e8;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:min(3px,.24vh)}.rail-dot{width:min(6px,.52vh);height:min(6px,.52vh);padding:0;border:0;border-radius:50%;background:#d4d6d7}.rail-dot.section{background:#9eb8bf}.rail-dot.active{width:min(15px,1.55vh);height:min(15px,1.55vh);background:#f04419}@media(max-height:500px){main{padding:2dvh 4.2vw}.card p,.body-copy,.bullet-list{font-size:4dvh}.title-meta{gap:.5dvh}}
${componentCss}
</style></head><body>${frames.map(frame).join("")}<nav id="rail" class="slide-rail" aria-label="幻灯片快速导航"></nav><script>
const frames=[...document.querySelectorAll(".frame")],rail=document.getElementById("rail");let current=0;const dots=frames.map((frame,index)=>{const dot=document.createElement("button");dot.className="rail-dot"+(frame.classList.contains("section-frame")?" section":"");dot.title=(index+1)+". "+frame.dataset.title;dot.onclick=()=>go(index);rail.appendChild(dot);return dot});function sync(){dots.forEach((dot,index)=>dot.classList.toggle("active",index===current))}function go(index){current=Math.max(0,Math.min(index,frames.length-1));frames[current].scrollIntoView();sync()}addEventListener("keydown",event=>{if(["ArrowRight","ArrowDown"," "].includes(event.key))go(current+1);if(["ArrowLeft","ArrowUp"].includes(event.key))go(current-1)});new IntersectionObserver(entries=>{const visible=entries.filter(entry=>entry.isIntersecting).sort((a,b)=>b.intersectionRatio-a.intersectionRatio)[0];if(visible){current=frames.indexOf(visible.target);sync()}},{threshold:.5}).observe(frames[0]);frames.slice(1).forEach(frame=>new IntersectionObserver(entries=>{if(entries[0].isIntersecting){current=frames.indexOf(frame);sync()}},{threshold:.5}).observe(frame));sync();
</script></body></html>`;

await fs.mkdir(path.dirname(outputPath), { recursive: true });
await fs.mkdir(outputAssetsDir, { recursive: true });
await fs.copyFile(logoPath, copiedLogoPath);
await fs.writeFile(outputPath, html);
console.log(JSON.stringify({
  model: modelPath,
  output: outputPath,
  assets: outputAssetsDir,
  logo: copiedLogoPath,
  profile: selectedProfile || null,
  profileDefaulted: !requestedProfile && selectedProfile === "presentation",
  sourceFrames,
  frames: frames.length,
  standalone: false,
}, null, 2));
