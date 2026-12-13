@echo off
setlocal
cd /d "%~dp0"
set PORT=18876
start "" "http://127.0.0.1:%PORT%/app"
node --experimental-transform-types backend/start.mjs
