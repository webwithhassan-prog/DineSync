# Starts DineSync. Double-click run.bat, or run:  .\run.ps1  [-Local] [-Dev] [-NoBrowser]
#   (default)  Phones and tablets on the same Wi-Fi can connect. Serves the optimised production build.
#   -Local     Only this computer can connect.
#   -Dev       Developer mode with live reload (not for service).
#   -Lan       Accepted for older shortcuts; Wi-Fi access is already the default.
param([switch]$Local, [switch]$Lan, [switch]$Dev, [switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$runtimeFolder = Join-Path $PSScriptRoot '.runtime'
New-Item -ItemType Directory -Force -Path $runtimeFolder | Out-Null
$processFile = Join-Path $runtimeFolder 'processes.json'
$pythonExe = Join-Path $PSScriptRoot 'backend\venv\Scripts\python.exe'
$frontend = Join-Path $PSScriptRoot 'frontend'
$viteScript = Join-Path $frontend 'node_modules\vite\bin\vite.js'
if (-not (Test-Path -LiteralPath $pythonExe)) { throw 'Run the installation steps in README.md first: the backend environment is missing.' }
if (-not (Test-Path -LiteralPath $viteScript)) { throw 'Run "npm --prefix frontend ci" first: the frontend packages are missing.' }
$nodeExe = (Get-Command node -ErrorAction Stop).Source
$listenAddress = if ($Local) { '127.0.0.1' } else { '0.0.0.0' }

function Get-WifiAddress {
    # The address phones use. Skips virtual adapters (WSL, Hyper-V, VPNs).
    $candidates = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object {
        $_.IPAddress -match '^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)' -and $_.InterfaceAlias -notmatch 'vEthernet|WSL|Hyper-V|VirtualBox|VMware|Loopback|docker'
    }
    $wifi = $candidates | Where-Object { $_.InterfaceAlias -match 'Wi-?Fi|WLAN|Wireless' } | Select-Object -First 1
    if ($wifi) { return $wifi.IPAddress }
    return ($candidates | Select-Object -First 1).IPAddress
}

# PostgreSQL (when backend\.env or DATABASE_URL points to it) runs in Docker Desktop: make sure it is up first.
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

# A previous DineSync that was not stopped (for example after closing the window) is stopped first,
# so starting again always works. Anything else using the ports is left alone and reported.
& (Join-Path $PSScriptRoot 'stop.ps1') -Quiet
foreach ($portNumber in @(8000, 5173)) {
    $owner = Get-NetTCPConnection -State Listen -LocalPort $portNumber -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($owner) {
        $name = (Get-Process -Id $owner.OwningProcess -ErrorAction SilentlyContinue).ProcessName
        throw "Port $portNumber is used by another program ($name, process $($owner.OwningProcess)). Close it, then start DineSync again."
    }
}

if (-not $Dev) {
    # The production build is rebuilt on every start so it always matches the code and this computer's current Wi-Fi address.
    Write-Host 'Preparing the app...'
    Push-Location $frontend
    try {
        & $nodeExe $viteScript build --logLevel error *> (Join-Path $runtimeFolder 'build.log')
        if ($LASTEXITCODE -ne 0) { throw 'The app could not be prepared. See .runtime\build.log.' }
    } finally { Pop-Location }
}

$started = @()
try {
    $backendProcess = Start-Process -FilePath $pythonExe -ArgumentList @('-m','uvicorn','main:app','--app-dir','backend','--host',$listenAddress,'--port','8000') -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $runtimeFolder 'backend.log') -RedirectStandardError (Join-Path $runtimeFolder 'backend-errors.log')
    $started += $backendProcess
    $mode = if ($Dev) { @() } else { @('preview') }
    $frontendProcess = Start-Process -FilePath $nodeExe -ArgumentList (@(('"' + $viteScript + '"')) + $mode + @('--host',$listenAddress,'--port','5173','--strictPort')) -WorkingDirectory $frontend -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $runtimeFolder 'frontend.log') -RedirectStandardError (Join-Path $runtimeFolder 'frontend-errors.log')
    $started += $frontendProcess
    $ready = $false
    for ($attempt = 0; $attempt -lt 60; $attempt++) {
        foreach ($service in $started) { if ($service.HasExited) { throw 'A service stopped during startup. Check the logs in the .runtime folder.' } }
        try {
            $health = Invoke-RestMethod -Uri 'http://127.0.0.1:8000/health' -TimeoutSec 1
            $page = Invoke-WebRequest -Uri 'http://127.0.0.1:5173' -UseBasicParsing -TimeoutSec 1
            if ($health.status -eq 'ok' -and $page.StatusCode -eq 200) { $ready = $true; break }
        } catch { Start-Sleep -Milliseconds 500 }
    }
    if (-not $ready) { throw 'DineSync did not become ready. Check the logs in the .runtime folder.' }
    # Record the processes actually serving the ports as well as the ones started here:
    # Python's virtual-environment launcher starts the real server as a separate child process.
    $serving = @(Get-NetTCPConnection -State Listen -LocalPort 8000,5173 -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique)
    $ids = @($started | ForEach-Object { $_.Id }) + $serving | Select-Object -Unique
    @($ids | ForEach-Object { $p = Get-Process -Id $_ -ErrorAction SilentlyContinue; if ($p) { @{ id = $p.Id; started = $p.StartTime.ToUniversalTime().ToString('o'); executable = $p.Path } } }) | ConvertTo-Json | Set-Content -LiteralPath $processFile -Encoding UTF8

    Write-Host ''
    Write-Host 'DineSync is running.' -ForegroundColor Green
    Write-Host '  On this computer:   http://localhost:5173/'
    if (-not $Local) {
        $wifi = Get-WifiAddress
        if ($wifi) {
            Write-Host "  On phones/tablets:  http://$($wifi):5173/   (same Wi-Fi network)" -ForegroundColor Cyan
            Write-Host "  Table QR codes use: $($wifi):5173"
        } else {
            Write-Host '  No Wi-Fi address was found. Connect this computer to the restaurant Wi-Fi, then start again.' -ForegroundColor Yellow
        }
        Write-Host '  If a phone cannot connect, allow DineSync (Python and Node.js) through Windows Firewall when asked.'
    }
    if ($Dev) { Write-Host '  Developer mode: live reload is on. Do not use this mode for service.' -ForegroundColor Yellow }
    Write-Host '  Keep this computer awake during service. Double-click stop.bat to stop DineSync.'
    if (-not $NoBrowser) { Start-Process 'http://localhost:5173/' }
} catch {
    foreach ($service in $started) { if (-not $service.HasExited) { Stop-Process -Id $service.Id -Force -ErrorAction SilentlyContinue } }
    & (Join-Path $PSScriptRoot 'stop.ps1') -Quiet
    throw
}
