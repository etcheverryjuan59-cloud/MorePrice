$ErrorActionPreference = 'Stop'
if ($PSScriptRoot) { Set-Location -LiteralPath $PSScriptRoot }
$origin = 'http://127.0.0.1:8787'
$probe = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 8787)
try { $probe.Start() } finally { $probe.Stop() }

do {
    $demoSecret = Read-Host 'Contrasena nueva del operador demo (15 caracteres o mas)' -AsSecureString
    if ($demoSecret.Length -lt 15) {
        Write-Host 'Ingresa al menos 15 caracteres.'
        $demoSecret.Dispose()
        $demoSecret = $null
    }
} until ($null -ne $demoSecret)
$dbSecret = Read-Host 'Contrasena local de PostgreSQL para postgres' -AsSecureString
$demoPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($demoSecret)
$dbPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($dbSecret)
$demoLog = Join-Path ([IO.Path]::GetTempPath()) 'more-price-demo-browser-ready.log'
try {
    $env:MORE_PRICE_ORIGIN = $origin
    $env:MORE_PRICE_LOOPBACK_DEMO = '1'
    $env:MORE_PRICE_DB = 'more_price_test'
    $env:PORT = '8787'
    $env:MORE_PRICE_TEST_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($dbPtr)
    $env:MORE_PRICE_DEMO_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($demoPtr)
    $seedResult = & node --disable-warning=ExperimentalWarning --experimental-transform-types seed-demo.mjs
    if ($LASTEXITCODE -ne 0) { throw 'No se pudieron crear los datos de demostracion.' }
    Remove-Item Env:MORE_PRICE_DEMO_PASSWORD
    $seedResult | Tee-Object -FilePath $demoLog
    $link = ($seedResult | Where-Object { $_ -like 'Abrir: *' } | Select-Object -First 1) -replace '^Abrir: ', ''
    $event = ([Uri]$link).Query -replace '^\?evento=', ''
    if ($event -notmatch '^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$') { throw 'Evento de demo invalido.' }
    $env:MORE_PRICE_OPEN_DEMO_EVENT = $event
    Write-Host 'Manten esta consola abierta mientras usas la demo. Ctrl+C detiene el servidor.'
    & node --disable-warning=ExperimentalWarning --experimental-transform-types serve.mjs | Tee-Object -FilePath $demoLog -Append
    if ($LASTEXITCODE -ne 0) { throw 'El servidor de la demo termino con un error.' }
} finally {
    Remove-Item Env:MORE_PRICE_DEMO_PASSWORD,Env:MORE_PRICE_TEST_PASSWORD -ErrorAction SilentlyContinue
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($demoPtr)
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($dbPtr)
    $demoSecret.Dispose()
    $dbSecret.Dispose()
}
