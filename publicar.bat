@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"

echo ============================================
echo  Trama - Publicar (GitHub + AWS)
echo ============================================

REM --- 1. GitHub ---
echo.
echo [1/2] Subiendo cambios a GitHub...
git add -A
git diff --cached --quiet
if errorlevel 1 (
    for /f "tokens=*" %%t in ('powershell -NoProfile -Command "Get-Date -Format ''yyyy-MM-dd HH:mm''"') do set FECHA=%%t
    git commit -m "Actualizacion %FECHA%"
    if errorlevel 1 goto :error
) else (
    echo No hay cambios nuevos para commitear.
)
git push origin HEAD
if errorlevel 1 goto :error

REM --- 2. AWS ---
echo.
echo [2/2] Desplegando en AWS (us-east-2)...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0deploy.ps1" -Si
if errorlevel 1 goto :error

echo.
echo ============================================
echo  Listo: GitHub y AWS actualizados.
echo ============================================
pause
exit /b 0

:error
echo.
echo ============================================
echo  ERROR: el proceso se detuvo. Revisa el mensaje de arriba.
echo ============================================
pause
exit /b 1
