@echo off
rem Wrapper for the market scripts that does not require Node.js on PATH.
rem   market.cmd build      regenerate index.json
rem   market.cmd validate   check index.json against the format-1 rules
rem   market.cmd serve      serve the index on http://127.0.0.1:8765/index.json
setlocal
set "ROOT=%~dp0"
set "NODE_EXE="

for %%N in (node.exe) do if not "%%~$PATH:N"=="" set "NODE_EXE=%%~$PATH:N"
if not defined NODE_EXE for %%D in ("%ProgramFiles%\nodejs\node.exe" "%ProgramFiles(x86)%\nodejs\node.exe") do if exist %%D set "NODE_EXE=%%~D"
if not defined NODE_EXE if exist "%USERPROFILE%\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe" set "NODE_EXE=%USERPROFILE%\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"

if not defined NODE_EXE (
  echo Node.js was not found. Install Node.js 20+ or run the scripts with any Node.js binary.
  exit /b 1
)

set "SCRIPT="
if /i "%~1"=="build"    set "SCRIPT=%ROOT%scripts\build-index.mjs"
if /i "%~1"=="validate" set "SCRIPT=%ROOT%scripts\validate-index.mjs"
if /i "%~1"=="serve"    set "SCRIPT=%ROOT%scripts\serve.mjs"
if /i "%~1"=="dist"     set "SCRIPT=%ROOT%scripts\pack-tarballs.mjs"

if not defined SCRIPT goto usage
shift
"%NODE_EXE%" "%SCRIPT%" %1 %2 %3 %4 %5
exit /b %ERRORLEVEL%

:usage
echo Usage: market.cmd ^<build^|validate^|serve^|dist^> [options]
echo.
echo   build      regenerate index.json from market.config.json and Git history
echo   validate   check index.json against the market index format-1 rules
echo   serve      serve the repository on http://127.0.0.1:8765/index.json
echo   dist       pack every plugin into dist\ as an offline install tarball
exit /b 1
