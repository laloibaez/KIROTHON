# ============================================================
# Trama — despliegue completo en AWS (us-east-2)
#
# Uso:
#   .\deploy.ps1 -SoloVerificar            # pruebas, synth, diff y build; NO despliega
#   .\deploy.ps1                           # pide confirmación después del diff
#   .\deploy.ps1 -Si                       # sin confirmación (CI)
#   .\deploy.ps1 -AlertEmail a@b.pe -BudgetEmail a@b.pe   # por defecto: kirothon2026@gmail.com
#   .\deploy.ps1 -CargarSana -CrearUsuarioAutoridad
#
# No guarda secretos: los outputs van a infra/cdk-outputs.json y
# frontend/.env.production, ambos en .gitignore.
# ============================================================
param(
    [string]$AlertEmail = 'kirothon2026@gmail.com',
    [string]$BudgetEmail = 'kirothon2026@gmail.com',
    [string]$AutoridadEmail = 'kirothon2026@gmail.com',
    [string]$AutoridadPassword = '',
    [switch]$SoloVerificar,
    [switch]$Si,
    [switch]$CargarSana,
    [switch]$CrearUsuarioAutoridad
)

$ErrorActionPreference = 'Stop'
$Region = 'us-east-2'
$Stack = 'AlertaNinoStack'   # ID interno del stack: cambiarlo crearía un stack nuevo
$Root = $PSScriptRoot
$Infra = Join-Path $Root 'infra'
$Front = Join-Path $Root 'frontend'
$OutputsFile = Join-Path $Infra 'cdk-outputs.json'

function Paso($t) { Write-Host ""; Write-Host "→ $t" -ForegroundColor Yellow }
function Ok($t) { Write-Host "  $t" -ForegroundColor Green }
function Falla($t) { Write-Host "  $t" -ForegroundColor Red; exit 1 }
function Run($cmd, [string[]]$a) { & $cmd @a; if ($LASTEXITCODE -ne 0) { Falla "Falló: $cmd $($a -join ' ')" } }

Write-Host "Trama — despliegue ($Region)" -ForegroundColor Cyan

Paso 'Herramientas'
foreach ($t in 'node', 'npm', 'aws') { if (-not (Get-Command $t -ErrorAction SilentlyContinue)) { Falla "Falta $t en el PATH" } }
Ok ("node " + (node --version) + " · " + ((aws --version) -split ' ')[0])

Paso 'Credenciales'
$id = aws sts get-caller-identity --output json | ConvertFrom-Json
if (-not $id.Account) { Falla 'Sin credenciales. Ejecuta: aws login' }
Ok ("Cuenta ****" + $id.Account.Substring($id.Account.Length - 4) + " · región $Region")

Paso 'Infraestructura: dependencias, typecheck, pruebas y synth'
Push-Location $Infra
Run npm @('ci', '--no-audit', '--no-fund')
Run npm @('run', 'build', '--', '--noEmit')
Run npx @('jest', '--silent')
$ctx = @()
if ($AlertEmail) { $ctx += @('-c', "alertEmail=$AlertEmail") }
if ($BudgetEmail) { $ctx += @('-c', "budgetEmail=$BudgetEmail") }
Run npx (@('cdk', 'synth', '--quiet') + $ctx)
Ok 'Typecheck, pruebas y synth correctos'

Paso 'Bootstrap de CDK'
$boot = aws cloudformation describe-stacks --stack-name CDKToolkit --region $Region --query 'Stacks[0].StackStatus' --output text 2>$null
if (-not $boot) { Run npx @('cdk', 'bootstrap', "aws://$($id.Account)/$Region") } else { Ok "Ya existe ($boot)" }

Paso 'Diferencias con lo desplegado (cdk diff)'
$ErrorActionPreference = 'Continue'   # PS 5.1 trata el stderr de cdk como error terminante
$diff = npx cdk diff $Stack --no-color @ctx 2>&1 | ForEach-Object { "$_" } | Out-String
$ErrorActionPreference = 'Stop'
Write-Host $diff
if ($diff -match 'may be replaced|requires replacement|\[-\] AWS::(DynamoDB::Table|Cognito::UserPool|S3::Bucket|CloudFront::Distribution)') {
    Write-Host '  El diff reemplaza o borra recursos con datos. Detenido.' -ForegroundColor Red
    Pop-Location; exit 2
}
Ok 'Sin reemplazos ni borrados de tablas, User Pool, buckets ni CloudFront'

if ($SoloVerificar) {
    Pop-Location
    Paso 'Frontend: build de verificación'
    Push-Location $Front
    Run npm @('ci', '--no-audit', '--no-fund')
    Run npx @('tsc', '--noEmit')
    Run node @('scripts/contrast.cjs')
    Pop-Location
    Ok 'Modo -SoloVerificar: no se desplegó nada.'
    exit 0
}

if (-not $Si) {
    $r = Read-Host '¿Desplegar estos cambios? (s/N)'
    if ($r -notin 's', 'S') { Pop-Location; Write-Host 'Cancelado.'; exit 0 }
}

Paso 'Despliegue (cdk deploy)'
Run npx (@('cdk', 'deploy', $Stack, '--require-approval', 'never', '--outputs-file', $OutputsFile) + $ctx)
Pop-Location
$o = (Get-Content $OutputsFile -Raw | ConvertFrom-Json).$Stack
Ok "API: $($o.ApiUrl)"
Ok "Sitio: $($o.CloudFrontUrl)"

