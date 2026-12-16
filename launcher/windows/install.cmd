@echo off
rem install.cmd - make double-clicking a .vdocmd file open it rendered in your browser.
rem Per user only (HKCU), no admin. Optional: install.cmd --path  also adds this folder to your user PATH.
set "ARGS="
if /i "%~1"=="--path" set "ARGS=-AddToPath"
if /i "%~1"=="/path" set "ARGS=-AddToPath"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1" %ARGS%
exit /b %ERRORLEVEL%
