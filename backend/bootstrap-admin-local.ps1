$ErrorActionPreference = 'Stop'
$email = Read-Host 'Correo del administrador inicial'
$displayName = Read-Host 'Nombre del administrador inicial'
$adminSecret = Read-Host 'Contrasena nueva del administrador (minimo 15 caracteres)' -AsSecureString
$dbSecret = Read-Host 'Contrasena local del usuario postgres' -AsSecureString
$adminPtr = [IntPtr]::Zero
$dbPtr = [IntPtr]::Zero
try {
    $adminPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($adminSecret)
    $dbPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($dbSecret)
    $env:MORE_PRICE_ADMIN_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($adminPtr)
    $env:MORE_PRICE_TEST_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($dbPtr)
    node --disable-warning=ExperimentalWarning --experimental-transform-types (Join-Path $PSScriptRoot 'bootstrap-admin-local.mjs') $email $displayName
    $status = $LASTEXITCODE
} finally {
    Remove-Item Env:MORE_PRICE_ADMIN_PASSWORD,Env:MORE_PRICE_TEST_PASSWORD -ErrorAction SilentlyContinue
    if ($adminPtr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($adminPtr) }
    if ($dbPtr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($dbPtr) }
    $adminSecret.Dispose()
    $dbSecret.Dispose()
}
exit $status
