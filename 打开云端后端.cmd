@echo off
setlocal
title Makeup API - SSH
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0Open-Cloud.ps1"
if errorlevel 1 pause
