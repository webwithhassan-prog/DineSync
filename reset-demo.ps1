# Resets the demo restaurant: .\reset-demo.ps1 [-Yes] [-Local] [-NoBrowser]
# Stops DineSync, rebuilds the demo data (backup first) and starts it again.
#   -Yes        skip the question
#   -Local      this computer only
#   -NoBrowser  don't open the browser
param([switch]$Yes, [switch]$Local, [switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$pythonExe = Join-Path $PSScriptRoot 'backend\venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $pythonExe)) { throw 'Run the installation steps in README.md first: the backend environment is missing.' }

if (-not $Yes) {
    Write-Host 'This puts the demo restaurant back to a fresh, busy state.' -ForegroundColor Cyan
    Write-Host 'Orders, bills and changes made since the last reset are replaced. Sign-ins are kept, and a backup is saved first.'
    $answer = Read-Host 'Press Enter to reset, or type N to cancel'
    if ($answer -match '^\s*n') { Write-Host 'Nothing was changed.'; exit 0 }
}

Write-Host 'Stopping DineSync...'
& (Join-Path $PSScriptRoot 'stop.ps1') -Quiet

# Make sure PostgreSQL (Docker) is running if the app uses it.
function Test-UsesPostgres {
    $url = $env:DATABASE_URL
    $envFile = Join-Path $PSScriptRoot 'backend\.env'
    if (-not $url -and (Test-Path -LiteralPath $envFile)) {
        $line = Get-Content -LiteralPath $envFile | Where-Object { $_ -match '^\s*DATABASE_URL\s*=' } | Select-Object -Last 1
        if ($line) { $url = ($line -split '=', 2)[1].Trim() }
    }
    return [bool]($url -and $url -match '^postgresql')
}
if (Test-UsesPostgres) { & (Join-Path $PSScriptRoot 'setup-postgres.ps1') }

Write-Host 'Rebuilding the demo restaurant...'
& $pythonExe (Join-Path $PSScriptRoot 'backend\demo_data.py')
if ($LASTEXITCODE -ne 0) { throw 'The demo data could not be rebuilt. Nothing else was changed; DineSync is stopped.' }

Write-Host ''
Write-Host 'Starting DineSync...'
$runArgs = @{}
if ($Local) { $runArgs.Local = $true }
if ($NoBrowser) { $runArgs.NoBrowser = $true }
& (Join-Path $PSScriptRoot 'run.ps1') @runArgs
Write-Host 'The demo is fresh again.' -ForegroundColor Green
