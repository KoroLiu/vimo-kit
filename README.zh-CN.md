# vimo-kit

**原生面向 Coding Agent 的程序化视频工具包** —— 让任意主流 Agent（Antigravity、Claude Code、Gemini CLI、Codex，以及接入 DeepSeek 的 OpenCode / Cline / Roo Code）成为确定性的中英双语视频导演与渲染引擎。

[English Documentation](./README.md) · [Agent Skill](./hosts/skill/vimo-director/SKILL.md) · [第三方许可与归属声明](./THIRD_PARTY_NOTICES.md)

---

> **重要提示 — Remotion 许可声明**
>
> `vimo-kit` 自有源代码采用 **MIT 协议**开源（见 [LICENSE](./LICENSE)）。
> 但 `vimo-kit` 依赖 **Remotion**（`remotion`、`@remotion/*`，仅作为标准 npm 依赖安装，绝不预打包或二次转售）。
> Remotion 采用双层 **Free License / Company License** 许可：
> - **免费许可（Free License）**：适用于个人、非营利组织、评估测试，以及 **3 人及以下**的营利性组织。
> - **商业许可（Company License）**：**超过 3 人**的营利性组织使用 Remotion 渲染视频需购买 Remotion Company License（详见 [remotion.pro/license](https://www.remotion.pro/license)）。
>
> 关于 Remotion、Apache-2.0（`video-shotcraft`）、MIT 上游项目及 SIL OFL 1.1 按需下载字体的完整归属说明，请参阅 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) 与 [LICENSES/REMOTION-LICENSE.md](./LICENSES/REMOTION-LICENSE.md)。

---

## 核心特性

- **纯 Agent 原生（零后端 SaaS、零 Python 依赖）**：由宿主 Agent 担任大脑，单一 Node.js >= 22 + TypeScript npm 包同时提供统一 CLI（`vimo`）、可选 stdio MCP Server（`vimo mcp`）与开放标准 `SKILL.md`。
- **L0 -> L3 渐进披露（极致省 Token）**：Agent 通过 `vimo catalog` 浏览精简目录，按需用 `vimo describe` 读取单个素材 Schema，永远无需翻阅底层 TSX 源码。
- **多模态与纯文本模型双通的确定性质量闸门**：`vimo gate` 在隔离的 Headless Chrome CSP 沙箱中试渲并测量版式，**同时输出** 6x6 拼图（`contactSheetPath`）与结构化纯文本缺陷清单（`defects[]` + `textSummary`，含 `A1`–`F6` 格坐标、时间点、引文与修复建议），让 **DeepSeek 等纯文本模型**也能无视觉完成闭环修复。
- **中英双语原生一等公民**：语言感知语速与时间轴、英文词边界高亮、CJK + Latin 字体栈按需下载（`vimo fonts install`），原生支持 `16:9` 横屏与 `9:16` 竖屏双画幅。
- **35 套正式画风 + 25 个已验收镜头动画 + 合成音效**：全 CPU 确定性渲染（零 `three.js` / `d3-geo` 重依赖），包含 7 套 v2 物理舞台工艺画风与 7 种 MIT 合成音效。

---

## 60 秒快速上手（零 API Key）

前置条件：**Node.js >= 22** 且系统 `PATH` 中可用 **ffmpeg**。

```bash
# 1. 安装依赖并构建（源码运行）
npm install
npm run build

# 2. 检查本机环境，按需下载中英开源字体
npx vimo doctor
npx vimo fonts install

# 3. 零 API Key 端到端跑通中英双语示例项目
npx vimo timeline examples/quickstart-explainer/project.json
npx vimo check    examples/quickstart-explainer/project.json
npx vimo gate     examples/quickstart-explainer/project.json --shot S01
npx vimo render   examples/quickstart-explainer/project.json
npx vimo assemble examples/quickstart-explainer/project.json
```

