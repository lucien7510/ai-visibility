# AI 可见度监测（GEO Monitor）· 单机版

面向 GEO（生成式引擎优化）场景的本地工具：维护品牌知识库与问题集基线，监测品牌 / 产品在豆包、DeepSeek、Kimi、通义千问、文心、智谱、ChatGPT、Gemini、Grok 等主流 AI 平台回答中的被提及与推荐情况，并基于知识库生成宣传文章。

- **单机运行**：一个 Next.js 服务 + 本地文件存储（`.data/`），不需要数据库、Redis 或任何外部服务（模型 API 除外）。
- **无登录、单工作区**：面向个人 / 单团队本地使用，**请勿直接暴露到公网**。
- **不含任何真实数据与 API Key**：知识库内容由使用者自行录入。

## 快速开始

唯一前提：安装 **Node.js 20 或更高版本**（[官网下载 LTS](https://nodejs.org/en/download)；macOS 也可 `brew install node@20`，Windows 可 `winget install OpenJS.NodeJS.LTS`）。装好后不需要再敲命令。

### 方式一：双击启动（推荐）

| 系统 | 双击这个文件 |
|---|---|
| Windows | `start.bat` |
| macOS | `start.command`（Linux 可在终端执行 `./start.command`） |

第一次启动会自动下载依赖并构建（约 1–2 分钟），之后每次几秒就能起来；脚本会自动选端口、仅监听 `127.0.0.1`，并**自动打开浏览器**进入 http://127.0.0.1:3110 。使用期间别关闭那个黑色 / 终端窗口，关掉即停止服务。

### 方式二：让 AI 助手帮你部署

把仓库地址交给 AI 编程助手（Claude Code、Cursor、WorkBuddy 等），说一句：

> 按仓库里的 AGENTS.md 帮我把这个项目部署到本地并启动

根目录的 [`AGENTS.md`](./AGENTS.md) 写明了确定性的部署步骤、验证命令与注意事项。

### 方式三：命令行

```bash
npm ci
npm run up
```

会自动完成：检查 Node 版本 → 安装依赖 → 首次（或代码有更新后）构建 → 选择可用端口（默认 3110，被占用自动顺延）→ 启动服务并打开浏览器。

## 支持的 AI 平台（可见度诊断）

默认内置 **15 个 AI 平台**，在「系统设置」里填写 API Key 即接入，诊断时会逐题询问全部已配置且启用的平台：

| 类别 | 平台 | 环境变量 | 联网搜索方式 | 默认模型 |
|---|---|---|---|---|
| 国内 | 豆包（火山方舟） | `ARK_API_KEY` | 方舟 `web_search`（豆包搜索） | `doubao-seed-2-1-pro-260915` |
| 国内 | DeepSeek | `DEEPSEEK_API_KEY` | `deepseek_web_search`（自研搜索） | `deepseek-flash` |
| 国内 | Kimi（月之暗面） | `MOONSHOT_API_KEY` | `$web_search` 官方工具（服务端检索） | `kimi-k2.6` |
| 国内 | 腾讯元宝（混元） | `HUNYUAN_API_KEY` | 搜索增强 `EnableEnhancement` | `hunyuan-turbos-latest` |
| 国内 | 通义千问 | `DASHSCOPE_API_KEY` | DashScope `enable_search`（夸克） | `qwen-plus` |
| 国内 | 文心一言 | `QIANFAN_API_KEY` | 千帆 `web_search`（百度搜索） | `ernie-5.1` |
| 国内 | 智谱清言（GLM） | `ZHIPU_API_KEY` | `web_search` 工具（自研聚合） | `glm-5.4` |
| 国内 | 讯飞星火 | `SPARK_API_KEY` | 无内置联网 | `generalv3.5` |
| 国内 | 阶跃星辰（跃问） | `STEPFUN_API_KEY` | 无内置联网 | `step-3.5-flash` |
| 国内 | MiniMax（海螺） | `MINIMAX_API_KEY` | 无内置联网 | `MiniMax-M4` |
| 国内 | 百川智能（百小应） | `BAICHUAN_API_KEY` | 无内置联网 | `Baichuan4-Turbo` |
| 国内 | 零一万物（万知） | `YI_API_KEY` | 无内置联网 | `yi-lightning` |
| 国外 | ChatGPT（OpenAI） | `OPENAI_API_KEY` | Responses API + `web_search` | `gpt-6.3-astra` |
| 国外 | Gemini（Google） | `GEMINI_API_KEY` | `generateContent` + `google_search` grounding | `gemini-4-hydrogen` |
| 国外 | Grok（xAI） | `XAI_API_KEY` | Responses API + `web_search`（Live Search） | `grok-4.7` |

说明：

- **多模型平台**：火山方舟、阿里云百炼、百度千帆支持同一把 Key 下挂载多个模型（如豆包 Pro / Lite、qwen-plus / max、文心 4.5 / 5.1），可在「系统设置」中追加或切换。
- **无内置联网的平台**（星火、阶跃、MiniMax、百川、零一万物）仅基于模型自身知识回答，采集结果不含实时搜索引用，可结合自身需求决定是否启用。
- 同一模型平台在「官方 API」与「方舟托管」同时配置时只保留一条生效通道，避免重复统计。
- 各平台默认模型仅作开箱示例，模型名可在「系统设置」里逐行修改，平台侧发布新模型后无需改代码。

## 配置模型 API Key

至少配置一个平台的 Key 才能采集 / 生成。两种方式任选：

1. **界面配置**：启动后进入「系统设置」逐个填写（保存在 `.data/db.json`）。
2. **项目 `.env` 文件**：复制 `.env.example` 为 `.env`（或 `.env.local`）填写。

支持的环境变量：`ARK_API_KEY`（豆包/火山方舟）、`DEEPSEEK_API_KEY`、`MOONSHOT_API_KEY`（Kimi）、`HUNYUAN_API_KEY`（腾讯元宝）、`DASHSCOPE_API_KEY`（通义千问）、`QIANFAN_API_KEY`（文心/千帆）、`ZHIPU_API_KEY`、`SPARK_API_KEY`（讯飞星火）、`STEPFUN_API_KEY`、`MINIMAX_API_KEY`、`BAICHUAN_API_KEY`、`YI_API_KEY`、`OPENAI_API_KEY`（ChatGPT）、`GEMINI_API_KEY`（Gemini）、`XAI_API_KEY`（Grok）。

> 平台 Key 只从项目根目录 `.env` / `.env.local` 与界面保存的值读取，**不读取终端或系统环境变量**（避免本机 `~/.zshrc` 里其他项目遗留的同名 Key 被误判为已配置）。项目 `.env` 优先于界面里填的值：此时界面上会标注「来自 .env」，修改 `.env` 后自动生效，无需重启。Key 请勿提交到版本库。
> 各平台的模型名 / 接入点 ID 可在「系统设置」里逐行修改（例如 OpenAI 侧代理或新模型发布后直接改模型名即可，无需改代码）。
>
> **火山方舟两类 Key 都支持**：普通方舟（按量付费）API Key 用 `https://ark.cn-beijing.volces.com/api/v3`（默认），Agent Plan（订阅套餐）专属 Key 用 `https://ark.cn-beijing.volces.com/api/plan/v3`，两者不能混用。界面保存配置时会自动识别 Key 类型并对齐 Base URL；用 `.env` 填写 `ARK_API_KEY` 时，调用若遇到 401 也会自动改用另一个官方地址重试一次。模型 ID 可自由填写任意已开通模型或接入点（`ep-xxxx`）；普通方舟 Key 需先在方舟控制台「开通管理」开通对应模型。
>
> **阿里云百炼 / 百度千帆只支持按量付费 Key**（编程订阅套餐官方禁止用于后端 / 自动化调用）：
> - **阿里云百炼**：填 `sk-` 开头的按量付费 DashScope API Key，Key 与地域、Base URL 必须配套（北京 `https://dashscope.aliyuncs.com/compatible-mode/v1`，新加坡 `https://dashscope-intl.aliyuncs.com/compatible-mode/v1`，各地域 Key 独立不通用；业务空间专属域名只接受该空间的 Key）。Coding Plan / Token Plan 的专属 Key（`sk-sp-` 开头）与专属地址（`coding.` / `token-plan.` 域名）仅限编程工具交互式使用，保存时会被拒绝，401 时也会给出对应提示。
> - **百度千帆**：填千帆新版 API Key（通常以 `bce-v3/ALTAK-…` 开头，直接 Bearer 传递）配 `https://qianfan.baidubce.com/v2`；旧版 AK/SK 换取的 `access_token` 只适用于旧接口，不能用于 v2。Coding Plan 的专属 Key（`sk-sp-` 开头）与专属地址 `…/v2/coding` 仅限编程工具交互式使用，保存时会被拒绝；疑似旧版 Key 保存时会提醒。

## 数据与备份

| 内容 | 位置 |
|---|---|
| 品牌知识库、产品、问题集、监测结果、设置 | `.data/db.json` |
| 上传的图片 / 画册 / 视频 | `.data/uploads/` |

- 备份 / 迁移：关闭服务后拷贝整个 `.data/` 目录即可；恢复时放回仓库根目录。
- `.data/` 与 `.env` 已被 `.gitignore` 忽略，不会被提交。

## 常用命令

| 命令 | 说明 |
|---|---|
| `npm run up` | 一键启动（自动安装 / 构建 / 选端口 / 打开浏览器） |
| `npm run dev` | 开发模式（热更新），默认 `http://127.0.0.1:3110` |
| `npm run build` | 生产构建 |
| `npm run start` | 以已构建产物启动，默认 `http://127.0.0.1:3110` |

可选环境变量：`PORT`（起始端口，默认 3110）、`HOST`（默认 `127.0.0.1`）、`NO_OPEN=1`（不自动打开浏览器）、`SKIP_BUILD=1`（跳过构建检查）。

## 安全说明

- 本项目**没有登录与权限体系**，任何能访问该地址的人都可以读写知识库、消耗已配置的 Key 额度。
- 默认只监听 `127.0.0.1`（仅本机）。如确需局域网访问，请自行在反向代理层加认证（如 Basic Auth / IP 白名单），不要直接把端口暴露到公网。
- 单机 JSON 文件存储适合单人使用；多人同时编辑可能互相覆盖。

## 目录结构

```
start.bat        Windows 双击启动
start.command    macOS 双击启动 / Linux 终端执行
scripts/         一键启动脚本 start.mjs
app/             页面与 API 路由（Next.js App Router）
components/      通用 UI 组件
lib/             业务逻辑：知识库、问题集、采集分析、竞品、文章生成、存储
public/          静态资源
.data/           运行时数据（本地生成，已忽略）
```

## 常见问题

- **双击后提示找不到 Node / 打不开页面**：先装 Node.js 20+（脚本会打开下载页），装完重新双击。
- **macOS 提示"无法打开，因为来自身份不明的开发者"**：右键 `start.command` → 打开；或终端执行 `xattr -d com.apple.quarantine start.command`。
- **端口被占用**：脚本会自动尝试 3110–3139 并打印实际地址；也可在终端用 `PORT=3200 npm run up`。
- **首次构建较慢**：约 1–2 分钟，之后代码未变会跳过构建直接启动。
- **视频上传**：单文件上限 200MB，存放在 `.data/uploads/`，注意磁盘空间。
- **同时开着开发模式**：`npm run up` 的生产构建放在 `.next-build/`，与 `npm run dev` 的 `.next/` 互不影响；若构建产物异常，删除 `.next-build/` 后重新双击即可。

## 许可证

[MIT](./LICENSE) © 2026 lucien7510 — 可自由使用、修改、商用与再分发，请保留版权与许可声明。

## 联系作者

- QQ：1280874235
- 邮箱：1280874235@qq.com
