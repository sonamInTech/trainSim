@echo off
rem Runs the game as a desktop app (Electron) that always uses the laptop's NVIDIA GPU.
pushd "%~dp0"
if not exist "node_modules\electron\dist\electron.exe" (
  echo Installing the desktop app runtime on first run...
  call npm.cmd install
  if errorlevel 1 (
    echo [ERROR] npm install failed.
    pause
    exit /b 1
  )
)
start "" "node_modules\electron\dist\electron.exe" .
