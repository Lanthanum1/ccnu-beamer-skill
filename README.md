# CCNU Beamer Skill

面向华中师范大学（CCNU）学术演示的 Codex Skill，支持从同一份内容模型生成：

- 响应式交互 HTML
- Beamer / XeLaTeX PDF
- 原生可编辑 PowerPoint（PPTX）

本项目以 CCNU-Beamer 的青蓝配色、顶部 `smoothbars` 导航、圆点进度、标题栏、双层页脚和校徽为基础，并重点解决 HTML 转 PPTX 时常见的样式退化问题：卡片、强调框、统计块、代码框、流程和矩阵不会被替换成普通项目符号。

## 核心能力

- **三种输出模式**：HTML、XeLaTeX/PDF、原生可编辑 PPTX。
- **同源内容模型**：用统一的 frame model 管理页序、标题、组件、资源和引用。
- **可复用双端组件**：HTML 与 PPTX 使用对应的语义组件和统一设计令牌。
- **HTML → PPTX 精确转换**：从浏览器提取 1280×720 下按实际绘制顺序排列的完整帧 paint IR（几何、样式、视觉行和资源），再创建对应的可编辑 PowerPoint 对象。
- **HTML → PDF 静态导出**：按 1280×720 的 HTML 帧逐页生成 16:9 PDF，保留背景、字体、图片和 CCNU 页面结构。
- **禁止样式平替**：不允许把卡片、callout、表格或图示降级为 generic bullet、SmartArt、整页截图或近似模板。
- **跨格式验收**：支持逐页渲染、溢出检查、组件台账和同尺寸视觉对比。
- **完整示例**：包含 74 页 DeepSeek-R1 canonical 演讲版 HTML、可编辑 PPTX 的完整帧实测转换链路，以及旧 81 页复刻实现的对照基线。

## 安装

将仓库克隆到 Codex 的全局 skills 目录：

```bash
git clone https://github.com/Lanthanum1/ccnu-beamer-skill.git \
  ~/.codex/skills/ccnu-beamer-skill
```

重新开始一个 Codex 任务后即可调用：

```text
$ccnu-beamer-skill 将这份文档转换为 CCNU-Beamer 风格的学术演示，并输出 HTML 和可编辑 PPTX
```

如目标目录已经存在，请先在该目录执行 `git pull`，不要重复克隆。

## 输出模式

### 1. 响应式 HTML

从以下资源开始：

- `assets/html/ccnu-beamer-template.html`
- `assets/html/ccnu-components.css`
- `assets/html/ccnu-component-gallery.html`
- `assets/logo/CCNU.jpg`

使用 canonical slide model 构建：

```bash
node scripts/validate_slide_model.mjs path/to/model.json
node scripts/build_html.mjs path/to/model.json path/to/deck.html assets/logo/CCNU.jpg
```

默认生成轻量 HTML：图片使用本地相对路径，校徽复制到
`deck.assets/`，不会把图片编码成 Base64。后续内容修改应针对 slide model
或轻量 HTML，不要把体积较大的单文件 HTML 重新送入模型上下文。

只有明确需要单文件离线交付时，才在图片定稿后另行执行：

```bash
node scripts/embed_html_assets.mjs path/to/deck.html path/to/deck-standalone.html
```

该命令必须写入不同的 standalone 文件；保留默认生成的轻量 HTML，禁止覆盖。
对于已有的 Base64 HTML，可以先拆出资源并生成新的轻量工作副本：

```bash
node scripts/extract_html_assets.mjs path/to/standalone.html path/to/deck.work.html path/to/deck-assets
```

长演示文稿的局部修改优先使用 frame 级增量流程，避免反复读取整份 model
或 HTML：

```bash
node scripts/split_slide_model.mjs slide-model.json deck-workspace
node scripts/apply_frame_patch.mjs deck-workspace frame-id change.patch.json deck-workspace-patched
node scripts/assemble_slide_model.mjs deck-workspace-patched slide-model.patched.json
node scripts/build_html.mjs slide-model.patched.json patched/deck.html assets/logo/CCNU.jpg
node scripts/validate_html_incremental.mjs patched/deck.html --cache-dir deck.incremental-qa
node scripts/build_html_contact_sheet.mjs deck.incremental-qa --only-miss
```

验证器只在终端输出简短摘要；逐页详情写入 `report.json`，图片到 frame
的反向索引写入 `asset-index.json`。正式交付、共享 CSS/脚本/导航变化或缓存
检查失败时，追加 `--full` 执行全量门禁。

