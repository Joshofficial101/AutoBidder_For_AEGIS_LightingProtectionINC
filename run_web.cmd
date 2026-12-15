@echo off
setlocal
REM --- BidMotive Web Launcher (FastAPI + React/Vite) ---

set "ROOT_DIR=%~dp0"
pushd "%ROOT_DIR%"

if not exist "web_app\package.json" (
    echo ERROR: Could not find web_app\package.json.
    goto :fail
)

if not exist ".venv\Scripts\python.exe" (
    echo ERROR: Python environment not found. Run setup.cmd first.
    goto :fail
)

if not exist "C:\Program Files\nodejs\npm.cmd" (
    echo ERROR: Node.js is required. Install Node.js LTS, then run npm install in web_app.
    goto :fail
)

set "PATH=C:\Program Files\nodejs;%PATH%"
set "LIGHTNINGBID_LOG_DIR=%ROOT_DIR%logs"
set "BIDMOTIVE_CHROME_EXE="

REM Prefer Chrome when opening the local web app.
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" (
    set "BIDMOTIVE_CHROME_EXE=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
)
if "%BIDMOTIVE_CHROME_EXE%"=="" if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" (
    set "BIDMOTIVE_CHROME_EXE=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
)
if "%BIDMOTIVE_CHROME_EXE%"=="" if exist "%LocalAppData%\Google\Chrome\Application\chrome.exe" (
    set "BIDMOTIVE_CHROME_EXE=%LocalAppData%\Google\Chrome\Application\chrome.exe"
)

REM Stop an existing local API process so the fresh web session owns port 8765.
for /f "tokens=5" %%P in ('netstat -ano ^| findstr /R /C:":8765 .*LISTENING"') do (
    if not "%%P"=="0" taskkill /PID %%P /F >nul 2>&1
)

echo Starting BidMotive API at http://127.0.0.1:8765 ...
start "BidMotive API" /min "%ROOT_DIR%.venv\Scripts\python.exe" "%ROOT_DIR%api_local\run_api.py"

if not "%BIDMOTIVE_CHROME_EXE%"=="" (
    echo Chrome will open BidMotive at http://127.0.0.1:5173 ...
    start "BidMotive Browser" /b powershell.exe -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 2; Start-Process -FilePath $env:BIDMOTIVE_CHROME_EXE -ArgumentList '--new-tab','http://127.0.0.1:5173/'"
) else (
    echo Chrome was not found. Open http://127.0.0.1:5173 in your preferred browser.
)

pushd "web_app"
echo Starting BidMotive web app at http://127.0.0.1:5173 ...
call npm run dev
set "APP_EXIT=%ERRORLEVEL%"
popd

popd
endlocal
exit /b %APP_EXIT%

:fail
popd
endlocal
pause
exit /b 1
