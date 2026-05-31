# Create a Windows shortcut (.lnk) that launches Inkwell with the workspace
# path baked in — this gives true "double-click to run" without a wrapper bat.
#
# Usage: powershell -ExecutionPolicy Bypass -File make-shortcut.ps1
#
# Writes:
#   - <repo>\Inkwell.lnk           (so you can pin it / drag it anywhere)
#   - %USERPROFILE%\Desktop\Inkwell.lnk

$ErrorActionPreference = 'Stop'

$repo     = Split-Path -Parent $MyInvocation.MyCommand.Path
$exe      = Join-Path $repo '.build\electron\Inkwell.exe'
$icon     = Join-Path $repo 'resources\inkwell\inkwell-icon.svg'  # SVG; Windows will fall back to .exe icon
$workspace= $repo  # arg passed to Inkwell.exe

if (-not (Test-Path $exe)) {
	Write-Error "Inkwell.exe not found at $exe. Build the binary first."
	exit 1
}

function New-InkwellShortcut([string]$LnkPath) {
	$wsh = New-Object -ComObject WScript.Shell
	$lnk = $wsh.CreateShortcut($LnkPath)
	$lnk.TargetPath       = $exe
	$lnk.Arguments        = "`"$workspace`""
	$lnk.WorkingDirectory = $repo
	$lnk.IconLocation     = "$exe,0"
	$lnk.Description      = 'Inkwell — a writing environment for novelists'
	$lnk.Save()
	Write-Host "  created $LnkPath"
}

Write-Host 'Creating shortcuts...'
New-InkwellShortcut (Join-Path $repo 'Inkwell.lnk')

$desktop = [Environment]::GetFolderPath('Desktop')
if ($desktop -and (Test-Path $desktop)) {
	New-InkwellShortcut (Join-Path $desktop 'Inkwell.lnk')
}

Write-Host ''
Write-Host 'Done. Double-click Inkwell.lnk to launch.' -ForegroundColor Green
