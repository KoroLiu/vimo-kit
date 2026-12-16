# vimo-kit

**原生面向 Coding Agent 的程序化视频工具包** —— 把你手头的 AI 编程助手（Antigravity、Claude Code、Gemini CLI、Codex，以及接 DeepSeek 的 OpenCode / Cline / Roo Code）直接变成会导演、会自检、能渲染中英双语视频的制作引擎。

[English README](./README.md) · [同学/内测验收手册](./docs/BETA_TEST_GUIDE.zh-CN.md) · [Agent Skill](./hosts/skill/vimo-director/SKILL.md) · [第三方许可说明](./THIRD_PARTY_NOTICES.md)

---

> **重要提示 — Remotion 许可声明**
>
> `vimo-kit` 自有源代码采用 **MIT 协议**开源（见 [LICENSE](./LICENSE)）。
> 但 `vimo-kit` 依赖 **Remotion**（`remotion`、`@remotion/*`，以标准 npm 依赖安装，绝不预打包或二次转售）。
> Remotion 采用双层 **Free License / Company License** 许可：
> - **免费许可（Free License）**：个人、非营利组织、评估测试，以及 **3 人及以下**的营利性组织免费使用。
> - **商业许可（Company License）**：**超过 3 人**的营利性组织使用 Remotion 渲染视频需购买商业许可（详见 [remotion.pro/license](https://www.remotion.pro/license)）。
>
> 完整归属说明见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) 与 [LICENSES/REMOTION-LICENSE.md](./LICENSES/REMOTION-LICENSE.md)。

---

## 先搞懂：vimo-kit 怎么用？

`vimo-kit` 本身**不内置大模型**，你的 **AI 编程助手就是导演大脑**，`vimo-kit` 负责提供 35 套画风、25 个镜头模板、确定性渲染、沙箱质检、双语字幕与音视频总装。

平时使用有两种方式：
1. **最推荐（Agent 托管模式）**：把 `vimo-kit` 的 MCP / Skill 接进你的 AI 助手（Claude Code / Antigravity / Cline 等），以后你只需要发一句话，比如：*「帮我做一条 30 秒横屏中文科普视频，用浮世木版画风讲清楚 HTTP/3 为什么更快」*，AI 会自动查目录、写分镜、跑质检、自己修版式并导出成片 MP4。
2. **命令行模式（自己/脚本跑）**：直接在终端运行 `vimo` 命令，一步步生成时间轴、质检、渲染和拼装成片。

---

## 新手 3 分钟教程：零 API Key 跑出你的第一条 MP4

### 环境要求
- **只需要 Node.js >= 22**（`node -v` 检查）。
- **不需要 Python**，**不需要单独装 ffmpeg**（Remotion 依赖已自带），**不需要任何 API Key**。

### 第 1 步：安装与构建（当前源码运行）

```bash
git clone https://github.com/KoroLiu/vimo-kit.git
cd vimo-kit
npm install
npm run build
```

### 第 2 步：体检环境（可选顺手装中英开源字体）

```bash
npx vimo doctor
# 可选：按校验和下载 Noto Sans / Noto Sans SC 开源字体到本机用户缓存（不装也能回退系统字体）
npx vimo fonts install
```

看到 `7/7 checks ok` 就说明环境完全就绪。

### 第 3 步：一键跑通自带的中英双语示例

为了不弄脏仓库，建议把自带示例复制到一个临时文件夹再跑（也可以直接对示例目录跑）：

```bash
# 1. 生成静音占位音频（零 API Key）并计算精确整数帧时间轴
npx vimo voice    examples/quickstart-explainer/project.json
npx vimo timeline examples/quickstart-explainer/project.json

# 2. 静态安全与类型检查 + 质量闸门试渲（同时出 6x6 拼图 + 纯文本缺陷清单）
npx vimo check    examples/quickstart-explainer/project.json
npx vimo gate     examples/quickstart-explainer/project.json --shot S01

# 3. 渲染全部镜头并总装成片（含中英双语字幕、转场、合成音效与 -16 LUFS 响度）
npx vimo render   examples/quickstart-explainer/project.json
npx vimo assemble examples/quickstart-explainer/project.json
```

跑完后打开 **`examples/quickstart-explainer/out/final.mp4`**，就能看到一条约 31 秒的 1080p 中英双语成片；同时 `examples/quickstart-explainer/out/gate/S01/contact-sheet.png` 是给视觉模型看的 6×6 质检拼图。

---

## 日常怎么用：接进你的 AI 编程助手（让 AI 帮你做视频）

> **注意**：在 `vimo-kit` 尚未发布到 npm 公网之前，本地试用请把下面 MCP 配置中的 `command`/`args` 指向你本机克隆后的绝对路径：
> ```json
> {
>   "command": "node",
>   "args": ["<你本机的vimo-kit目录>/packages/cli/dist/index.js", "mcp"]
> }
> ```
> 发布到 npm 后，直接用 `hosts/` 里预设的 `npx -y vimo-kit mcp` 即可。