Paso 'Frontend: variables, build y subida a S3'
Push-Location $Front
@("VITE_API_URL=$($o.ApiUrl)", "VITE_USER_POOL_ID=$($o.UserPoolId)", "VITE_USER_POOL_CLIENT_ID=$($o.UserPoolClientId)", "VITE_WS_URL=$($o.WebSocketUrl)") | Set-Content '.env.production' -Encoding ascii
Run npm @('ci', '--no-audit', '--no-fund')
if (Test-Path dist) { Remove-Item dist -Recurse -Force }
Run npm @('run', 'build')
$bundle = Get-ChildItem dist\assets -Filter 'index-*.js' | Select-Object -First 1
if (-not (Get-Content $bundle.FullName -Raw).Contains($o.ApiUrl)) { Falla 'El build no contiene VITE_API_URL' }
$b = $o.FrontendBucketName
# Archivos con hash: caché larga. Resto (index.html, manifest, robots, favicon): sin caché.
Run aws @('s3', 'cp', 'dist/assets', "s3://$b/assets", '--recursive', '--cache-control', 'public, max-age=31536000, immutable', '--only-show-errors')
foreach ($f in Get-ChildItem dist -File) {
    $type = switch ($f.Extension) { '.html' { 'text/html; charset=utf-8' } '.svg' { 'image/svg+xml' } '.webmanifest' { 'application/manifest+json' } '.txt' { 'text/plain; charset=utf-8' } default { 'application/octet-stream' } }
    Run aws @('s3', 'cp', $f.FullName, "s3://$b/$($f.Name)", '--cache-control', 'no-cache, no-store, must-revalidate', '--content-type', $type, '--only-show-errors')
}
# Borrar del bucket lo que ya no está en el build
$local = Get-ChildItem dist -Recurse -File | ForEach-Object { $_.FullName.Substring((Resolve-Path dist).Path.Length + 1).Replace('\', '/') }
$remote = (aws s3api list-objects-v2 --bucket $b --query 'Contents[].Key' --output text) -split '\s+'
foreach ($k in $remote) { if ($k -and $k -ne 'None' -and ($local -notcontains $k)) { Run aws @('s3', 'rm', "s3://$b/$k", '--only-show-errors'); Write-Host "  borrado: $k" } }
Pop-Location
Ok 'Frontend subido'

Paso 'Invalidación de CloudFront'
$dist = aws cloudformation describe-stack-resources --stack-name $Stack --region $Region --query "StackResources[?ResourceType=='AWS::CloudFront::Distribution'].PhysicalResourceId" --output text
$inv = aws cloudfront create-invalidation --distribution-id $dist --paths '/*' --query 'Invalidation.Id' --output text
Run aws @('cloudfront', 'wait', 'invalidation-completed', '--distribution-id', $dist, '--id', $inv)
Ok 'Invalidación completa'

if ($CargarSana) {
    Paso 'Incidente de Saña (copia archivada COEN n.º 1222, idempotente)'
    Push-Location $Infra
    $env:INCIDENTS_TABLE_NAME = 'trama-incidents'; $env:REGION = $Region
    Run npx @('tsx', 'scripts/loadSanaIncident.ts')
    Pop-Location
}

if ($CrearUsuarioAutoridad) {
    Paso 'Usuario de autoridades'
    $email = $AutoridadEmail
    # Sin contraseña por defecto: o la pasas con -AutoridadPassword, o se genera una al azar y se muestra una sola vez.
    $plain = $AutoridadPassword
    $generada = $false
    if (-not $plain) {
        $plain = 'A' + [guid]::NewGuid().ToString('N').Substring(0, 14) + 'z7!'
        $generada = $true
    }
    $temp = 'T' + [guid]::NewGuid().ToString('N').Substring(0, 12) + '9!'
    $existe = aws cognito-idp admin-get-user --region $Region --user-pool-id $o.UserPoolId --username $email 2>$null
    if (-not $existe) {
        Run aws @('cognito-idp', 'admin-create-user', '--region', $Region, '--user-pool-id', $o.UserPoolId, '--username', $email, '--user-attributes', "Name=email,Value=$email", 'Name=email_verified,Value=true', '--temporary-password', $temp, '--message-action', 'SUPPRESS', '--output', 'text')
    }
    Run aws @('cognito-idp', 'admin-set-user-password', '--region', $Region, '--user-pool-id', $o.UserPoolId, '--username', $email, '--password', $plain, '--permanent')
    # La cuenta de demo es SOLO de autoridad. trama-admin se asigna a mano a personas concretas.
    Run aws @('cognito-idp', 'admin-add-user-to-group', '--region', $Region, '--user-pool-id', $o.UserPoolId, '--username', $email, '--group-name', 'trama-autoridad')
    Ok "Usuario creado: $email (grupo trama-autoridad)"
    if ($generada) { Write-Host "  Contraseña generada (se muestra solo ahora, guárdala): $plain" -ForegroundColor Yellow }
    $plain = $null
}

Write-Host ""
Write-Host "Listo." -ForegroundColor Cyan
Write-Host "  Sitio:        $($o.CloudFrontUrl)"
Write-Host "  Autoridades:  $($o.CloudFrontUrl)/autoridades"
Write-Host "  API:          $($o.ApiUrl)"
Write-Host "Si ves la versión anterior, abre una ventana privada o usa Ctrl+F5."
