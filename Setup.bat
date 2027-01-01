@echo off
setlocal
title Holdout setup
echo.
echo   Holdout setup. Windows may ask for permission while installing: say Yes.
echo.

set "PATH=%PATH%;%ProgramFiles%\nodejs;%ProgramFiles%\Git\cmd;%ProgramFiles%\cloudflared;%LOCALAPPDATA%\Microsoft\WinGet\Links"
set "PATH=%PATH%;%ProgramFiles(x86)%\cloudflared"

rem Node 24 or newer runs the server's TypeScript directly.
call :have_node && goto node_ok
call :get OpenJS.NodeJS.LTS "Node.js"
call :have_node && goto node_ok
echo Node.js 24 or newer is still missing. Install it from https://nodejs.org and run this again.
goto fail
:node_ok

where git >nul 2>nul && goto git_ok
call :get Git.Git "Git"
:git_ok

where cloudflared >nul 2>nul && goto tunnel_ok
call :get Cloudflare.cloudflared "cloudflared, for the friends link"
:tunnel_ok

rem Use the folder this file is in if it is the game, otherwise download the game.
cd /d "%~dp0"
if exist "server\main.ts" goto have_game
where git >nul 2>nul || goto no_git
cd /d "%USERPROFILE%"
if exist "holdout\server\main.ts" goto update
echo Downloading the game to %USERPROFILE%\holdout
echo Sign in to GitHub if a window asks: the game is private.
git clone https://github.com/birkleys-new-world/holdout.git holdout || goto no_clone
cd holdout
goto have_game
:update
cd holdout
echo Updating the game...
git pull --ff-only || echo Could not update, using the copy you have.
:have_game

echo.
echo Installing game files...
call npm install --no-fund --no-audit || goto no_deps

echo.
echo Starting. Your browser opens by itself. Send friends the join link from the lobby.
echo Keep this window open while you play.
echo.
call npm run host
pause
exit /b

:have_node
node -e "process.exit(Number(process.versions.node.split('.')[0])>=24?0:1)" >nul 2>nul
exit /b %errorlevel%

:get
where winget >nul 2>nul || goto no_winget
echo Installing %~2...
winget install --exact --id %~1 --accept-source-agreements --accept-package-agreements
exit /b 0
:no_winget
echo Cannot install %~2: winget is missing. Get "App Installer" from the Microsoft Store.
exit /b 1

:no_git
echo Git is missing. Install it from https://git-scm.com and run this again.
goto fail
:no_clone
echo Download failed. Check that your GitHub account can open birkleys-new-world/holdout.
goto fail
:no_deps
echo Installing the game files failed. Send Devon a screenshot of this window.
:fail
pause
exit /b 1
