# ============================================================
# AlertaNiño — Script de despliegue completo
# Uso: .\deploy.ps1 -AlertEmail "tumail@example.com"
# ============================================================
param(
    [Parameter(Mandatory=$false)]
    [string]$AlertEmail = "alertanino@example.com"
)

$ErrorActionPreference = "Stop"

Write-Host ""
Write-Host "🌊 AlertaNiño — Deploy" -ForegroundColor Cyan
Write-Host "================================" -ForegroundColor Cyan
Write-Host ""

# 1. Verificar AWS CLI
Write-Host "→ Verificando credenciales AWS..." -ForegroundColor Yellow
$identity = aws sts get-caller-identity --output json | ConvertFrom-Json
Write-Host "  Cuenta: $($identity.Account) | Usuario: $($identity.Arn)" -ForegroundColor Green

# 2. CDK Bootstrap (si no está hecho)
Write-Host ""
Write-Host "→ Bootstrap CDK (si necesario)..." -ForegroundColor Yellow
Set-Location "$PSScriptRoot\infra"
cdk bootstrap "aws://$($identity.Account)/us-east-1" --no-rollback 2>&1 | Out-Null
Write-Host "  Bootstrap OK" -ForegroundColor Green

# 3. Deploy infraestructura
Write-Host ""
Write-Host "→ Desplegando infraestructura (CDK)..." -ForegroundColor Yellow
$env:ALERT_EMAIL = $AlertEmail
cdk deploy AlertaNinoStack --require-approval never --outputs-file ../cdk-outputs.json
Write-Host "  Infra desplegada OK" -ForegroundColor Green

# 4. Leer outputs
Write-Host ""
Write-Host "→ Leyendo outputs del stack..." -ForegroundColor Yellow
$outputs = Get-Content "$PSScriptRoot\cdk-outputs.json" | ConvertFrom-Json
$stack = $outputs.AlertaNinoStack

$apiUrl = $stack.ApiUrl
$frontendBucket = $stack.FrontendBucketName
$cloudFrontUrl = $stack.CloudFrontUrl
$userPoolId = $stack.UserPoolId
$userPoolClientId = $stack.UserPoolClientId

Write-Host "  API URL: $apiUrl" -ForegroundColor Green
Write-Host "  Frontend URL: $cloudFrontUrl" -ForegroundColor Green
Write-Host "  User Pool: $userPoolId" -ForegroundColor Green

# 5. Crear .env para el frontend
Write-Host ""
Write-Host "→ Configurando frontend con variables de entorno..." -ForegroundColor Yellow
Set-Location "$PSScriptRoot\frontend"
@"
VITE_API_URL=$apiUrl
VITE_USER_POOL_ID=$userPoolId
VITE_USER_POOL_CLIENT_ID=$userPoolClientId
"@ | Set-Content .env.production
Write-Host "  .env.production creado" -ForegroundColor Green

# 6. Build frontend
Write-Host ""
Write-Host "→ Instalando dependencias del frontend..." -ForegroundColor Yellow
npm install --silent
Write-Host "→ Construyendo frontend..." -ForegroundColor Yellow
npm run build
Write-Host "  Build OK" -ForegroundColor Green

# 7. Sync S3
Write-Host ""
Write-Host "→ Sincronizando frontend con S3..." -ForegroundColor Yellow
aws s3 sync dist/ "s3://$frontendBucket/" --delete --cache-control "max-age=86400" 2>&1 | Out-Null
# index.html sin cache
aws s3 cp dist/index.html "s3://$frontendBucket/index.html" --cache-control "no-cache" 2>&1 | Out-Null
Write-Host "  Frontend sincronizado OK" -ForegroundColor Green

# 8. Invalidar CloudFront
Write-Host ""
Write-Host "→ Invalidando caché CloudFront..." -ForegroundColor Yellow
$distId = aws cloudfront list-distributions --query "DistributionList.Items[?Origins.Items[0].DomainName.contains(@,'$frontendBucket')].Id" --output text
if ($distId) {
    aws cloudfront create-invalidation --distribution-id $distId --paths "/*" --output json | Out-Null
    Write-Host "  Caché invalidado OK" -ForegroundColor Green
}

# 9. Seed datos de demo (opcional)
$seedData = Read-Host "→ ¿Cargar datos de demo? (s/N)"
if ($seedData -eq "s" -or $seedData -eq "S") {
    Write-Host "→ Cargando seed de datos..." -ForegroundColor Yellow
    Set-Location "$PSScriptRoot\backend"
    if (-not (Test-Path node_modules)) { npm install --silent }
    $env:TABLE_NAME = "alertanino-reports"
    $env:REGION = "us-east-1"
    npx tsx scripts/seed.ts
    Write-Host "  Seed OK" -ForegroundColor Green
}

# 10. Crear usuario de autoridad para demo
$createUser = Read-Host "→ ¿Crear usuario de autoridades para demo? (s/N)"
if ($createUser -eq "s" -or $createUser -eq "S") {
    $demoEmail = Read-Host "  Email del usuario"
    $demoPassword = Read-Host "  Contraseña (mín 8 chars, 1 número)"
    aws cognito-idp admin-create-user `
        --user-pool-id $userPoolId `
        --username $demoEmail `
        --user-attributes Name=email,Value=$demoEmail Name=email_verified,Value=true `
        --temporary-password "Temp1234!" `
        --message-action SUPPRESS | Out-Null
    aws cognito-idp admin-set-user-password `
        --user-pool-id $userPoolId `
        --username $demoEmail `
        --password $demoPassword `
        --permanent | Out-Null
    Write-Host "  Usuario creado: $demoEmail" -ForegroundColor Green
}

Write-Host ""
Write-Host "🎉 ¡Deploy completo!" -ForegroundColor Cyan
Write-Host ""
Write-Host "URLs:" -ForegroundColor White
Write-Host "  🌐 App ciudadanos:  $cloudFrontUrl" -ForegroundColor Green
Write-Host "  🗺️  Panel autoridades: $cloudFrontUrl (clic en 'Panel Autoridades')" -ForegroundColor Green
Write-Host "  🔗 API:             $apiUrl" -ForegroundColor Green
Write-Host ""
Write-Host "Próximos pasos:" -ForegroundColor Yellow
Write-Host "  1. Confirmar suscripción al email de alertas SNS ($AlertEmail)" -ForegroundColor White
Write-Host "  2. Habilitar Claude 3 Haiku en Bedrock us-east-1 si no está activo" -ForegroundColor White
Write-Host ""
