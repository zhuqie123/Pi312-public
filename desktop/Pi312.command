#!/bin/bash
set -e
cd "$(dirname "$0")/Pi312.app/Contents/Resources/core"
export PI312_HOME="${PI312_HOME:-$HOME/Library/Application Support/Pi312}"
echo "研pi 已启动。请保留窗口，按 Ctrl+C 退出。"
exec ../../MacOS/node --use-env-proxy server.mjs
