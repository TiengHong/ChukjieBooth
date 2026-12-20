@echo off
cd /d "%~dp0server"
if not exist node_modules\ws call npm.cmd install
node src\main.js
pause
