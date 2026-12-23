@echo off
rem One-click upload of this game folder to GitHub: https://github.com/sonamInTech/trainSim
setlocal
pushd "%~dp0"
set REPO=https://github.com/sonamInTech/trainSim.git

where git >nul 2>nul
if errorlevel 1 (
  echo Git is not installed. Opening the download page: install it with the default options, then run this file again.
  start "" https://git-scm.com/download/win
  pause
  exit /b 1
)

if not exist ".git" (
  git init -b main
)
git config user.name >nul 2>nul || git config user.name "Sonam Kumari"
git config user.email >nul 2>nul || git config user.email "sonamInTech@users.noreply.github.com"
git remote get-url origin >nul 2>nul && git remote set-url origin %REPO% || git remote add origin %REPO%

echo.
echo Adding files (node_modules, release, sites and build output are skipped by .gitignore)...
git add -A
git commit -m "Indian Railways: The Ultimate Journey - full game" || echo (nothing new to commit)

echo.
echo Merging anything already on GitHub (for example a README made when the repo was created)...
git fetch origin
git rev-parse --verify origin/main >nul 2>nul && git pull origin main --allow-unrelated-histories --no-rebase --no-edit -X ours

echo.
echo Uploading. If a GitHub sign-in window opens, sign in as sonamInTech.
git push -u origin main
if errorlevel 1 (
  echo.
  echo [ERROR] The upload failed. Copy the messages above and send them to Claude.
) else (
  echo.
  echo Done: https://github.com/sonamInTech/trainSim
)
pause
