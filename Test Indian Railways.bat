@echo off
pushd "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js is required to test Indian Railways Simulator.
  pause
  exit /b 1
)
if not exist "node_modules" (
  echo Installing dependencies on first run...
  call npm.cmd install
  if errorlevel 1 (
    echo [ERROR] npm install failed.
    pause
    exit /b 1
  )
)
echo Running India Rail Network & Corridor Verification Tests...
node scripts\test-network.mjs
if errorlevel 1 (
  echo.
  echo [FAIL] Verification failed.
  pause
  exit /b 1
)
echo.
echo [PASS] All India Rail Network checks passed!
pause