### 各主流 Agent 接入速查

| 宿主 Agent | 适配目录 | 怎么装 |
|---|---|---|
| **Antigravity** | [`hosts/antigravity/`](./hosts/antigravity/) | 将该目录复制到 `.agents/plugins/vimo-kit`（或全局插件目录）；未发 npm 前把 `mcp_config.json` 改为本机 `node .../packages/cli/dist/index.js mcp` |
| **Claude Code** | [`hosts/claude-code/`](./hosts/claude-code/) | 自包含插件目录（含 `.claude-plugin/plugin.json`、`.mcp.json`、`skills/vimo-director/`），直接作为本地 plugin 加载或合并 `.mcp.json` |
| **Gemini CLI** | [`hosts/gemini-cli/`](./hosts/gemini-cli/) | 运行 `gemini extensions install ./hosts/gemini-cli` |
| **Codex** | [`hosts/codex/`](./hosts/codex/) | 把 `config.toml` 里的 MCP 配置段合入 `~/.codex/config.toml`，并让 Codex 读取根目录 `AGENTS.md` |
| **DeepSeek 生态**（OpenCode / Cline / Roo Code） | [`hosts/deepseek-agents/`](./hosts/deepseek-agents/) | 复制对应配置（已预设 `VIMO_MCP_INCLUDE_IMAGE=false`，只回纯文本缺陷清单，不会触发 DeepSeek 不支持图片输入报错） |

### 接好之后怎么对 AI 说话？（复制即用 Prompt）

**示例 1：做一条中文竖屏短视频（9:16）**
> 请用 `vimo-kit` 在 `./my-video` 新建一个 9:16 中文科普视频项目，主题是《为什么飞机逆风起飞更容易》，大概 20～25 秒、3～4 个镜头。先用 `catalog_list` 挑一套科技或工程画风，再按 `vimo-director` 的 L0→L3 流程写好分镜、跑 `shot_check` 和 `shot_gate` 修复所有问题，最后渲染并拼装出 `out/final.mp4`。

**示例 2：换画风 / 改文案**
> 把 `./my-video/project.json` 的画风换成 `ukiyo-woodblock`（浮世木版）或 `noir-manga`（黑白漫画），把第 2 镜的数字改成 320 km/h，重新跑 `shot_gate` 确认不超框后重新导出成片。

**示例 3：从零写一个自定义特效镜头**
> 在 `./my-video/shots/S02.tsx` 写一个自定义 TSX 镜头，使用 `vimo-kit/runtime` 里的 `useContract` 和 `useDrawSlots`，然后跑 `shot_check`（含真 `tsc --noEmit`）和 `shot_gate` 直到全绿。

---

## 进阶用法：配音（TTS）、配图、换画风

### 1. 给视频加真实配音（`project.json` 里的 `ttsProvider`）
- **零成本静音占位**（默认）：`{ "provider": "silent" }` —— 自动按中/英文语速估算时长。
- **自带录音 / 现成配音**：`{ "provider": "byo", "audioDir": "my-audio" }` —— 在目录放 `S01.mp3`/`S01.wav` 等，引擎自动转码并做能量谷切句对齐字幕。
- **云端 TTS**：支持 `openai`、`bailian`（阿里百炼）、`fish`（Fish Audio），密钥只读环境变量（`OPENAI_API_KEY`、`DASHSCOPE_API_KEY`、`FISH_AUDIO_API_KEY`），绝不写进配置文件。
- **本地开源 TTS（GPT-SoVITS / IndexTTS / Qwen-TTS）**：直接复用 `examples/tts/` 里的模板配置（`provider: "local-http"`，默认仅允许本机 loopback 地址以防 SSRF）。

### 2. 给镜头加配图（推荐 Agent 原生生图 + `vimo image import`）
让你的 AI 助手生成图片或准备好本地 PNG/WebP/JPG 后导入：

```bash
npx vimo image import ./hero.png hero-banner --project-root ./my-video
```

镜头内直接通过 `<SubjectImage assetKey="hero-banner" />` 引用，无需外部图床 URL。

### 3. 浏览全部 35 套画风与 25 个镜头动画

```bash
npx vimo catalog styles            # 查看全部 35 套正式画风
npx vimo catalog motions           # 查看全部 25 个镜头动画
npx vimo describe style ink-wash   # 查看单套画风的色板、契约与双语示例
npx vimo describe motion big-number # 查看单个镜头动画的字段 Schema 与中英字数上限
```

