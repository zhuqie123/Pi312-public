@echo off
setlocal
cd /d "%~dp0core"
set "PI312_HOME=%LOCALAPPDATA%\Pi312"
set "PORT=0"
set "NO_OPEN="
title Pi312 - Keep this window open. Press Ctrl+C to quit.
echo Starting Pi312. Keep this window open. Use Ctrl+C to stop.
"..\node.exe" server.mjs
if errorlevel 1 pause
