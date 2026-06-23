@echo off
title Sheep Pedigree Manager Server
echo Starting Sheep Pedigree Manager Server...
echo.
cd /d "%~dp0"
node server.js
if errorlevel 1 (
    echo.
    echo Server exited with error code %errorlevel%
    pause
)
