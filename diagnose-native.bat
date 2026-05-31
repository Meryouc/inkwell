@echo off
REM Diagnostic: rebuilds @vscode/deviceid with full verbose output to surface
REM the actual MSBuild compiler error. Useful when "npm install" fails opaquely.

setlocal
pushd %~dp0\node_modules\@vscode\deviceid

echo === Running node-gyp rebuild with --verbose ===
node "C:\Users\MY\AppData\Roaming\npm\node_modules\npm\node_modules\node-gyp\bin\node-gyp.js" rebuild --verbose --target=39.8.8 --runtime=electron --dist-url=https://electronjs.org/headers

popd
endlocal