需要演讲版、完整版等不同页集时，在 canonical model 的 `profiles` 与页面
`includeIn` 中记录选择规则，并在构建阶段物理过滤：

```bash
node scripts/build_html.mjs model.json presentation/deck.html assets/logo/CCNU.jpg --profile presentation
node scripts/build_html.mjs model.json full/deck.html assets/logo/CCNU.jpg --profile full
```

当模型声明 `presentation` profile 时，省略 `--profile` 默认构建演讲版；
`full` 必须显式指定。

不要先生成全部页面，再用 JavaScript、CSS 或 HTML 注释隐藏附录。对于
DeepSeek 这类旧 model 没有记录完整富布局、但已有批准 HTML 的稿件，使用
`scripts/build_html_profile_from_approved_html.mjs` 做保真 profile 编译。

### 2. Beamer / XeLaTeX PDF

复制 `assets/latex/` 下的 starter、主题和编译配置，然后运行：

```bash
latexmk -xelatex -interaction=nonstopmode -halt-on-error slide-starter.tex
```

模板采用 16:9、CCNU 主题、XeCJK 和中文日期，不在 Skill 中硬编码某一天。

已有 HTML 演示需要按浏览器视觉稿导出静态 PDF 时，使用：

```bash
node scripts/render_html_pdf.mjs path/to/deck.html path/to/deck.pdf
```

该命令会等待字体和图片加载，将每个 `.frame` 固定为一张 1280×720、16:9
PDF 页面，并移除只适用于交互浏览的侧边导航和按钮。它不会替代上面的
Beamer/XeLaTeX 原生 PDF 路径。

### 3. 原生可编辑 PPTX

PPTX 通过 `@oai/artifact-tool` 创建。普通文字、背景、边框、导航、卡片、表格和简单图示均为 PowerPoint 原生对象；校徽、照片和源位图保留为独立图片对象。

新稿可以直接调用 `assets/pptx/ccnu-components.mjs` 中的高层组件。若 HTML
已经获批，则必须以 HTML 为唯一视觉基准。完整帧转换不覆盖已有候选，以下
每个输出路径都必须是新的：

```bash
node scripts/extract_html_pptx_layout.mjs \
  path/to/deck.html \
  path/to/full-frame-layout.json

# 诊断时只读 artifacts 切片，不要把完整 IR 读进模型上下文
node scripts/inspect_html_pptx_frame_workspace.mjs path/to/full-frame-layout.json.artifacts

# 仅复杂 display KaTeX：生成透明局部公式图，并将 TeX 保留在 IR/备注中
node scripts/build_html_equation_layout_assets.mjs \
  path/to/deck.html \
  path/to/full-frame-layout.json \
  path/to/full-frame-layout-with-equations.json \
  path/to/equation-assets
```

随后在 PPTX builder 中按 IR 的 `paint` 绘制顺序调用
`renderMeasuredHtmlFrame()`；普通文字、chrome、卡片、表格和简单图示必须仍为
原生对象。复杂 display 公式可以是局部透明 PNG，但不能把整页截图作为背景。
文本以浏览器测得的视觉行为界限；混排文本在同一可编辑文本框内按实测
`scriptRuns` 写入字体 run，不能因一行包含英文就把整行中文改成英文字体。

典型 builder 的最小入口如下（图片解析器应只读取经批准的本地资源）：

```js
import { renderMeasuredHtmlFrame } from "./ccnu-components.mjs";

await renderMeasuredHtmlFrame(slide, fullFrameLayout, {
  resolveImage: async (image, index) => ({
    blob: await readImageBlob(resolveSource(image, index)),
    contentType: "image/png",
    alt: image.alt,
    fit: image.fit,
  }),
});
```

该路径会根据实际 paint 顺序创建可编辑矩形、原生边框线、视觉行富文本框和
图片对象，不重新猜测版式。导出后还必须导回 PPTX，核验对象名称、对象数量、
speaker notes 和文字 run 的字体，并将导回渲染与同尺寸 HTML 逐页叠加检查。

## HTML 与 PPTX 组件对应

