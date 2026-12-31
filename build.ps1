# Builds build\bin\TaskManager-installer.msi and build\bin\TaskManager-portable.exe.
# Needs the WiX 3 tools (candle, light): on PATH, or unzip wix314-binaries.zip into %LOCALAPPDATA%\wix314.
$ErrorActionPreference = 'Stop'
$wails = Get-Command wails -ErrorAction SilentlyContinue
$wails = if ($wails) { $wails.Source } else { Join-Path (go env GOPATH) 'bin\wails.exe' }
if (-not (Get-Command candle -ErrorAction SilentlyContinue)) { $env:PATH += ";$env:LOCALAPPDATA\wix314" }

Push-Location $PSScriptRoot
try { & $wails build -o TaskManager-portable.exe } finally { Pop-Location }
if ($LASTEXITCODE) { exit $LASTEXITCODE }

$bin = Join-Path $PSScriptRoot 'build\bin'
$exe = Join-Path $bin 'TaskManager-portable.exe'

# MSI
$version = (Get-Content (Join-Path $PSScriptRoot 'wails.json') | ConvertFrom-Json).info.productVersion
$obj = Join-Path $env:TEMP 'TaskManager.wixobj'
candle -nologo "-dVersion=$version" "-dExe=$exe" "-dIcon=$(Join-Path $PSScriptRoot 'build\windows\icon.ico')" -out $obj (Join-Path $PSScriptRoot 'installer\task-manager.wxs')
if ($LASTEXITCODE) { exit $LASTEXITCODE }
light -nologo -spdb -out (Join-Path $bin 'TaskManager-installer.msi') $obj
if ($LASTEXITCODE) { exit $LASTEXITCODE }
