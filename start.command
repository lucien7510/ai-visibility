#!/bin/bash
# 双击启动（macOS）/ 终端执行（Linux）：自动安装依赖、构建、选端口并打开浏览器
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "需要 Node.js 20 或更高版本，正在打开下载页……"
  echo "请安装 Node.js LTS 后再次双击本文件。"
  (command -v open >/dev/null && open "https://nodejs.org/en/download") || (command -v xdg-open >/dev/null && xdg-open "https://nodejs.org/en/download")
  echo
  read -n 1 -s -r -p "按任意键关闭窗口……"
  exit 1
fi
echo "正在启动 GEO Monitor……（首次运行需要构建，约 1–2 分钟）"
echo
node scripts/start.mjs
echo
read -n 1 -s -r -p "按任意键关闭窗口……"