- **7 套 v2 物理舞台工艺画风**：`briefing-board`、`keynote-stage`、`teardown-callout`、`paper-shadowbox`、`magnetic-whiteboard`、`ukiyo-woodblock`、`isometric-papercraft`
- **工程与科技（5）**：`terminal`、`blueprint`、`technical-cutaway`、`diagram-journal`、`holo-reticle`
- **编辑排版、界面、几何与科学（12）**：`swiss-editorial`、`minimal-ui`、`editorial-collage`、`science-glow`、`math-proof`、`vivid-flat`、`wayfinding-signage`、`geometric-titles`、`scheme-palette`、`low-poly`、`pixel-window`、`pixel-art`
- **纸媒版画、手作质感与传统工艺（11）**：`screenprint-block`、`brick-mosaic`、`etched-celluloid`、`stitched-patchwork`、`duotone-risograph`、`ink-wash`、`colored-pencil-atlas`、`paper-cutout`、`crayon-storybook`、`stained-glass`、`noir-manga`
- **25 个首发镜头动画**：标题钩子（`title-card`、`marker-headline`、`crystal-title`、`spotlight-reveal`）、指标数字（`big-number`、`gauge`、`break-the-cap`、`dial-metric`）、图表数据（`chart-grow`、`live-curve`、`chart-overflow`、`odds-grid`）、对比反转（`before-after`、`pivot`、`pick-one`、`flip-reveal`、`type-and-correct`）、结构流程（`bullet-points`、`timeline-travel`、`structure-tree`、`layer-explode`、`hub-spoke`、`converge`）、证据收尾（`verdict-stamp`、`quote-explain`）。
- **7 种 MIT 合成音效**：`rise`、`scan`、`slide`、`check`、`riser`、`shatter`、`stamp`。

---

## CLI 与 MCP 命令速查表

| CLI 命令 | 对应 MCP 工具（共 14 个） | 作用 |
|---|---|---|
| `vimo init [dir]` | `project_init` | 新建一个空白视频项目 |
| `vimo doctor` | `doctor` | 检查 Node、ffmpeg、无头浏览器、字体缓存 |
| `vimo fonts [status\|install]` | — | 查看或按校验和下载中英 SIL OFL 开源字体 |
| `vimo catalog [kind]` | `catalog_list` | L0 精简目录（styles/motions/primitives/parts/effects/sfx） |
| `vimo describe <kind> <id>` | `catalog_describe` | L1 详情（参数 Schema、中英字数上限、示例） |
| `vimo image import <file> <key>` | `image_import` | 归一化并登记本地/Agent 生成图片 |
| `vimo voice [project.json]` | `voice_synthesize` | 生成或归一化各镜头配音 WAV |
| `vimo timeline [project.json]` | `timeline_build` | 统一转码单声道 WAV、能量谷切句、生成整数帧时间轴 |
| `vimo check <project.json\|shot.tsx>` | `shot_check` | 沙箱安全黑名单 + 对照 `vimo-env.d.ts` 真 `tsc --noEmit` |
| `vimo measure <project.json\|shot.json>` | `shot_measure` | 中英双语 DOM/SVG 版式与对比度测量 |
| `vimo gate <project.json> [--shot S01]` | `shot_gate` | 隔离沙箱试渲，输出 6×6 拼图 + 纯文本缺陷清单 |
| `vimo frame <project.json> --shot S01 --at 2.5` | `shot_frame` | 渲染单帧 PNG 截图 |
| `vimo render <project.json> [--shot S01]` | `shot_render` | 渲染单镜或全片为 H.264 MP4 |
| `vimo assemble [project.json]` | `video_assemble` | 拼接转场、混音人声/音效/BGM、响度归一输出 `out/final.mp4` |
| `vimo status [project.json\|dir]` | `project_status` | 查看项目进度与产物状态 |
| `vimo mcp` | *(服务端)* | 启动 stdio MCP Server |

---

## 常见问题（FAQ）

1. **没有装系统 `ffmpeg` 能跑吗？**
   可以。引擎会优先找系统 PATH，找不到会自动回退到 `@remotion/compositor-*` 自带的 `ffmpeg`/`ffprobe`，并在纯 Node 端完成拼图与响度计算。
2. **首次渲染很慢正常吗？**
   首次运行 `gate`/`frame`/`render` 会做一次 webpack 打包并缓存到本机用户缓存目录（约 10～15 秒），后续渲染直接命中内容哈希缓存，秒级启动。
3. **纯文本 DeepSeek 会因为 `shot_gate` 返回图片报错吗？**
   不会。使用 `hosts/deepseek-agents/` 配置时已默认开启 `VIMO_MCP_INCLUDE_IMAGE=false`（或单次传 `includeImage: false`），`shot_gate` 只返回结构化纯文本 `textSummary` 和 `defects[]`。

---

## 开发与总门禁校验

```bash
npm run gen              # 扫描 packages/library 自动生成注册表、L0 目录与 vimo-env.d.ts
npm run build            # 编译 6 个 workspace 并重写 dist 相对路径以支持单包发布
node tools/check-all.mjs # 一键运行 7 项总门禁（注册表、依赖边界、tsc、78 项单测、脱敏、许可、npm pack）
```

## 开源许可

- `vimo-kit` 自有源码：**MIT License**（[LICENSE](./LICENSE)）。
- 第三方依赖与归属（含 **Remotion Free/Company License**、Apache-2.0、MIT 上游与 SIL OFL 1.1 字体）：详见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。
