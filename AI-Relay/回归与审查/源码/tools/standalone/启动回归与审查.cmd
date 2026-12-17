@echo off
setlocal EnableExtensions DisableDelayedExpansion
set "PYW=%~dp0.venv\Scripts\pythonw.exe"
if not exist "%PYW%" set "PYW=%LOCALAPPDATA%\Programs\Python\Python313\pythonw.exe"
if not exist "%PYW%" (
  echo Python 3.11+ required. Create .venv and install requirements.txt as described in README.md.
  pause
  exit /b 1
)
if "%~1"=="" (
  start "" "%PYW%" -B -E -s -X utf8 "%~dp0app\studio.py"
) else (
  start "" "%PYW%" -B -E -s -X utf8 "%~dp0app\studio.py" "%~1"
)
