@echo off
rem uninstall.cmd - undo install.cmd (removes the .vdocmd association and the PATH entry if install added one).
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0uninstall.ps1"
exit /b %ERRORLEVEL%
