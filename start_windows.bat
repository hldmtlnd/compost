@echo off
setlocal
cd /d "%~dp0"

where powershell.exe >nul 2>nul
if errorlevel 1 (
  echo Compost requiere Windows PowerShell, incluido en Windows 10 y 11.
  pause
  exit /b 1
)

powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup_and_start_windows.ps1"
set "COMPOST_EXIT=%ERRORLEVEL%"
if not "%COMPOST_EXIT%"=="0" (
  echo.
  echo Compost no pudo iniciarse. Puedes volver a intentarlo abriendo este archivo otra vez.
  pause
)
exit /b %COMPOST_EXIT%
