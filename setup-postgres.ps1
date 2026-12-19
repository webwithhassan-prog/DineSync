# Creates (first time) and starts the local PostgreSQL database in Docker.
# Safe to rerun. Listens on 127.0.0.1:5432; the password is kept in backend\.env.
$ErrorActionPreference = 'Stop'
$container = 'dinesync-postgres'
$volume = 'dinesync-pgdata'
$image = 'postgres:17-alpine'
$envFile = Join-Path $PSScriptRoot 'backend\.env'

# True if a docker command succeeds. With 'Stop', Windows PowerShell treats anything docker
# prints as an error and ends the script, so a check that may fail must run with 'Continue'.
function Test-Docker {
    $ErrorActionPreference = 'Continue'
    & docker @args *> $null
    return ($LASTEXITCODE -eq 0)
}

# Docker Desktop can leave these socket files behind after a shutdown and then crash on start.
# Docker makes them again. Only call this while Docker Desktop is closed.
function Clear-DockerLeftovers {
    $folder = Join-Path $env:LOCALAPPDATA 'Docker\run'
    foreach ($name in 'dockerEthernetVfkit', 'dockerInference', 'sailor-ingest.sock', 'userAnalyticsOtlpHttp.sock') {
        Remove-Item -LiteralPath (Join-Path $folder $name) -Force -ErrorAction SilentlyContinue
    }
}

function Start-DockerEngine {
    if (Test-Docker info) { return }
    $desktop = @("$env:LOCALAPPDATA\Programs\DockerDesktop\Docker Desktop.exe", "$env:ProgramFiles\Docker\Docker\Docker Desktop.exe") | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
    if (-not $desktop) { throw 'Docker Desktop is not installed. Install it, or switch DineSync back to SQLite (remove DATABASE_URL from backend\.env).' }
    if (-not (Get-Process -Name 'Docker Desktop', 'com.docker.backend' -ErrorAction SilentlyContinue)) { Clear-DockerLeftovers }
    Write-Host 'Starting Docker Desktop. This can take a minute or two...'
    Start-Process -FilePath $desktop
    for ($i = 0; $i -lt 90; $i++) {
        Start-Sleep -Seconds 2
        if (Test-Docker info) { return }
    }
    throw 'Docker Desktop did not start. Open it, wait until it says "Engine running", then try again.'
}

function Get-EnvValue($name) {
    if (-not (Test-Path -LiteralPath $envFile)) { return $null }
    $line = Get-Content -LiteralPath $envFile | Where-Object { $_ -match "^\s*$name\s*=" } | Select-Object -Last 1
    if ($line) { return ($line -split '=', 2)[1].Trim() }
    return $null
}

Start-DockerEngine

$url = if ($env:DATABASE_URL -match '^postgresql') { $env:DATABASE_URL } else { Get-EnvValue 'DATABASE_URL' }
if (-not $url -or $url -notmatch '^postgresql') {
    # First run: generate a password and point DineSync at the new database.
    $bytes = New-Object byte[] 24
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    $password = ([BitConverter]::ToString($bytes) -replace '-', '').ToLower()
    $url = "postgresql+psycopg://dinesync:$password@127.0.0.1:5432/dinesync"
    $lines = @()
    if (Test-Path -LiteralPath $envFile) { $lines = @(Get-Content -LiteralPath $envFile | Where-Object { $_ -notmatch '^\s*DATABASE_URL\s*=' }) }
    $lines += "DATABASE_URL=$url"
    Set-Content -LiteralPath $envFile -Value $lines -Encoding ascii
    Write-Host 'Saved the database address in backend\.env.'
}
if ($url -notmatch '^postgresql\+psycopg://([^:]+):([^@]+)@[^/]+/(.+)$') { throw 'DATABASE_URL in backend\.env is not in the expected form.' }
$user, $password, $database = $Matches[1], $Matches[2], $Matches[3]

$exists = docker ps -a --filter "name=^/$container$" --format '{{.Names}}'
if (-not $exists) {
    Write-Host "Creating the database container ($image)..."
    docker run -d --name $container --restart unless-stopped `
        -e "POSTGRES_USER=$user" -e "POSTGRES_PASSWORD=$password" -e "POSTGRES_DB=$database" `
        -p 127.0.0.1:5432:5432 -v "${volume}:/var/lib/postgresql/data" $image | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'The database container could not be created.' }
} else {
    docker start $container | Out-Null
}
for ($i = 0; $i -lt 60; $i++) {
    if (Test-Docker exec $container pg_isready -U $user -d $database) { Write-Host 'PostgreSQL is ready.' -ForegroundColor Green; exit 0 }
    Start-Sleep -Seconds 1
}
throw 'PostgreSQL did not become ready. Check the container log: docker logs dinesync-postgres'
