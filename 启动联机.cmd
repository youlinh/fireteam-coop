@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 20 or newer to host a LAN room, or open index.html for solo play.
  pause
  exit /b 1
)
node.exe "scripts\launch.mjs"
if errorlevel 1 pause
