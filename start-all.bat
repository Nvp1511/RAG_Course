@echo off
title RAG Course Launcher
echo ========================================================
echo   Khoi dong he thong RAG Course (Backend + Desktop App)
echo ========================================================
echo.

echo [1/3] Dang khoi dong Backend FastAPI tai cong 8000...
start "RAG Course - Backend FastAPI" /min cmd /k "cd /d %~dp0backend && .venv\Scripts\activate.bat && uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload"

ping 127.0.0.1 -n 3 >nul

echo [2/3] Dang khoi dong Frontend React tai cong 5173...
start "RAG Course - Frontend React" /min cmd /k "cd /d %~dp0frontend && pnpm run dev"

ping 127.0.0.1 -n 3 >nul

echo [3/3] Dang mo cua so ung dung Desktop...
cd /d %~dp0frontend
set ELECTRON_RUN_AS_NODE=
set RAG_COURSE_DEV=1
start "" "%~dp0frontend\node_modules\electron\dist\electron.exe" "%~dp0frontend"

echo.
echo ========================================================
echo   Backend:  http://127.0.0.1:8000 (Swagger: /docs)
echo   Frontend: http://127.0.0.1:5173
echo   Desktop:  Cua so ung dung da duoc mo!
echo ========================================================
