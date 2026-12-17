@echo off
setlocal
cd /d "%~dp0"

python --version
if errorlevel 1 (
  echo No se encontro Python en PATH.
  echo Instala Python 3.10 o superior y vuelve a intentarlo.
  pause
  exit /b 1
)

echo.
echo Iniciando Compost en este equipo...
echo Para cerrar la aplicacion, cierra esta ventana.
echo.
python server.py
if errorlevel 1 (
  echo.
  echo Compost se cerro con un error.
  pause
)
endlocal
