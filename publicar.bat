@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"

echo ============================================
echo  Trama - Publicar (GitHub + AWS)
echo ============================================

echo.
echo [1/2] Subiendo cambios a GitHub...
git -c core.safecrlf=false add -A 2>nul
git diff --cached --quiet
if errorlevel 1 (
    git commit -q -m "Actualizacion %date% %time:~0,5%"
    if errorlevel 1 goto :error
) else (
    echo No hay cambios nuevos para commitear.
)
git push origin HEAD
if errorlevel 1 goto :error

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