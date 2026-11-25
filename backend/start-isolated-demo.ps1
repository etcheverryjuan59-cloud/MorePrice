[CmdletBinding()]
param(
    [ValidateSet('Operator','EventAdmin')]
    [string]$CopyPassword,
    [switch]$OpenBrowser
)

$ErrorActionPreference = 'Stop'
$runtimeDir = Join-Path $env:LOCALAPPDATA 'MORE-PRICE/dev18'
$metadataFile = Join-Path $runtimeDir 'demo.json'
if (!(Test-Path -LiteralPath $metadataFile)) {
    throw 'No se encontro la instancia de desarrollo aislada en el perfil actual de Windows.'
}
$demo = Get-Content -LiteralPath $metadataFile -Raw | ConvertFrom-Json
$publicUrl = 'http://127.0.0.1:8788/app'

function Read-DemoSecret([string]$name) {
    $protected = Get-Content -LiteralPath (Join-Path $runtimeDir "$name.dpapi") -Raw | ConvertTo-SecureString
    try { ([Net.NetworkCredential]::new('', $protected)).Password }
    finally { $protected.Dispose() }
}

if ($CopyPassword) {
    if ($CopyPassword -eq 'Operator') {
        Set-Clipboard -Value (Read-DemoSecret 'operator')
        Write-Host "Contrasena de demo copiada para $($demo.operator)"
    } else {
        Set-Clipboard -Value (Read-DemoSecret 'event-admin')
        Write-Host "Contrasena de demo copiada para $($demo.eventAdmin)"
    }
    return
}

$pgCtl = Join-Path $env:ProgramFiles 'PostgreSQL/18/bin/pg_ctl.exe'
$dataDir = Join-Path $runtimeDir 'data'
& $pgCtl -D $dataDir status | Out-Null
if ($LASTEXITCODE -ne 0) {
    & $pgCtl -D $dataDir -l (Join-Path $runtimeDir 'postgresql.log') -t 30 -w start
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo iniciar el cluster aislado en 55432.' }
}

$nodeExe = (Get-Command node.exe).Source
$entry = Join-Path $PSScriptRoot 'serve.mjs'
$pidFile = Join-Path $runtimeDir 'web.pid'
$existing = $null
if (Test-Path -LiteralPath $pidFile) {
    $serverId = [int](Get-Content -LiteralPath $pidFile -Raw)
    $existing = Get-CimInstance Win32_Process -Filter "ProcessId=$serverId"
    if ($existing -and ($existing.Name -ne 'node.exe' -or !$existing.CommandLine.Contains($entry))) {
        $existing = $null
    }
}
if (!$existing) {
    $probe = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,8788)
    try { $probe.Start() } finally { $probe.Stop() }
    $env:MORE_PRICE_LOOPBACK_DEMO = '1'
    $env:MORE_PRICE_ORIGIN = 'http://127.0.0.1:8788'
    $env:MORE_PRICE_DB = 'more_price_test'
    $env:MORE_PRICE_PGUSER = 'mp_web'
    $env:MORE_PRICE_PGPORT = '55432'
    $env:PORT = '8788'
    $env:MORE_PRICE_TEST_PASSWORD = Read-DemoSecret 'app'
    try {
        $server = Start-Process -FilePath $nodeExe -ArgumentList @('--disable-warning=ExperimentalWarning','--experimental-transform-types',('"' + $entry + '"')) -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $runtimeDir 'web.log') -RedirectStandardError (Join-Path $runtimeDir 'web-error.log')
    } finally {
        Remove-Item Env:MORE_PRICE_TEST_PASSWORD -ErrorAction SilentlyContinue
    }
    [IO.File]::WriteAllText($pidFile,[string]$server.Id)
}

$ready = $false
for ($attempt=0; $attempt -lt 30; $attempt++) {
    try {
        $response = Invoke-WebRequest -Uri $publicUrl -UseBasicParsing -TimeoutSec 2
        if ($response.StatusCode -eq 200 -and $response.Content -match 'MORE PRICE') {
            $ready = $true
            break
        }
    } catch {}
    if ($server -and $server.HasExited) { break }
    Start-Sleep -Milliseconds 250
}
if (!$ready) { throw "El punto de venta no responde. Registro: $runtimeDir/web-error.log" }
Write-Host "Demo: $publicUrl"
Write-Host "Operador: $($demo.operator)"
Write-Host "Administrador del evento: $($demo.eventAdmin)"
if ($OpenBrowser) { Start-Process $publicUrl }
