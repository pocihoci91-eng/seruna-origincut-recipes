@echo off
setlocal DisableDelayedExpansion
chcp 65001 >nul
if not defined SERUNA_OC_HOME set "SERUNA_OC_HOME=%LOCALAPPDATA%\Programs\OriginCut"
if not exist "%SERUNA_OC_HOME%\resources\agent-bridges\win32-x64\bun-runtime.exe" set "SERUNA_OC_HOME=%ProgramFiles%\OriginCut"
set "BUN=%SERUNA_OC_HOME%\resources\agent-bridges\win32-x64\bun-runtime.exe"
if not exist "%BUN%" (
 echo 请先安装 Windows 版 OriginCut。若安装在自选目录，请将 SERUNA_OC_HOME 设为 OriginCut.exe 所在文件夹。
 pause
 exit /b 1
)
"%BUN%" --no-install "%~dp0main.cjs" --setup-copy
set "result=%errorlevel%"
if "%~1"=="" pause
exit /b %result%
