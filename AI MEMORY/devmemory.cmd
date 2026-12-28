@echo off
setlocal
if exist "%~dp0runtime\python.exe" goto bundled
if defined DEVMEMORY_PYTHON goto selected
python -B "%~dp0devmemory_cli.py" %*
exit /b %errorlevel%
:bundled
"%~dp0runtime\python.exe" -B "%~dp0devmemory_cli.py" %*
exit /b %errorlevel%
:selected
"%DEVMEMORY_PYTHON%" -B "%~dp0devmemory_cli.py" %*
exit /b %errorlevel%