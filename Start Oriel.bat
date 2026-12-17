@echo off
rem Double-click to start Oriel and open it in your browser.
cd /d "%~dp0"
where node >nul 2>nul || (echo Please install Node.js 20.19 or newer from https://nodejs.org & pause & exit /b 1)
if not exist client\dist\index.html (echo First start: installing. This takes a few minutes. & call npm install || (pause & exit /b 1))
if not exist node_modules (echo Installing... & call npm install --omit=dev || (pause & exit /b 1))
if not exist client\dist\index.html (echo Preparing the app... & call npm run build || (pause & exit /b 1))
powershell -NoProfile -Command "try{Invoke-WebRequest http://localhost:5000/api/health -UseBasicParsing -TimeoutSec 2|Out-Null;exit 0}catch{exit 1}" && goto open
powershell -NoProfile -Command "(Start-Process node -ArgumentList 'server/index.js' -WindowStyle Hidden -PassThru).Id | Set-Content .oriel.pid"
powershell -NoProfile -Command "for($i=0;$i -lt 40;$i++){try{Invoke-WebRequest http://localhost:5000/api/health -UseBasicParsing|Out-Null;exit 0}catch{Start-Sleep -Milliseconds 250}};exit 1" || (echo Oriel could not start. Port 5000 may be in use by another program. & pause & exit /b 1)
:open
if not "%1"=="quiet" start "" http://localhost:5000
echo Oriel is running at http://localhost:5000
echo Double-click "Stop Oriel.bat" to stop it.
if not "%1"=="quiet" timeout /t 5 >nul
