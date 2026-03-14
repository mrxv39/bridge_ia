@echo off
setlocal EnableExtensions

cd /d "%~dp0"

echo ==========================================
echo   BRIDGE IA - STARTER
echo ==========================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js no esta instalado o no esta en PATH.
    echo Instala Node.js y vuelve a ejecutar este archivo.
    pause
    exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
    echo [ERROR] npm no esta disponible en PATH.
    echo Reinstala Node.js o corrige el PATH.
    pause
    exit /b 1
)

where cargo >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Rust/Cargo no esta instalado o no esta en PATH.
    echo Instala Rust con rustup y vuelve a ejecutar este archivo.
    pause
    exit /b 1
)

if not exist "package.json" (
    echo [ERROR] No se encontro package.json en la raiz del proyecto.
    echo Carpeta actual: %cd%
    pause
    exit /b 1
)

if not exist "src-tauri\tauri.conf.json" (
    if not exist "src-tauri\tauri.conf.json5" (
        echo [ERROR] No se encontro la configuracion de Tauri en src-tauri.
        pause
        exit /b 1
    )
)

if not exist "node_modules" (
    echo [INFO] node_modules no existe. Instalando dependencias...
    call npm install
    if errorlevel 1 (
        echo [ERROR] Fallo npm install.
        pause
        exit /b 1
    )
) else (
    echo [OK] Dependencias JS detectadas.
)

echo.
echo [INFO] Iniciando app Tauri...
echo.

call npm run tauri dev
set EXITCODE=%ERRORLEVEL%

echo.
if not "%EXITCODE%"=="0" (
    echo [ERROR] La app termino con codigo %EXITCODE%.
) else (
    echo [OK] La app se cerro correctamente.
)

pause
exit /b %EXITCODE%
