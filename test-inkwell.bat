@echo off
REM Run the Inkwell automated smoke test, then triage any errors.
REM
REM Usage:
REM   test-inkwell.bat                    -- run + heuristic triage
REM   test-inkwell.bat --ai               -- run + AI-augmented triage (needs ANTHROPIC_API_KEY)

setlocal
pushd "%~dp0."

REM Make sure the bundle is current before testing.
node "src\vs\inkwell\build.mjs"
if errorlevel 1 (
    echo Bundle build failed; aborting test.
    popd
    exit /b 1
)

echo.
echo Running smoke test...
node "tests\inkwell\smoke.mjs" %*
set "SMOKE_CODE=%ERRORLEVEL%"

echo.
echo Running triage...
node "tests\inkwell\triage.mjs"

popd
endlocal
exit /b %SMOKE_CODE%
