@echo off
title RAG Course Desktop Launcher
echo ========================================================
echo   Khoi dong he thong RAG Course Desktop...
echo ========================================================
echo.

echo [1/3] Khoi dong Backend FastAPI tai cong 8000...
start "RAG Course - Backend" /min cmd /k "cd /d %~dp0backend && .venv\Scripts\activate.bat && uvicorn app.main:app --host 127.0.0.1 --port 8000"

echo [2/3] Khoi dong Frontend Vite tai cong 5173...
start "RAG Course - Frontend" /min cmd /k "cd /d %~dp0frontend && pnpm run dev"

echo [3/3] Cho he thong ket noi trong 3 giay...
ping 127.0.0.1 -n 4 >nul

echo Mo cua so ung dung Desktop...
cd /d %~dp0frontend
set ELECTRON_RUN_AS_NODE=
set RAG_COURSE_DEV=1
start "" "%~dp0frontend\node_modules\electron\dist\electron.exe" "%~dp0frontend"

echo.
echo ========================================================
echo   Ung dung Desktop RAG Course da duoc bat thanh cong!
echo ========================================================
