@echo off
setlocal
cd /d "%~dp0" || exit /b 1
title Ryadom - HTTPS
node scripts\tunnel.js
if errorlevel 1 pause
