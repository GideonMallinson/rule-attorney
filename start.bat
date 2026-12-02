@echo off
setlocal
rem Starts Rule Attorney: the FastAPI backend and the Vite frontend, each in its
rem own window, then opens the app in the browser. Close a window (or press
rem Ctrl+C in it) to stop that server.
rem
rem First run also sets things up: creates backend\venv, installs Python
rem packages, and runs npm install in frontend\.

set "ROOT=%~dp0"
set "BACKEND=%ROOT%backend"
set "FRONTEND=%ROOT%frontend"
set "VENV_PY=%BACKEND%\venv\Scripts\python.exe"

echo === Rule Attorney ===
echo.

rem ---- Backend setup -------------------------------------------------------

if not exist "%VENV_PY%" (
    echo [setup] Creating Python virtual environment in backend\venv ...
    python -m venv "%BACKEND%\venv" || goto :fail
    echo [setup] Installing Python packages ...
    "%VENV_PY%" -m pip install -r "%BACKEND%\requirements.txt" || goto :fail
    echo.
)

if not exist "%BACKEND%\.env" (
    echo [warning] backend\.env not found. Questions will fail unless
    echo           OPENAI_API_KEY is set in your environment.
    echo           Create it with one line:  OPENAI_API_KEY=sk-...
    echo.
)

if not exist "%BACKEND%\chroma_db" (
    echo [warning] backend\chroma_db not found, so the backend will not start.
    echo           Build it first:  cd backend  then  venv\Scripts\python.exe ingest.py
    echo.
    pause
    exit /b 1
)

rem ---- Frontend setup ------------------------------------------------------

where npm >nul 2>&1 || (
    echo [error] npm was not found. Install Node.js from https://nodejs.org
    goto :fail
)

if not exist "%FRONTEND%\node_modules" (
    echo [setup] Installing frontend packages ...
    pushd "%FRONTEND%"
    call npm install || (popd & goto :fail)
    popd
    echo.
)

rem ---- Launch --------------------------------------------------------------

echo Starting backend  at http://127.0.0.1:8000  (API docs: /docs)
start "Rule Attorney - Backend" /D "%BACKEND%" cmd /k venv\Scripts\python.exe -m uvicorn main:app --reload

echo Starting frontend at http://localhost:5173  (opens in your browser)
start "Rule Attorney - Frontend" /D "%FRONTEND%" cmd /k npm run dev -- --open

echo.
echo Both servers are running in their own windows. You can close this one.
timeout /t 5 >nul
exit /b 0

:fail
echo.
echo [error] Setup failed. See the messages above.
pause
exit /b 1
