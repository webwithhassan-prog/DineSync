# Stops DineSync. Double-click stop.bat, or run:  .\stop.ps1
# Stops only this folder's DineSync processes.
param([switch]$Quiet)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$processFile = Join-Path $root '.runtime\processes.json'
$say = { param($text) if (-not $Quiet) { Write-Host $text } }

function Test-OurProcess($proc) {
    # A DineSync process is this folder's Python or Vite (or its child).
    $cmd = [string]$proc.CommandLine
    return $cmd -and $cmd.IndexOf($root, [StringComparison]::OrdinalIgnoreCase) -ge 0 -and ($cmd -match 'uvicorn|vite')
}

$targets = @{}
# 1. Processes recorded by run.ps1 (rechecked, IDs can be reused).
if (Test-Path -LiteralPath $processFile) {
    try {
        foreach ($record in @(Get-Content -LiteralPath $processFile -Raw | ConvertFrom-Json)) {
            $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$([int]$record.id)" -ErrorAction SilentlyContinue
            if ($proc -and (Test-OurProcess $proc)) { $targets[[int]$proc.ProcessId] = $proc }
        }
    } catch { }
}
# 2. Anything from this folder serving the DineSync ports.
foreach ($port in 8000, 5173) {
    foreach ($conn in @(Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue)) {
        $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$($conn.OwningProcess)" -ErrorAction SilentlyContinue
        if ($proc -and (Test-OurProcess $proc)) { $targets[[int]$proc.ProcessId] = $proc }
    }
}
# 3. Their child processes.
foreach ($id in @($targets.Keys)) {
    foreach ($child in @(Get-CimInstance Win32_Process -Filter "ParentProcessId=$id" -ErrorAction SilentlyContinue)) {
        if (Test-OurProcess $child) { $targets[[int]$child.ProcessId] = $child }
    }
}

foreach ($id in $targets.Keys) {
    try { Stop-Process -Id $id -Force -ErrorAction Stop; & $say "Stopped DineSync process $id." } catch { }
}
if (Test-Path -LiteralPath $processFile) { Remove-Item -LiteralPath $processFile -Force }

# Wait briefly so the ports are free for the next start.
for ($i = 0; $i -lt 20; $i++) {
    if (-not (Get-NetTCPConnection -State Listen -LocalPort 8000,5173 -ErrorAction SilentlyContinue | Where-Object { $targets.ContainsKey([int]$_.OwningProcess) })) { break }
    Start-Sleep -Milliseconds 250
}
if ($targets.Count -eq 0) { & $say 'DineSync was not running.' } else { & $say 'DineSync is stopped.' }