| 语义组件 | HTML | 原生 PPTX API |
| --- | --- | --- |
| 卡片网格 | `.card-grid` / `.card` | `addCardGrid()` |
| 定义、结论、警告 | `.callout` | `addCallout()` |
| 统计指标 | `.stats` / `.stat` | `addStats()` |
| 代码块 | `.code-box` | `addCodeBox()` |
| 分步流程 | `.step-stack` | `addStepStack()` |
| 约束矩阵 | `.constraint-map` | `addConstraintMap()` |
| 决策矩阵 | `.decision` | `addDecision()` |
| 公式或阶段流 | `.formula-flow` | `addFormulaFlow()` |
| 三段式方法 | `.big-method` | `addBigMethod()` |

嵌套关系、组件数量、语义变体、位置、尺寸、颜色、边框、间距、图片裁切和视觉换行均应保持一致。若遇到未映射组件，应先补充对应实现，不能用普通项目符号代替。

## DeepSeek-R1 示例

[`examples/deepseek-r1/`](examples/deepseek-r1/) 是本项目的完整回归案例，包括：

- 74 页物理生成的 `presentation` HTML（无 Base64、无运行时隐藏附录）
- canonical slide model；逐页 workspace 为派生产物，不入库，按需用
  `scripts/split_slide_model.mjs` 重建（`assemble_slide_model.mjs` 可逐字节还原）
- 当前 HTML 的 1280×720 完整帧 paint IR、display 公式局部资产与原生 PPTX builder：`html-to-pptx/`

当前 PPTX 像素级复刻应以 `presentation/deck.html` 和其 74 页 layout
IR 为唯一输入；旧 81 页 baseline 已删除。详细说明见
[`examples/deepseek-r1/README.md`](examples/deepseek-r1/README.md)。

## 其他示例

- [`examples/visual-guide-quantization/`](examples/visual-guide-quantization/)：
  量化可视化指南的 HTML → PPTX 复刻案例，含 source、canonical model 与 parity 证据。
- [`examples/kimi-k3/`](examples/kimi-k3/)：Kimi-K3 技术报告解读的成品交付，
  standalone HTML 与对应 PPTX，仅作视觉参考，不参与回归。

## 仓库结构

```text
ccnu-beamer-skill/
├── SKILL.md                         # Codex Skill 主入口
├── assets/
│   ├── html/                        # HTML starter、组件 CSS 与画廊
│   ├── latex/                       # CCNU Beamer / XeLaTeX starter
│   ├── logo/                        # CCNU 校徽
│   ├── pptx/                        # PPTX starter、配置与组件库
│   └── slide-model.example.json     # canonical model 示例
├── references/                      # 主题、工作流、组件与一致性规范
├── scripts/                         # 构建、校验、布局提取与资源内嵌
└── examples/
    ├── deepseek-r1/                 # 74 页 canonical HTML 与 PPTX 复刻基线
    ├── visual-guide-quantization/   # 量化可视化指南的 HTML → PPTX 案例
    └── kimi-k3/                     # Kimi-K3 解读成品（HTML + PPTX）
```

派生产物一律不入库：frame workspace、QA 截图缓存、layout IR 候选与本地依赖
目录都由 `scripts/` 下的脚本按需重建，规则见 [`.gitignore`](.gitignore)。

## 配套 Skills 与运行环境

`ccnu-beamer-skill` 的 HTML 与 XeLaTeX 路径可以独立工作。以下能力按任务条件配合使用：

- `pdf`：读取、渲染和比较 PDF。
- `academic-pptx`：学术叙事、论证结构和引用纪律。
- `presentations:Presentations`：创建、导入、渲染和检查原生 PPTX。
- `lark-doc`：当输入来自飞书文档时获取正文和素材。

本仓库中的 PPTX builder 需要能够提供 `@oai/artifact-tool` 的 Codex 演示文稿运行环境。HTML 构建和模型校验需要 Node.js；XeLaTeX 输出需要 TeX Live、XeLaTeX 与 `latexmk`。

## 验收原则

交付前至少确认：

1. 各格式页数、页序、标题、正文、资源、引用和计数一致。
2. HTML 无内部滚动、裁切或组件重叠。
3. PPTX 不存在未映射的丰富组件，也没有 generic bullet fallback。
4. PPTX 中普通文字和图形仍可分别编辑。
5. HTML 与 PPTX 在相同尺寸下逐页对比；只接受无法避免的字体抗锯齿、hinting 或公式渲染差异。
6. 任何不能用原生 PPTX 对象复刻的部分都必须明确记录，不能悄悄更换样式。

完整流程请参阅 [`SKILL.md`](SKILL.md) 和 [`references/workflow-and-validation.md`](references/workflow-and-validation.md)。
