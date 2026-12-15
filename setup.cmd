@echo off
setlocal
cd /d "%~dp0" || exit /b 1
python -c "import sys; sys.exit(sys.version_info < (3,10))" || goto :fail
where npm.cmd >nul 2>nul || goto :fail
if not exist ".venv\Scripts\python.exe" python -m venv .venv
if errorlevel 1 goto :fail
".venv\Scripts\python.exe" -m pip install -r requirements.txt || goto :fail
pushd web_app || goto :fail
call npm.cmd ci
if errorlevel 1 goto :fail
popd
echo Setup complete. Open run_web.cmd to start BidMotive.
pause
exit /b 0
:fail
echo Setup failed. Check the error above and verify Python 3.10+ and Node.js LTS are on PATH.
pause
exit /b 1
