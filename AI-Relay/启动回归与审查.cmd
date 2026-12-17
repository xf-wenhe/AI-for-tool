@echo off
setlocal
set "PYW=%LOCALAPPDATA%\Programs\Python\Python313\pythonw.exe"
if not exist "%PYW%" (
  echo Python 3.13 x64 is required. Check the launcher path.
  pause
  exit /b 1
)
start "" "%PYW%" -B -E -s "%~dp0workbench.py"

