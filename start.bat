@echo off
title GEO Monitor
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Node.js 20+ is required. Opening the download page...
  echo Please install Node.js LTS, then double-click this file again.
  start "" "https://nodejs.org/en/download"
  pause
  exit /b 1
)
echo Starting GEO Monitor... (first run may take 1-2 minutes to build)
echo.
node scripts\start.mjs
echo.
pause
