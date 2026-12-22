@echo off
title Holdout host
cd /d "%~dp0"
if not exist node_modules call npm install
call npm run host
pause
