$ErrorActionPreference='Stop'
& (Join-Path $PSScriptRoot '../demo-local.ps1') -Puerto 18877 -SegundoPlano
if (!(Invoke-RestMethod 'http://127.0.0.1:18877/ready').ready) {throw 'La base local no está disponible.'}
$qa=Join-Path $env:LOCALAPPDATA 'more-price-qa'
if (!(Test-Path (Join-Path $qa 'tuki-operador.dpapi')) -or !(Test-Path (Join-Path $qa 'tuki-operador.json'))) {
    Start-Process 'http://127.0.0.1:18877/app'
    return
}
$key=ConvertTo-SecureString ((Get-Content -LiteralPath (Join-Path $qa 'tuki-operador.dpapi') -Raw).Trim())
try {
    ([Net.NetworkCredential]::new('',$key)).Password | node (Join-Path $PSScriptRoot 'open-tuki-local.mjs')
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo abrir Tuki.' }
} finally { $key.Dispose() }
