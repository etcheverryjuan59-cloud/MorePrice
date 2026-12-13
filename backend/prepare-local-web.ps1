# Run once in the dedicated Windows QA cluster. Keep setup credentials out of the HTTP process.
$ErrorActionPreference='Stop'
$qa=Join-Path $env:LOCALAPPDATA 'more-price-qa'
$previousEnvironment=@{}
foreach ($name in 'PGHOST','PGPORT','PGDATABASE','PGUSER','PGPASSWORD','MORE_PRICE_TEST_PASSWORD','MORE_PRICE_PGPORT','MORE_PRICE_PGUSER','DATABASE_URL','MP_LOCAL_WEB_PASSWORD') {
    $previousEnvironment[$name]=[Environment]::GetEnvironmentVariable($name,'Process')
}
try {
    . (Join-Path $qa 'use-qa.ps1')
    if ($env:PGHOST -ne '127.0.0.1' -or $env:PGPORT -ne '55439' -or $env:PGDATABASE -ne 'more_price_test') {
        throw 'La preparación requiere el clúster local de MORE PRICE en 55439.'
    }
    $psql=Join-Path $env:ProgramFiles 'PostgreSQL/18/bin/psql.exe'
    $expected=(Get-Content -Raw (Join-Path $qa 'cluster.path')).Trim()
    $directory=& $psql -X -w -At -c 'SHOW data_directory'
    if ($LASTEXITCODE -ne 0 -or [IO.Path]::GetFullPath($directory) -ne [IO.Path]::GetFullPath($expected)) {
        throw 'La ruta del clúster no coincide con la configuración de pruebas.'
    }
    function Grant-AppearanceIfInstalled {
        $hasAppearance=& $psql -X -w -At -c "SELECT EXISTS(SELECT FROM information_schema.columns WHERE table_schema='more_price' AND table_name='users' AND column_name='appearance')"
        if ($LASTEXITCODE -ne 0) { throw 'No se pudo comprobar la migración de apariencia.' }
        if ($hasAppearance -eq 't') {
            & $psql -X -w -q -v ON_ERROR_STOP=1 -f (Join-Path $PSScriptRoot 'local-web-grants-v07.sql')
            if ($LASTEXITCODE -ne 0) { throw 'No se pudo conceder el permiso de apariencia.' }
        }
    }
    $path=Join-Path $qa 'local-web.dpapi'
    $exists=& $psql -X -w -At -c "SELECT EXISTS(SELECT FROM pg_roles WHERE rolname='mp_demo_web')"
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo verificar el rol local.' }
    if ($exists -eq 't') {
        if (-not (Test-Path -LiteralPath $path)) { throw 'El rol ya existe y requiere recuperar su credencial local.' }
        & $psql -X -w -q -v ON_ERROR_STOP=1 -f (Join-Path $PSScriptRoot 'local-web-grants-v06.sql')
        if ($LASTEXITCODE -ne 0) { throw 'No se pudieron actualizar permisos v0.6. Verificá la migración.' }
        Grant-AppearanceIfInstalled
        return
    }
    if (-not (Test-Path -LiteralPath $path)) {
        $random=[Security.Cryptography.RandomNumberGenerator]::Create()
        $bytes=New-Object byte[] 32
        try { $random.GetBytes($bytes) } finally { $random.Dispose() }
        $secure=ConvertTo-SecureString ([Convert]::ToBase64String($bytes)) -AsPlainText -Force
        try {
            $cipher=ConvertFrom-SecureString $secure
            $file=[IO.File]::Open($path,[IO.FileMode]::CreateNew)
            try { $encoded=[Text.Encoding]::ASCII.GetBytes($cipher); $file.Write($encoded,0,$encoded.Length) }
            finally { $file.Dispose() }
        } finally { $secure.Dispose() }
    }
    $secure=ConvertTo-SecureString ((Get-Content -Raw -LiteralPath $path).Trim())
    try {
        $env:MP_LOCAL_WEB_PASSWORD=([Net.NetworkCredential]::new('',$secure)).Password
        & $psql -X -w -q -v ON_ERROR_STOP=1 -f (Join-Path $PSScriptRoot 'local-web-grants.sql')
        if ($LASTEXITCODE -ne 0) { throw 'No se pudo preparar el rol de la demo local.' }
        & $psql -X -w -q -v ON_ERROR_STOP=1 -f (Join-Path $PSScriptRoot 'local-web-grants-v06.sql')
        if ($LASTEXITCODE -ne 0) { throw 'No se pudieron actualizar permisos v0.6. Verificá la migración.' }
        Grant-AppearanceIfInstalled
    } finally {
        Remove-Item Env:MP_LOCAL_WEB_PASSWORD -ErrorAction SilentlyContinue
        $secure.Dispose()
    }
} finally {
    foreach ($entry in $previousEnvironment.GetEnumerator()) {
        if ($null -eq $entry.Value) {
            Remove-Item ("Env:"+$entry.Key) -ErrorAction SilentlyContinue
        } else {
            [Environment]::SetEnvironmentVariable($entry.Key,$entry.Value,'Process')
        }
    }
}
