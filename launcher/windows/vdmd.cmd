@echo off
rem vdmd - open a .vdmd file rendered in the browser. Uses only Windows PowerShell 5.1 (no Node, no server).
rem Usage: vdmd <file.vdmd> [--browser brave^|chrome^|edge^|firefox^|<exe>] [--no-open] [--out <file.html>]
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0vdmd.ps1" %*
exit /b %ERRORLEVEL%
