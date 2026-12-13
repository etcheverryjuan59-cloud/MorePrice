@echo off
setlocal
set "mpShell=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\native\powershell\pwsh.exe"
if not exist "%mpShell%" set "mpShell=pwsh.exe"
"%mpShell%" -NoProfile -File "%~dp0backend\open-tuki-local.ps1"
if errorlevel 1 (
  pause
  exit /b 1
)
