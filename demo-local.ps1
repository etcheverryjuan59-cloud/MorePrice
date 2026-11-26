param([ValidateSet('admin','op','lector')][string]$Cuenta)
$ErrorActionPreference='Stop'
$qa=Join-Path $env:LOCALAPPDATA 'more-price-qa'
if ($Cuenta) {
    $accounts=Get-Content -LiteralPath (Join-Path $qa 'e2e.json') -Raw | ConvertFrom-Json
    $encrypted=Get-Content -LiteralPath (Join-Path $qa ('e2e-'+$Cuenta.ToUpperInvariant()+'.dpapi')) -Raw
    $secret=ConvertTo-SecureString $encrypted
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
. (Join-Path $qa 'use-qa.ps1')
$env:PORT='8795'
$env:MORE_PRICE_ORIGIN='http://127.0.0.1:8795'
& node --experimental-transform-types (Join-Path $PSScriptRoot 'backend/start.mjs')
