@echo off
cd /d "%~dp0"
where node >nul 2>&1 || (
  echo Node.js 24 is required. See README.md.
  pause
  exit /b 1
)
node scripts\review-server.ts --open
if errorlevel 1 pause
