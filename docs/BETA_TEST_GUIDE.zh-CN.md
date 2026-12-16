# `vimo-kit` 内测验收手册（给试用同学）

感谢帮忙内测！这份手册专门用来检验 **`vimo-kit` 对真实新用户到底好不好装、好不好用、成片观感过不过关**。

全程**不需要 Python、不需要手动装 ffmpeg、不需要买任何 API Key**，预计耗时 **15～25 分钟**。遇到任何卡壳、报错、看不懂的地方，请**原样记录下来**——这些就是最有价值的反馈！

---

## 0. 准备工作（约 3 分钟）

1. 确认本机有 **Node.js >= 22**：
   ```bash
   node -v
   ```
   （如果低于 v22，请先安装 Node.js 22+ LTS）
2. 进入拿到手的 `vimo-kit` 文件夹，安装依赖并构建：
   ```bash
   cd vimo-kit
   npm install
   npm run build
   ```
3. 跑一次环境体检：
   ```bash
   npx vimo doctor
   ```
   - **预期**：显示 `7/7 checks ok`（Node、内置 ffmpeg/ffprobe、Remotion、浏览器环境等全部正常）。
   - **可选**：如果想看更精致的中英统一字体，可以跑一次 `npx vimo fonts install`（不跑也会自动用系统字体，不影响测试）。

---

## 1. 五项必测验收任务

### 验收 1：零 API Key 跑通自带双语示例（检验开箱即用）

把示例复制到单独的测试目录，避免改乱源码：

```bash
# Windows PowerShell：
Copy-Item -Recurse examples/quickstart-explainer ./beta-test-run
# macOS / Linux：
# cp -r examples/quickstart-explainer ./beta-test-run

npx vimo voice    ./beta-test-run/project.json
npx vimo timeline ./beta-test-run/project.json
npx vimo check    ./beta-test-run/project.json
npx vimo gate     ./beta-test-run/project.json --shot S01
npx vimo render   ./beta-test-run/project.json
npx vimo assemble ./beta-test-run/project.json
```

**请检查**：
- [ ] 全程命令是否顺利跑完，没有让人看不懂的报错？
- [ ] 打开 `./beta-test-run/out/final.mp4` 播放：画面是否清晰、动画是否流畅、中英文字幕是否正常显示且没被裁切、是否能听到合成音效？
- [ ] 打开 `./beta-test-run/out/gate/S01/contact-sheet.png`：6×6 拼图是否直观？命令行同时打印的纯文本 `textSummary` 是否容易读懂？

---

### 验收 2：一键换画风 + 切 9:16 竖屏（检验素材库可用度）

1. 先浏览一下有哪些画风：
   ```bash
   npx vimo catalog styles
   ```
2. 打开 `./beta-test-run/project.json`：
   - 把 `"aspect": "16:9"` 改成 `"aspect": "9:16"`（同时把下面 4 个 `shots` 里的 `"aspect": "16:9"` 也都改成 `"9:16"`）；
   - 把画风 `styleId` 随便换成你感兴趣的，比如 `ukiyo-woodblock`（浮世木版）、`noir-manga`（黑白漫画）、`crayon-storybook`（蜡笔绘本）或 `terminal`（终端）。
3. 渲染单帧或整条片子看看效果：
   ```bash
   npx vimo frame ./beta-test-run/project.json --shot S01 --at 2.5 --out ./beta-test-run/out/S01-vertical.png
   npx vimo gate  ./beta-test-run/project.json --shot S01
   ```

**请检查**：
- [ ] 切换画风后视觉变化是否明显、有辨识度？
- [ ] 切到 `9:16` 竖屏后，标题、数字、字幕是否自动适配，没有明显重叠或出界？
- [ ] 打开 `./beta-test-run/out/S01-vertical.png` 看看实际画质，给你主观打几分（1～5 分）？

---

### 验收 3：接进你平时用的 AI 编程助手，自然语言做一条新片（核心体验！）

这是 `vimo-kit` 最核心的场景。因为还没发 npm 公网，本地测试请用下面的**本机路径配置**接入你正在用的任意一款 AI 助手：

#### 方式 A：Claude Code / Cline / Roo Code / OpenCode / Antigravity（MCP 接入）
在你的 AI 助手 MCP 配置文件里加入（把 `<VIMO_KIT_DIR>` 换成你本机 `vimo-kit` 的完整绝对路径，Windows 注意 JSON 里反斜杠写成 `\\` 或 `/`）：

