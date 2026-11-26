@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Can cai Node.js 20 tro len de chay game.
  pause
  exit /b 1
)
if not exist node_modules\ws (
  where pnpm >nul 2>nul
  if errorlevel 1 (
    call npm install --ignore-scripts
  ) else (
    call pnpm install --frozen-lockfile --ignore-scripts
  )
  if errorlevel 1 (
    echo Chua cai duoc thu vien. Kiem tra mang roi thu lai.
    pause
    exit /b 1
  )
)
echo DONG SONG DAI CHIEN - GIU CUA SO NAY KHI CHOI
start "" "http://127.0.0.1:3969/control"
node src\server.js
pause
