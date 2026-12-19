@echo off
rem ---------------------------------------------------------------------------
rem  Reality Lab - lanzador local (Windows)
rem  1) Comprueba Node.js  2) Instala dependencias la primera vez
rem  3) Compila la aplicacion  4) La sirve en http://localhost:4173 y abre el navegador
rem ---------------------------------------------------------------------------
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title Reality Lab

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  [Reality Lab] No se encontro Node.js.
  echo  Instala Node.js 20 o superior desde https://nodejs.org y vuelve a ejecutar este archivo.
  echo.
  pause
  exit /b 1
)

if not exist "node_modules\" (
  echo  [Reality Lab] Primera ejecucion: instalando dependencias ^(puede tardar un minuto^)...
  call npm install --no-fund --no-audit
  if errorlevel 1 goto :error
)

echo  [Reality Lab] Compilando...
call npm run build --silent
if errorlevel 1 goto :error

echo.
echo  [Reality Lab] Abriendo http://localhost:4173
echo  Cierra esta ventana ^(o pulsa Ctrl+C^) para detener el servidor local.
echo.
call npx vite preview --port 4173 --open
goto :eof

:error
echo.
echo  [Reality Lab] Algo fallo. Revisa los mensajes de arriba.
pause
exit /b 1
