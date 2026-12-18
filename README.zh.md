# dsh-question-nav

<p align="center">
  <a href="https://github.com/AbelKeithsun/dsh-question-nav/blob/main/README.md">English</a> |
  <a href="https://github.com/AbelKeithsun/dsh-question-nav/blob/main/README.zh.md">简体中文</a>
</p>

[DeepSeek Harness (DSH) Web GUI][dsh] 的**会话内提问导航**插件：在对话栏**左侧**
内嵌一列竖排的圆点小按钮 —— 每个圆点对应一个用户提问。鼠标悬停圆点会把该圆点
连同其**上下各两个**圆点一起放大，并弹出**竖排的清晰问题卡片**显示对应提问的
**全文**与**发出时间**（点击任意卡片即可跳转）；点击圆点则把对话滚动跳到那一
提问的位置。

它是外部插件 bundle，**零运行时依赖** —— 浏览器半区（`lib/client.js`）把一切
外部化给 DSH 外壳，加载时只往 GUI 里加一个很小的 bundle。

包名：**`@luziyang2026/dsh-question-nav`**（[npm][npm] · [GitHub][github]）。

## 效果展示

![DSH Web GUI 完整截图：对话栏左侧内嵌提问导航圆点列，每个圆点对应一个用户提问](https://raw.githubusercontent.com/AbelKeithsun/dsh-question-nav/main/assets/screenshots/01-main.png)

插件设置页（导航条对齐 + 每次翻出数量）：

![插件设置页截图：导航条对齐与每次翻出数量两组分段选项](https://raw.githubusercontent.com/AbelKeithsun/dsh-question-nav/main/assets/screenshots/02-settings.png)

## 功能

- **左缘圆点迷你地图**：内嵌，**不占任何宽度**。导航条锚定边**可配置**——
  **设置 → 提问导航 → 导航条对齐**可在对话栏左/右缘之间切换。
- **限高 + 可滚动**：圆点列垂直居中，最多占用对话栏高度的 **60%**；会话提问
  更多时在带内上下滚动（滚轮在圆点上或圆点间隙上都能滚）。
- **一个圆点 = 一个含提问的 turn**（与轨迹视图的 Turn 编号严格对齐），
  圆点列上方有圆点数量。
- **完整历史、持久化、不展开渲染窗口**：插件的 host 半面注册
  `questionIndex` 会话投影——投影注册表折叠完整事件日志（只读，对话的
  分页窗口完全不被动），官方 projection-cache 跨重启持久化，新提问通过
  推送帧实时到达。
- **悬停（聚焦）**：圆点与其**上下各两个**圆点一起渐进放大（选中最大），
  选中点仅在被带边缘遮挡时才最小滚动到可视区（不强制居中，逐点浏览时
  点列保持不动）；导航条旁出现一列**竖排的 5 张清晰问题卡片**
  （portal 渲染，无原生 `title` 延迟）——窗口内每个圆点一张卡片，上下排布、
  **互不遮挡**，以选中点为中心垂直居中。每张卡片显示该轮提问**全文**（一轮
  多条提问时全部列出）与提问的**发出时间**（当天 `HH:MM`，跨天
  `MM-DD HH:MM`，跨年 `YYYY-MM-DD HH:MM`）。层级采用**两档聚焦**：
  **中心卡片是焦点**——全对比度文字、品牌色左 accent bar、浮起投影；上下
  四张是干净的**上下文卡**（同背景、更窄、行数更少），hover 时会亮起、
  明示它们同样可以点击。**点击任意卡片即跳转到对应提问**，与点击圆点
  效果一致。
- **点击**：跳转到该提问。每个圆点都带着所属轮的 `turn/start` seq，跳转时用
  `loadThrough` **一次定向加载**到该位置，而不是盲目逐页翻；新的点击会中止
  旧的跳转。一次加载失败时回退到 `loadOlder()` 增量翻页——绝不会一次性展开
  整个历史。
- **固定间距虚拟化**：60% 视口内的圆点（外加少量 overscan 与悬停放大窗口）
  才会挂载，500 个提问的会话也只保留几十个按钮；圆点固定 14px 间距、容器高度
  按完整列表撑开，滚动几何与 ▲/▼ 分页完全不变。
- **阅读位置跟随**：每帧只做一次 `elementsFromPoint` 命中测试（不再扫描所有
  已渲染行）来定位当前圆点；标记要离开可视带时，滚动的是**点列**（绝不滚动
  对话），且仅在指针不在导航条上时生效。
- **级联卡片视口收边**：每次悬停后测量 5 张卡的总高度并夹进视口，靠近顶部/
  底部的圆点不会把卡片顶出屏幕。
- **已加载窗口感知**：问题不在当前已加载聊天窗口内的圆点会变暗（点击会先
  翻历史），窗口内的圆点保持全对比度。
- **键盘与 ARIA**：圆点暴露 `aria-current` / `aria-busy`；级联卡片可获得焦点，
  `Enter` / `Space` 与点击等效。
- **数据体积约束**：`questionIndex` 投影不进入会话列表摘要
  （`wire.summary: false`），单条提问文本上限 4,000 字符——粘贴长文档也不会
  撑大每一行列表、checkpoint 或推送帧。
- **窄列策略**：对话栏宽度小于 700px 时整条隐藏，而不是压住对话内容和滚动条。
- **跟随对话正文**：圆点只属于「对话」视图——切到其它会话页签（**轨迹、记忆、
  待办、技能**等）时，圆点随对话正文一起隐藏，切回「对话」立即恢复；侧栏内嵌
  会话的正文不会被误当作主对话的正文。
- **内置导航切换**：第三组设置可直接隐藏 DSH 自带的右侧轮次导航（插件注入一条
  覆盖全部语言 `aria-label` 的全局 `display:none` 规则，选「显示」时移除），
  两条导航条不会重叠。
- **分页式溢出**：圆点太多超出 60% 限高时，原生滚动条被隐藏，点列上下会出现
  两个与圆点同风格的三角按钮——**队列上方 ▲、队列下方 ▼**——每次点击翻出
  下一页隐藏圆点，新翻出的圆点会带一个简短的逐个点弹入动画作为点击反馈。
  每页数量可在 **设置 → 提问导航 → 每次翻出数量** 中配置
  （3 / 5 / 8 / 10，默认 5）。三角按钮本身就是溢出提示——只有对应方向还有
  更多圆点时它才会出现（滚轮/触控板同样可滚）；**悬停绝不滚动点列**，
  浏览时点列保持不动。
- 圆点列空白区域**点穿**到对话内容，不会挡住聊天。

## 环境要求

- DeepSeek Harness Web GUI，支持 **DSH 0.2.x** 线（最低 `0.2.2-rc.5`）和
  **DSH 0.3.x** 线（最低 `0.3.0-rc.3`）。当前版本使用 `0.3.0-rc.3` SDK 包构建并
  通过类型检查。
- Node.js `^22.19.0` 或 `>= 24.0.0`。

## 最新版本

当前稳定版本是 **0.9.5**。它支持 DSH `0.3.0-rc.3` 及之后的 `0.3.x` 版本，同时
保持对 DSH 0.2.x 线的兼容。导航条严格跟随当前选中的「对话」正文：切换到轨迹、
记忆、待办、技能或其它会话视图时隐藏，切回「对话」后自动恢复。自定义设置页已
迁移到 DSH 当前的 `settings.section` API。客户端构建和类型检查使用当前 DSH 所需的
React 19。

## 选择哪个版本

同一个包名下发布**两条版本线**，请按你 GUI 所运行的 DSH 构建选择：

| npm dist-tag | 版本 | 适配的 DSH | 状态 |
|---|---|---|---|
| `latest` | `0.9.x` | DSH `0.2.x`（`0.2.2-rc.5`+）和 DSH `0.3.x`（`0.3.0-rc.3`+） | **稳定版** —— 当前构建 |
| `alpha` | `0.8.0-alpha.x` | `0.1.2-alpha.2` SDK 线 | 旧 Alpha 线 |
| —（锁版） | `0.7.8` | `0.1.1-rc.1` SDK 线 | 旧稳定线 |

- **绝大多数用户装 `latest`**：它同时支持当前 DSH 0.2.x 与 0.3.x，通过
  `uiConversation` 服务读取实时对话，并用 `session.loadThrough(turnSeq)` 一次加载到
  目标轮次。
- **仍在使用 DSH `0.1.1-rc.x`？** 锁 `0.7.8`；0.9.x 用到的 API 那条线没有。
- **在 `0.1.2-alpha.2` Alpha GUI 上？** 锁 `0.8.0-alpha.1`（`alpha` 标签）。
- **不确定自己是什么 DSH 构建？** 在 GUI 里或 `dsh --version` 看版本号。

## 安装

从 npm 装预构建包并加进 profile。**请使用与你的 DSH 构建匹配的 dist-tag**（见上）：

**当前线（DSH 0.2.x，大多数用户）：**

```sh
dsh plugin --profile web add @luziyang2026/dsh-question-nav        # latest → 0.9.x
```

旧构建请显式锁版：

```sh
dsh plugin --profile web add @luziyang2026/dsh-question-nav@0.7.8         # DSH 0.1.1-rc.x
dsh plugin --profile web add @luziyang2026/dsh-question-nav@0.8.0-alpha.1 # DSH 0.1.2-alpha.2
```

然后重启 DSH Web GUI 以加载新 bundle。

### 从源码构建 / 本地开发

本仓库是独立插件工程 —— 先构建，再作为可安装的 [bundle][bundle] 加进 profile：

```sh
pnpm install       # 安装 devDependencies（DSH SDK peers、tsdown、vitest）
pnpm build         # tsc 声明 + tsdown client bundle -> lib/
```

```sh
dsh plugin --profile web add ./dsh-question-nav
```

## 开发

```sh
pnpm typecheck     # tsc --noEmit
pnpm test          # vitest run
pnpm build         # 构建 host lib/index.js + client lib/client.js
```

## 构建方式

client 半区使用共享的 DSH client-bundle 预设（[`tsdown.client.ts`](tsdown.client.ts)，
vendored 到本项目内），产出
`window.__ModuleLoader__.load({ id, factory })` 闭包工厂产物，CSS Modules 内联，
externals 经加载器模块表解析。

## License

MIT。

[dsh]: https://github.com/deepseek-harness/deepseek-harness
[npm]: https://www.npmjs.com/package/@luziyang2026/dsh-question-nav
[github]: https://github.com/AbelKeithsun/dsh-question-nav
[bundle]: https://github.com/deepseek-harness/deepseek-harness
