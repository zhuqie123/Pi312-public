@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Please install Node.js 24 or newer & pause & exit /b 1)
if not exist node_modules\three (
 call npm ci --no-audit --no-fund --ignore-scripts
 if errorlevel 1 (pause & exit /b 1)
)
if not exist node_modules\ts-fsrs (
 call npm ci --no-audit --no-fund --ignore-scripts
 if errorlevel 1 (pause & exit /b 1)
)
node server.mjs
pause
