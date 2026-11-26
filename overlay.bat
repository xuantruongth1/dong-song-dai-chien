@echo off
cd /d "%~dp0"
set "RIVER_CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%RIVER_CHROME%" set "RIVER_CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not exist "%RIVER_CHROME%" set "RIVER_CHROME=%LocalAppData%\Google\Chrome\Application\chrome.exe"
if exist "%RIVER_CHROME%" (
  start "" "%RIVER_CHROME%" --app="http://127.0.0.1:3969/?sound" --window-size=608,1080 --autoplay-policy=no-user-gesture-required --disable-background-timer-throttling --disable-renderer-backgrounding
) else (
  start "" "http://127.0.0.1:3969/?sound"
)
