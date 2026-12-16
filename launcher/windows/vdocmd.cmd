@echo off
rem vdocmd - open a .vdocmd file rendered in the browser. Uses only Windows PowerShell 5.1 (no Node, no server).
rem Usage: vdocmd <file.vdocmd> [--browser brave^|chrome^|edge^|firefox^|<exe>] [--no-open] [--out <file.html>]
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0vdocmd.ps1" %*
exit /b %ERRORLEVEL%
