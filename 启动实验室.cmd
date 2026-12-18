@echo off
setlocal
chcp 65001 >nul
title JellyTank
set "LAB_NODE=%ProgramFiles%\nodejs\node.exe"
if not exist "%LAB_NODE%" (
  where.exe /q node.exe
  if errorlevel 1 (
    echo JellyTank requires Node.js 18 or newer.
    pause
    exit /b 1
  )
  set "LAB_NODE=node.exe"
)
"%LAB_NODE%" "%~dp0server.mjs" %*
if errorlevel 1 pause
endlocal