最终可播放的 MP4 会生成在 `examples/quickstart-explainer/output/`，内置中英双语字幕、转场与合成音效，全程无需任何大模型、TTS 或生图 API Key。

---

## CLI 与 MCP 命令一览

| CLI 命令 | 对应 MCP 工具 | 说明 |
|---|---|---|
| `vimo init [dir]` | `project_init` | 初始化新的 `project.json` 视频工程 |
| `vimo doctor` | `doctor` | 检查 Node >= 22、ffmpeg、无头浏览器与字体缓存 |
| `vimo fonts install` | — | 按校验和下载 SIL OFL 字体（Noto / JetBrains Mono / Fusion Pixel）到用户缓存 |
| `vimo catalog [--kind <k>]` | `catalog_list` | L0 精简目录：列出画风、镜头动画、基础效果、零件、特效与音效 |
| `vimo describe <kind> <id>` | `catalog_describe` | L1 详情：获取 `dataSchema`、`textLimits`、色板与创作指南 |
| `vimo image import <file> --key <k>` | `image_import` | 归一化并登记宿主 Agent 生成或本地提供的配图 |
| `vimo voice <project.json>` | `voice_synthesize` | 调用已配置的 `ttsProvider` 合成配音 |
| `vimo timeline <project.json>` | `timeline_build` | 统一转码为 `pcm_s16le` 单声道 WAV，做能量谷切句并生成整数帧时间轴 |
| `vimo check <project\|shot.tsx>` | `shot_check` | 静态沙箱黑名单检查 + 对照 `vimo-env.d.ts` 的真实 `tsc --noEmit` |
| `vimo measure <project\|shot.json>` | `shot_measure` | 测量中英双语 DOM/SVG 版式遥测数据 |
| `vimo gate <project.json> --shot <id>` | `shot_gate` | 沙箱试渲与量版式，同时输出 6x6 拼图 + 结构化 `defects[]` + `textSummary` |
| `vimo frame <project.json> --shot <id> --at <s>` | `shot_frame` | 渲染单个时间点的 PNG 静帧 |
| `vimo render <project.json>` | `shot_render` | 批量渲染镜头为 MP4 |
| `vimo assemble <project.json>` | `video_assemble` | 使用 ffmpeg `xfade` 拼接镜头，混音配音 + SFX + 自动避让 BGM，输出成片 |
| `vimo status <project.json>` | `project_status` | 查看各镜头检查、过闸与渲染状态 |
| `vimo mcp` | *(服务端)* | 启动 stdio MCP Server（14 个工具） |

---

## 素材库概览

### 35 套正式画风
- **7 套 v2 物理舞台工艺画风**：`briefing-board`、`keynote-stage`、`teardown-callout`、`paper-shadowbox`、`magnetic-whiteboard`、`ukiyo-woodblock`、`isometric-papercraft`
- **工程与科技画风（5）**：`terminal`、`blueprint`、`technical-cutaway`、`diagram-journal`、`holo-reticle`
- **编辑排版、界面、几何与科学画风（12）**：`swiss-editorial`、`minimal-ui`、`editorial-collage`、`science-glow`、`math-proof`、`vivid-flat`、`wayfinding-signage`、`geometric-titles`、`scheme-palette`、`low-poly`、`pixel-window`、`pixel-art`
- **纸媒版画、手作质感与传统工艺画风（11）**：`screenprint-block`、`brick-mosaic`、`etched-celluloid`、`stitched-patchwork`、`duotone-risograph`、`ink-wash`、`colored-pencil-atlas`、`paper-cutout`、`crayon-storybook`、`stained-glass`、`noir-manga`

