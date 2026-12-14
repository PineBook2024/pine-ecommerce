$ErrorActionPreference = 'Stop'
$workspacePath = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$toolsPath = Join-Path $workspacePath '.tools'
$postgresBin = Join-Path $env:ProgramFiles 'PostgreSQL\18\bin'
$postgresData = Join-Path $toolsPath 'pgdata'
$phpExecutable = Join-Path $toolsPath 'php\php.exe'
$nodeExecutable = Join-Path $toolsPath 'node\node-v22.23.3-win-x64\node.exe'
$apiDirectory = Join-Path $workspacePath 'backend\api'
$dashboardDirectory = Join-Path $workspacePath 'apps\dashboard'

function Test-LocalPort([int] $Port) {
    $connection = New-Object System.Net.Sockets.TcpClient
    try {
        $pending = $connection.ConnectAsync('127.0.0.1', $Port)
        return $pending.Wait(1500) -and $connection.Connected
    } catch { return $false } finally { $connection.Dispose() }
}

function Wait-LocalHttp([string] $Url) {
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        try {
            $response = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 3
            if ($response.StatusCode -eq 200) { return }
        } catch { }
        Start-Sleep -Milliseconds 500
    }
    throw "Service is not healthy: $Url. Check the local logs in $toolsPath."
}

foreach ($requiredPath in @($phpExecutable, $nodeExecutable, $postgresData, (Join-Path $postgresBin 'pg_ctl.exe'), (Join-Path $dashboardDirectory '.next\BUILD_ID'))) {
    if (-not (Test-Path -LiteralPath $requiredPath)) { throw "Missing local prerequisite: $requiredPath" }
}

& (Join-Path $postgresBin 'pg_isready.exe') -h 127.0.0.1 -p 55433 -q
if ($LASTEXITCODE -ne 0) {
    & (Join-Path $postgresBin 'pg_ctl.exe') -D $postgresData -l (Join-Path $toolsPath 'postgres-local.log') -o '-p 55433 -h 127.0.0.1' -t 60 start
    if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL did not start. Check .tools\postgres-local.log.' }
}

$env:APP_ENV = 'local'
$env:SANCTUM_STATEFUL_DOMAINS = 'localhost:3000,localhost:3001,localhost:3240,localhost:3241,localhost:3251'
$env:CORS_ALLOWED_ORIGINS = 'http://localhost:3000,http://localhost:3001,http://localhost:3240,http://localhost:3241,http://localhost:3251'
$env:SESSION_SECURE_COOKIE = 'false'

foreach ($apiPort in @(8000, 8050)) {
    if (-not (Test-LocalPort $apiPort)) {
        $env:APP_URL = "http://127.0.0.1:$apiPort"
        Start-Process -FilePath $phpExecutable -ArgumentList @('artisan', 'serve', '--host=127.0.0.1', "--port=$apiPort", '--no-reload') -WorkingDirectory $apiDirectory -WindowStyle Hidden -RedirectStandardOutput (Join-Path $toolsPath "api-$apiPort.out.log") -RedirectStandardError (Join-Path $toolsPath "api-$apiPort.err.log") | Out-Null
    }
    Wait-LocalHttp "http://127.0.0.1:$apiPort/api/v1/health/ready"
}

if (-not (Test-LocalPort 3251)) {
    $env:API_URL = 'http://127.0.0.1:8050/api/v1'
    $env:AUTH_ORIGIN = 'http://localhost:3241'
    $revalidationTokenPath = Join-Path $toolsPath 'pricing-revalidation-token.txt'
    if (Test-Path -LiteralPath $revalidationTokenPath) {
        $env:PRICING_REVALIDATION_TOKEN = (Get-Content -LiteralPath $revalidationTokenPath -Raw).Trim()
    }
    Start-Process -FilePath $nodeExecutable -ArgumentList @('node_modules/next/dist/bin/next', 'start', '--port', '3251') -WorkingDirectory $dashboardDirectory -WindowStyle Hidden -RedirectStandardOutput (Join-Path $toolsPath 'dashboard-3251.out.log') -RedirectStandardError (Join-Path $toolsPath 'dashboard-3251.err.log') | Out-Null
}
Wait-LocalHttp 'http://localhost:3251/api/health/ready'
Write-Host 'Marketplace services are ready.'
Write-Host 'Login:    http://localhost:3251/login'
Write-Host 'Register: http://localhost:3251/register'
Write-Host 'Existing data, authentication and live-integration gates are unchanged.'
