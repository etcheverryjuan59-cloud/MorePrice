param([ValidateSet('admin','op','lector')][string]$Cuenta, [switch]$Preview, [switch]$SegundoPlano, [ValidateRange(1024,65535)][int]$Puerto=8795)
$ErrorActionPreference='Stop'
$qa=Join-Path $env:LOCALAPPDATA 'more-price-qa'
if ($Cuenta) {
    $fixture=if ($Preview) {'preview'} else {'e2e'}
    $accounts=Get-Content -LiteralPath (Join-Path $qa ($fixture+'.json')) -Raw | ConvertFrom-Json
    $encrypted=Get-Content -LiteralPath (Join-Path $qa ($fixture+'-'+$Cuenta.ToUpperInvariant()+'.dpapi')) -Raw
    $secret=ConvertTo-SecureString ($encrypted.Trim())
    try { Set-Clipboard -Value ([Net.NetworkCredential]::new('', $secret)).Password }
    finally { $secret.Dispose() }
    Write-Output ("Contraseña de prueba copiada. Correo: "+$accounts.users.$Cuenta.email)
    return
}
$data=(Get-Content -LiteralPath (Join-Path $qa 'cluster.path') -Raw).Trim()
$ctl=Join-Path $env:ProgramFiles 'PostgreSQL/18/bin/pg_ctl.exe'
& $ctl -D $data status | Out-Null
if ($LASTEXITCODE -ne 0) {
    & $ctl -D $data -l (Join-Path $qa 'postgres.log') -w start
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo iniciar la base de prueba.' }
}
$origin='http://127.0.0.1:'+$Puerto
function Test-Demo {
    try {
        $page=Invoke-WebRequest -UseBasicParsing -Uri ($origin+'/app') -TimeoutSec 2
    } catch { return $false }
    if (-not ($page.Content.Contains('Tuki') -and $page.Content.Contains('/pool.css'))) { return $false }
    try {
        $health=Invoke-RestMethod -Uri ($origin+'/ready') -TimeoutSec 7
        if ($health.ready -eq $true) { return $true }
    } catch {}
    throw 'La interfaz está abierta en 8795 pero la comprobación de la base falló. Revisá los registros de more-price-qa.'
}
if ($SegundoPlano -and (Test-Demo)) {
    Write-Output ("Demo disponible en "+$origin+"/app")
    return
}
$credential=Join-Path $qa 'local-web.dpapi'
if (-not (Test-Path -LiteralPath $credential)) {
    throw 'Prepará la cuenta local del servidor con backend/prepare-local-web.ps1.'
}
$previousEnvironment=@{}
foreach ($name in 'MORE_PRICE_TEST_PASSWORD','DATABASE_URL','PGPASSWORD','MORE_PRICE_PGPORT','MORE_PRICE_PGUSER','PGAPPNAME','PORT','MORE_PRICE_ORIGIN') {
    $previousEnvironment[$name]=[Environment]::GetEnvironmentVariable($name,'Process')
}
try {
    $secret=ConvertTo-SecureString ((Get-Content -LiteralPath $credential -Raw).Trim())
    try { $env:MORE_PRICE_TEST_PASSWORD=([Net.NetworkCredential]::new('',$secret)).Password }
    finally { $secret.Dispose() }
    # backend/runtime.mjs prefers DATABASE_URL. Always select the isolated local web account here.
    Remove-Item Env:DATABASE_URL,Env:PGPASSWORD -ErrorAction SilentlyContinue
    $env:MORE_PRICE_PGPORT='55439'
    $env:MORE_PRICE_PGUSER='mp_demo_web'
    $env:PGAPPNAME='more-price-demo-local'
    $env:PORT=[string]$Puerto
    $env:MORE_PRICE_ORIGIN=$origin
    $node=Get-Command node.exe -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -First 1
    if (-not $node) { $node=Join-Path $env:USERPROFILE '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node.exe' }
    if (-not (Test-Path -LiteralPath $node)) { throw 'Se requiere Node.js 24 para iniciar la demo.' }
    if ($SegundoPlano) {
        $log=Join-Path $qa ('app-8795-'+[guid]::NewGuid().ToString('N'))
        $process=Start-Process -FilePath $node -ArgumentList '--experimental-transform-types','backend/start.mjs' -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput ($log+'.log') -RedirectStandardError ($log+'.err.log')
        for ($i=0; $i -lt 30; $i++) {
            if (Test-Demo) {
                Write-Output ("Demo disponible en "+$origin+"/app")
                return
            }
            if ($process.HasExited) { break }
            Start-Sleep -Milliseconds 300
        }
        throw ("No se pudo verificar el servidor. Revisá "+$log+".err.log")
    }
    & $node --experimental-transform-types (Join-Path $PSScriptRoot 'backend/start.mjs')
    exit $LASTEXITCODE
} finally {
    foreach ($entry in $previousEnvironment.GetEnumerator()) {
        if ($null -eq $entry.Value) {
            Remove-Item ("Env:"+$entry.Key) -ErrorAction SilentlyContinue
        } else {
            [Environment]::SetEnvironmentVariable($entry.Key,$entry.Value,'Process')
        }
    }
}
