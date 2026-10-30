@echo off
title RAG Course Launcher
echo ========================================================
echo   Khoi dong he thong RAG Course (Backend + Frontend)
echo ========================================================
echo.

echo [1/2] Dang khoi dong Backend FastAPI tai cong 8000...
start "RAG Course - Backend FastAPI" cmd /k "cd /d %~dp0backend && .venv\Scripts\activate.bat && uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload"

timeout /t 3 >nul

echo [2/2] Dang khoi dong Frontend React (Vite) tai cong 5173...
start "RAG Course - Frontend React" cmd /k "cd /d %~dp0frontend && pnpm run dev"

echo.
echo ========================================================
echo   Backend:  http://127.0.0.1:8000 (Swagger: /docs)
echo   Frontend: http://127.0.0.1:5173
echo ========================================================
