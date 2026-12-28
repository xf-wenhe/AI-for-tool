@echo off
setlocal
cd /d "%~dp0"
set "DEVMEMORY_ROOT=%~dp0."
if exist "%~dp0desktop\build\windows\x64\runner\Release\devmemory.exe" (
  start "" "%~dp0desktop\build\windows\x64\runner\Release\devmemory.exe"
  exit /b 0
)
echo DevMemory desktop release has not been built.
pause
exit /b 1
