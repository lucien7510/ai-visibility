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

## 配置模型 API Key

至少配置一个平台的 Key 才能采集 / 生成。两种方式任选：

1. **界面配置**：启动后进入「系统设置」逐个填写（保存在 `.data/db.json`）。
2. **环境变量**：复制 `.env.example` 为 `.env` 填写，或直接导出环境变量。

支持的环境变量：`ARK_API_KEY`（豆包/火山方舟）、`DEEPSEEK_API_KEY`、`MOONSHOT_API_KEY`（Kimi）、`HUNYUAN_API_KEY`（腾讯元宝）、`DASHSCOPE_API_KEY`（通义千问）、`QIANFAN_API_KEY`（文心/千帆）、`ZHIPU_API_KEY`、`SPARK_API_KEY`（讯飞星火）、`STEPFUN_API_KEY`、`MINIMAX_API_KEY`、`BAICHUAN_API_KEY`、`YI_API_KEY`、`OPENAI_API_KEY`（ChatGPT）、`GEMINI_API_KEY`（Gemini）、`XAI_API_KEY`（Grok）。

> 环境变量优先于界面里填的值；Key 请勿提交到版本库。
> 各平台的模型名 / 接入点 ID 可在「系统设置」里逐行修改（例如 OpenAI 侧代理或新模型发布后直接改模型名即可，无需改代码）。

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
