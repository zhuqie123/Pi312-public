#!/bin/bash
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
node -e 'process.exit(+ (Number(process.versions.node.split(".")[0])<24))' || { echo "请安装 Node.js 24 或更高版本"; read -r; exit 1; }
if [ ! -d node_modules/ts-fsrs ] || [ ! -d node_modules/three ]; then
 npm ci --no-audit --no-fund --ignore-scripts || { echo "依赖安装失败，请检查网络"; read -r; exit 1; }
fi
node server.mjs
