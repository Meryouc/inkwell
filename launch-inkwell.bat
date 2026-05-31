@echo off
REM Launches Inkwell with the custom React shell.
REM
REM Critical env vars:
REM   ELECTRON_RUN_AS_NODE must be UNSET — otherwise electron runs as Node and
REM     the workbench import fails with "module 'electron' does not provide Menu".
REM   INKWELL_SHELL=1 — tells the main process to load src/vs/inkwell/browser/inkwell.html
REM     instead of the standard vscode workbench. Set this for the new UI.
REM   INKWELL_PROJECT_PATH — optional, the manuscript folder to open at launch.

setlocal
pushd %~dp0

set "ELECTRON_RUN_AS_NODE="
set "NODE_ENV=development"
set "VSCODE_DEV=1"
set "VSCODE_CLI=1"
set "VSCODE_SKIP_PRELAUNCH=1"
set "INKWELL_SHELL=1"

REM Default manuscript = the sample-project ../inkwell/sample-project
REM Override by setting INKWELL_PROJECT_PATH before calling this script.
if "%INKWELL_PROJECT_PATH%"=="" set "INKWELL_PROJECT_PATH=%~dp0..\inkwell\sample-project"

if not exist ".build\electron\Inkwell.exe" (
    echo Binary not built yet. Run:
    echo   npm install
    echo   npm run electron
    echo   npm run compile ^&^& npm run transpile-client
    echo   node src/vs/inkwell/build.mjs
    pause
    exit /b 1
)

if not exist "out\vs\inkwell\browser\inkwell.bundle.js" (
    echo Inkwell React bundle not built. Running build now...
    node src\vs\inkwell\build.mjs
)

REM NOTE: %~dp0 ends with a backslash, so "%~dp0" becomes "...\" — the \" is
REM read as an escaped quote by Electron's arg parser and the path gets
REM mangled. Appending a "." sidesteps that without changing what's resolved.
".build\electron\Inkwell.exe" "%~dp0." %*

popd
endlocal
