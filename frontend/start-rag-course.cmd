@echo off
set "rag_app=%~dp0outputs\windows-app\RAG Course-1.1.6-win32-x64\RAG Course.exe"
if not exist "%rag_app%" (
  echo App not found. See README.md to build the Windows app.
  pause
  exit /b 1
)
start "" "%rag_app%"