```json
{
  "mcpServers": {
    "vimo-kit": {
      "command": "node",
      "args": ["<VIMO_KIT_DIR>/packages/cli/dist/index.js", "mcp"],
      "env": {
        "VIMO_MCP_INCLUDE_IMAGE": "true"
      }
    }
  }
}
```

> 如果你的 AI 助手接的是 **纯文本 DeepSeek**（不支持图片输入），请把 `"VIMO_MCP_INCLUDE_IMAGE"` 改成 `"false"`，这样 `shot_gate` 只返回纯文本缺陷清单，不会触发模型接口报错。

同时把 `hosts/skill/vimo-director/SKILL.md` 的路径告诉你的助手（或复制到对应平台的 `skills/` 目录）。

#### 方式 B：不想折腾 MCP？直接走 CLI！
只要让你的 AI 助手在当前项目目录打开终端，它可以直接读 `AGENTS.md` 和 `hosts/skill/vimo-director/SKILL.md` 并调用 `npx vimo ...` 命令完成全流程。

#### 把下面这段 Prompt 直接发给你的 AI 助手：
> 请使用 `vimo-kit`（先阅读 `hosts/skill/vimo-director/SKILL.md`，不要翻看 `packages/library/src/` 源码），在 `./my-first-video` 里帮我做一条约 20 秒的 16:9 中文科普视频，主题是《为什么咖啡能提神》。要求：
> 1. 用 `catalog` 挑一套适合的画风和 3～4 个不同的镜头动画；
> 2. 写好 `project.json` 并跑完 `voice`、`timeline`、`check`、`gate`；
> 3. 如果 `gate` 发现任何版式/对比度缺陷，自己修复直到通过；
> 4. 渲染并总装出 `./my-first-video/out/final.mp4`。

**请检查**：
- [ ] AI 助手是否能自己看懂工具和 Skill，顺利完成全流程而不用你手把手教？
- [ ] AI 助手有没有乖乖用 `catalog` / `describe`（而不是乱翻源码浪费大量上下文）？
- [ ] 最终生成的 `./my-first-video/out/final.mp4` 你愿不愿意发朋友圈 / B 站 / 小红书？哪里还不够满意？

---

### 验收 4：安全沙箱与错误提示抽查（检验会不会乱报错或乱跑代码）

新建一个故意写坏的镜头 `./beta-test-run/bad-shot.tsx`：

```tsx
export default function BadShot() {
  const now = Date.now();
  fetch("https://example.com/leak");
  return <div>{now}</div>;
}
```

运行检查：

```bash
npx vimo check ./beta-test-run/bad-shot.tsx
```

**请检查**：
- [ ] 命令是否明确拒绝（退出码非 0），并且清晰指出禁止 `Date.now` 和 `fetch`？
- [ ] 错误提示是否够直观，你能一眼知道该怎么改吗？

---

### 验收 5（可选进阶）：自带音频 / 配图体验

如果你手头刚好有一段配音（`.mp3` 或 `.wav`）或一张图（`.png`/`.jpg`）：
- 把配音放到 `./beta-test-run/my-audio/S01.mp3`，在 `project.json` 把 `ttsProvider` 改成 `{ "provider": "byo", "audioDir": "my-audio" }`，重跑 `voice` → `timeline` → `render` → `assemble`，看字幕切句是否跟语音停顿贴合；
- 跑 `npx vimo image import ./你的图片.png hero --project-root ./beta-test-run`，看图片导入体验是否顺手。

---

## 2. 验收反馈表（测完直接填好发回即可）

> 可以直接复制下面这段，填完发回给我：

```markdown
### vimo-kit 内测反馈

- **测试环境**：系统（Win / macOS / Linux）+ Node 版本 + 使用的 AI 助手（Claude Code / Antigravity / Cline / Cursor / 其他）
- **1. 安装与体检顺畅度（1～5 分）**：___ 分｜卡壳点：
- **2. 示例成片观感（1～5 分）**：___ 分｜画质/动画/字幕/音效评价：
- **3. 换画风与竖屏体验（1～5 分）**：___ 分｜试了哪几套画风，哪套最好看/最拉胯：
- **4. AI 助手托管做片体验（1～5 分）**：___ 分｜AI 有没有走弯路、卡死、或者做出来的片子好不好看：
- **5. 文档与命令易懂程度（1～5 分）**：___ 分｜哪一步看说明没看懂：
- **遇到过的报错原文（如有）**：
- **最希望优先改好的 Top 3 问题**：
  1.
  2.
  3.
- **总体结论**：[ ] 可以直接开源发一版  [ ] 改完上述小问题就能发  [ ] 还差得远，建议大改
```