### 25 个首发已验收镜头动画
- **标题与钩子（4）**：`title-card`、`marker-headline`、`crystal-title`、`spotlight-reveal`
- **核心数字与指标（4）**：`big-number`、`gauge`、`break-the-cap`、`dial-metric`
- **数据与图表（4）**：`chart-grow`、`live-curve`、`chart-overflow`、`odds-grid`
- **对比与反转（5）**：`before-after`、`pivot`、`pick-one`、`flip-reveal`、`type-and-correct`
- **结构与流程（6）**：`bullet-points`、`timeline-travel`、`structure-tree`、`layer-explode`、`hub-spoke`、`converge`
- **证据与收尾（2）**：`verdict-stamp`、`quote-explain`

配套内置可复用**基础效果（primitives）**、**矢量零件（parts）**、**ffmpeg 转场与后期配方（effects）**，以及 **7 种 MIT 合成音效**（`rise`、`scan`、`slide`、`check`、`riser`、`shatter`、`stamp`）。

---

## 主流 Agent 接入表

| 宿主 Agent | 适配目录 | 核心文件 | 接入方式 |
|---|---|---|---|
| **Antigravity** | [`hosts/antigravity/`](./hosts/antigravity/) | `plugin.json`、`mcp_config.json`、`rules/AGENTS.md`、`skills/vimo-director/` | 原生插件包，复制到 `.agents/plugins/vimo-kit` 即可 |
| **Claude Code** | [`hosts/claude-code/`](./hosts/claude-code/) | `.claude-plugin/plugin.json`、`.mcp.json` | 合并 `.mcp.json` 并复制 `hosts/skill/vimo-director/` |
| **Gemini CLI** | [`hosts/gemini-cli/`](./hosts/gemini-cli/) | `gemini-extension.json` | 执行 `gemini extensions install ./hosts/gemini-cli` |
| **Codex** | [`hosts/codex/`](./hosts/codex/) | `config.toml`、`README.md` | 将 MCP 配置段合并到 `~/.codex/config.toml` 并配合 `AGENTS.md` |
| **DeepSeek 生态**（OpenCode / Cline / Roo Code） | [`hosts/deepseek-agents/`](./hosts/deepseek-agents/) | `opencode.json`、`cline_mcp_settings.json`、`roo_mcp_settings.json` | 依靠 `vimo gate` 的 `defects[]` 与 `textSummary` 实现无视觉纯文本闭环修图 |

---

## 配音（TTS）与配图（Image）配置

### TTS 语音接口（`project.json` -> `ttsProvider`）
- `silent` — 零 API Key 静音模式，按中/英文语速自动估算整数帧时间轴。
- `byo` — 自带配音音频（`audioDir` 或 `files` 映射），引擎自动转码并做能量谷切句对齐。
- `openai` / `bailian` / `fish` — 云端 TTS 适配器，API Key 严格通过环境变量读取（`OPENAI_API_KEY`、`DASHSCOPE_API_KEY`、`FISH_AUDIO_API_KEY`）。
- `local-http` — 通用可配置本地 HTTP 模板适配器，适配 GPT-SoVITS / IndexTTS / Qwen-TTS 等自建服务（范例见 `examples/tts/`）。

### 配图接口（`project.json` -> `imageProvider`）
- `import` *（推荐）* — 优先使用宿主 Agent 原生生图能力落盘，或直接提供本地图片，通过 `vimo image import <file> --key <key> --project project.json` 归一化导入。
- `openai-compatible` — 兼容 OpenAI 协议的外部生图 API，内置 SSRF 域名白名单守卫（`allowedHosts`）与环境变量密钥读取。

---

## 本地开发与总门禁校验

```bash
npm run gen              # 自动扫描素材目录，更新注册表、L0 目录与 vimo-env.d.ts
node tools/check-all.mjs # 一键运行总门禁：注册表新鲜度 + 依赖边界 + tsc + 单测 + 脱敏扫描 + 许可核查 + npm pack
```

## 开源许可

- `vimo-kit` 自有源码采用 **MIT License**（见 [LICENSE](./LICENSE)）。
- 第三方依赖与上游许可（含 **Remotion Free/Company License**、Apache-2.0、MIT 上游与 SIL OFL 1.1 字体）详见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。
