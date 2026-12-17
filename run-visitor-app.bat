@echo off
title Viman visitor app
cd /d "%~dp0"

echo Starting the database...
start "Viman database" cmd /k "docker compose up -d"

echo Starting the API on port 4000...
start "Viman API" cmd /k "npm run dev:api"

echo.
echo Starting the visitor app. When it says it is being served, open:
echo     http://localhost:8080
echo.
cd apps\flutter
flutter run -d web-server --web-hostname localhost --web-port 8080
pause
