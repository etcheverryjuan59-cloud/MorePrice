@echo off
setlocal
set "mpShell=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\native\powershell\pwsh.exe"
if not exist "%mpShell%" set "mpShell=pwsh.exe"
"%mpShell%" -NoProfile -File "%~dp0demo-local.ps1" -SegundoPlano
if errorlevel 1 (
  pause
  exit /b 1
)
start "" "http://127.0.0.1:8795/app"
choice /C SN /N /M "Copiar la clave de la cuenta de administracion de prueba al portapapeles? [S/N] "
if errorlevel 2 exit /b 0
"%mpShell%" -NoProfile -File "%~dp0demo-local.ps1" -Cuenta admin
pause
