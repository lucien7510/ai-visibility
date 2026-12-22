# AGENTS.md — 本地部署指引（给 AI 编程助手）

本文件用于让 AI 编程助手（Claude Code、Cursor、WorkBuddy 等）在用户本机**确定性地**完成部署并验收。请严格按步骤执行，不要改动业务逻辑。

## 目标

在本机启动「AI 可见度监测（GEO Monitor）」单机版服务，并验证 http://127.0.0.1:3110 可访问。

## 环境要求

- Node.js **>= 20**（唯一需要安装的运行时；无需数据库、Redis 或任何外部服务）
- 检查：`node -v`
- 如果缺失或版本过低，先安装再继续：
  - macOS：`brew install node@20`（或从 https://nodejs.org 下载 LTS）
  - Windows：`winget install OpenJS.NodeJS.LTS`
  - Linux：`curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash - && sudo apt-get install -y nodejs`

## 部署步骤（非交互，按顺序执行）

1. 进入仓库根目录（所有命令都在仓库根目录执行；`.data/` 数据目录以工作目录为基准）。
2. 安装依赖：`npm ci`（失败则改用 `npm install`）。
3. 准备环境文件：若 `.env` 不存在，执行 `cp .env.example .env`（Windows 用 `copy .env.example .env`）。
   - 没有 API Key 也能启动与浏览界面；采集/生成前需要至少一个平台的 Key。
   - 不要编造或写入假 Key；由用户自己在 `.env` 或界面「系统设置」（`/settings`）里填写。
4. 启动服务（**非交互**，不要自动打开浏览器，让它在后台常驻或使用后台任务）：
   ```bash
   NO_OPEN=1 npm run up
   ```
   脚本会自动：检查 Node → 安装缺失依赖 → 首次/变更后构建 → 选可用端口 → 仅监听 `127.0.0.1` 启动。
   - 默认端口 3110；若被占用会自动顺延到 3111、3112…
   - 以日志中 `[geo-monitor] 服务已就绪：<URL>` 的实际地址为准。
   - 如果是在后台任务或沙箱环境中运行，可用后台方式启动并读取日志。
5. 验证（必须都通过才算完成）：
   ```bash
   curl -fsS -o /dev/null -w "%{http_code}\n" http://127.0.0.1:3110/
   # 期望：200
   curl -fsS http://127.0.0.1:3110/api/state | head -c 200
   # 期望：返回一段 JSON（包含 brand / products 等字段）
   ```
   如果端口顺延了，把命令里的 3110 换成实际端口。

## 备选：图形化启动脚本（给人类用户）

仓库根目录的 `start.bat`（Windows）与 `start.command`（macOS，已带可执行位）双击后等价于执行本文件的步骤。AI 自己部署时无需调用它们，按上面的步骤在后台运行 `npm run up` 即可。

## 约束与注意

- **不要修改业务代码**；除启动配置（`scripts/start.mjs`、`package.json` 的 scripts/engines）外无需改动任何文件。
- **不要提交、推送或删除** `.data/` 与 `.env`；如果 `.data/db.json` 已存在，不要清空它（可能是用户已有数据）。
- 保持只监听 `127.0.0.1`（仅本机）；本项目**无登录鉴权**，不要将端口暴露到公网。
- 不要擅自填写模型 API Key，也不要修改端口以外的网络配置。
- 常见问题：
  - `EADDRINUSE`：脚本会自动换端口；手动可用 `PORT=3200 NO_OPEN=1 npm run up`。
  - `npm run up` 构建失败：先确认 Node >= 20，删掉 `.next-build/` 后重试；`npm run build` 失败则删掉 `.next/` 后重试。
  - 页面 200 但 API 报错：检查 `.data/` 是否可写（需在仓库根目录启动）。

## 启动后的引导（告知用户）

1. 打开 `http://127.0.0.1:3110`。
2. 到「系统设置」填写至少一个模型平台的 API Key。
3. 到「品牌档案」录入品牌信息，再到「知识库 / 问题集」维护内容。
4. 数据都在仓库根目录 `.data/`，备份直接拷贝该目录。
