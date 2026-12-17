@echo off
rem Double-click to stop Oriel. It only ever stops the copy that "Start Oriel" opened.
cd /d "%~dp0"
if not exist .oriel.pid (echo Oriel is not running. & goto done)
powershell -NoProfile -Command "$p=Get-CimInstance Win32_Process -Filter ('ProcessId='+(Get-Content .oriel.pid)); if($p -and $p.CommandLine -match 'server/index.js'){Stop-Process -Id $p.ProcessId -Force}"
del .oriel.pid
echo Oriel has stopped.
:done
if not "%1"=="quiet" timeout /t 3 >nul
