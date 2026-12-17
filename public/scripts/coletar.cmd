@echo off
rem NetManager - coleta deste computador (nao precisa de administrador).
rem Rode com duplo clique. Deixe este arquivo na mesma pasta de coleta-netmanager.ps1.
cd /d "%~dp0"
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0coleta-netmanager.ps1" %*
echo.
pause
