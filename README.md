# 🌊 AlertaNiño

**Plataforma de respuesta ante emergencias por inundaciones del Fenómeno El Niño**

Hackathon Kirothon · AWS User Group Chiclayo · 2026

---

## Arquitectura

```
┌──────────────────────────────────────────────────────────────────┐
│  Ciudadano (móvil/3G)              Autoridad (web)               │
│      │                                   │                       │
│      └──────────────────┬────────────────┘                       │
│                         ▼                                        │
│            S3 + CloudFront (React + Vite)                        │
│               │  PUT foto presigned URL                          │
│               │  REST API calls                                  │
└───────────────┼──────────────────────────────────────────────────┘
                │
                ▼
    API Gateway HTTP API (us-east-1)
         │
         ├─ POST /reports         → Lambda: createReport
         ├─ GET  /reports         → Lambda: listReports
         ├─ PATCH /reports/{id}   → Lambda: updateReport  🔒 JWT
         └─ GET  /presigned-url   → Lambda: getPresignedUrl
                │
                ├─ DynamoDB: alertanino-reports
                │   (GSI: status-createdAt, urgency-createdAt)
                │
                ├─ Lambda: classifyReport (async)
                │   └─ Amazon Bedrock (Claude 3 Haiku)
                │   └─ SNS: alertanino-critical  → email/SMS
                │
                └─ S3: alertanino-photos (fotos originales)

    Cognito User Pool → JWT authorizer (solo panel autoridades)
```

## Stack técnico

| Capa | Tecnología |
|------|-----------|
| IaC | AWS CDK TypeScript |
| Frontend | React 18 + Vite + Tailwind CSS |
| API | API Gateway HTTP API |
| Compute | Lambda Node.js 20 (ARM64) |
| DB | DynamoDB PAY_PER_REQUEST |
| Storage | S3 + presigned URLs |
| IA | Amazon Bedrock (Claude 3 Haiku) |
| Auth | Amazon Cognito |
| Alertas | Amazon SNS (email) |
| Mapa | Leaflet + OpenStreetMap |
| Región | us-east-1 |

## Requisitos previos

- AWS CLI configurado con permisos de administrador
- Node.js 20+
- PowerShell 7+ (Windows) o adaptar `deploy.ps1`
- Claude 3 Haiku habilitado en Bedrock Model Access → us-east-1

## Despliegue rápido

```powershell
# Desde la raíz del proyecto
.\deploy.ps1 -AlertEmail "tumail@example.com"
```

El script hace todo:
1. CDK bootstrap (si es primera vez)
2. `cdk deploy` del stack completo
3. Build del frontend con variables de entorno correctas
4. Sync a S3 + invalidación CloudFront
5. (Opcional) Seed de 30 reportes de demo
6. (Opcional) Crear usuario de autoridades

## Despliegue manual paso a paso

```bash
# 1. Instalar dependencias infra
cd infra && npm install

# 2. Bootstrap CDK
cdk bootstrap aws://ACCOUNT_ID/us-east-1

# 3. Deploy
ALERT_EMAIL=tumail@example.com cdk deploy AlertaNinoStack --outputs-file ../cdk-outputs.json

# 4. Build frontend (con valores del output)
cd ../frontend
cat > .env.production << EOF
VITE_API_URL=<ApiUrl del output>
VITE_USER_POOL_ID=<UserPoolId del output>
VITE_USER_POOL_CLIENT_ID=<UserPoolClientId del output>
EOF

npm install && npm run build

# 5. Deploy frontend
aws s3 sync dist/ s3://<FrontendBucketName>/ --delete

# 6. Seed datos de demo
cd ../backend
TABLE_NAME=alertanino-reports REGION=us-east-1 npx tsx scripts/seed.ts

# 7. Crear usuario autoridades
aws cognito-idp admin-create-user \
  --user-pool-id <UserPoolId> \
  --username autoridad@chiclayo.gob.pe \
  --user-attributes Name=email,Value=autoridad@chiclayo.gob.pe Name=email_verified,Value=true \
  --temporary-password "Temp1234!" \
  --message-action SUPPRESS

aws cognito-idp admin-set-user-password \
  --user-pool-id <UserPoolId> \
  --username autoridad@chiclayo.gob.pe \
  --password "MiClave2026!" \
  --permanent
```

## Estructura del proyecto

```
alertanino/
├── SPEC.md                   # Requisitos y diseño completo
├── deploy.ps1                # Script de deploy automático
├── infra/                    # CDK (TypeScript)
│   ├── bin/infra.ts
│   └── lib/alertanino-stack.ts
├── backend/                  # Lambda handlers
│   ├── src/
│   │   ├── handlers/
│   │   │   ├── createReport.ts
│   │   │   ├── listReports.ts
│   │   │   ├── updateReport.ts
│   │   │   ├── getPresignedUrl.ts
│   │   │   └── classifyReport.ts
│   │   └── utils/
│   │       ├── dynamo.ts
│   │       └── response.ts
│   └── scripts/seed.ts       # 30 reportes de demo
└── frontend/                 # React + Vite
    └── src/
        ├── pages/
        │   ├── CitizenForm.tsx
        │   └── AuthorityPanel.tsx
        └── types.ts
```

## API Reference

| Método | Ruta | Auth | Descripción |
|--------|------|------|-------------|
| POST | /reports | No | Crear reporte ciudadano |
| GET | /reports | No | Listar reportes (filtros: status, type, urgencyMin) |
| PATCH | /reports/{id} | JWT | Actualizar estado (autoridades) |
| GET | /presigned-url | No | Obtener URL para subir foto |

## Costos estimados (hackathon <500 reportes)

| Servicio | Estimado |
|----------|----------|
| Lambda (500 invocaciones) | < $0.01 |
| DynamoDB (PAY_PER_REQUEST) | < $0.01 |
| API Gateway HTTP | < $0.01 |
| Bedrock Claude 3 Haiku | ~$0.05 |
| S3 (fotos + frontend) | < $0.01 |
| CloudFront | Tier gratuito |
| SNS | Tier gratuito |
| **Total** | **< $0.10** |

## Guion de demo (3 minutos)

### Minuto 1: El problema
> "Estamos en Chiclayo, Perú. El Fenómeno El Niño llega y en horas las calles se inunden. Las autoridades no saben qué está pasando, dónde está el problema más grave, ni quién necesita ayuda urgente."

> "AlertaNiño resuelve eso. Voy a mostrarlo en vivo."

### Minuto 2: Reporte ciudadano + IA
1. Abrir app en celular (CloudFront URL)
2. Tocar **Reportar Incidente**
3. Escribir: *"Familia atrapada en techo por inundación, Av. Bolognesi 345, agua hasta 1 metro"*
4. GPS se activa automáticamente
5. Tocar **Enviar Reporte** → confirmación en segundos
6. "En segundo plano, Bedrock con Claude 3 Haiku ya clasificó esto: persona_en_riesgo, urgencia 5."

### Minuto 3: Panel autoridades + alerta
1. Abrir **Panel Autoridades**
2. Ingresar con credenciales demo
3. El mapa muestra el reporte como punto rojo grande en Chiclayo
4. Hacer clic en el punto → ver resumen IA, coordenadas, foto
5. Cambiar estado a **Atendido** → el punto cambia de color
6. Mostrar inbox: si hay 3+ reportes críticos en 30 min, llegó un email de SNS con alerta
7. "Todo desplegado en AWS, 100% serverless, costo de demo bajo un dólar."

## Notas de arquitectura

- **Sin servers**: Lambda escala a cero cuando no hay incidentes.
- **Sin señal**: la app usa GPS del navegador y reintenta la subida hasta 3 veces.
- **IA asíncrona**: el ciudadano recibe confirmación inmediata; la clasificación ocurre en background (< 3 s normalmente).
- **Alertas inteligentes**: SNS solo se activa cuando hay un clúster real de incidentes críticos, no por cada reporte.
- **Auth mínima**: el reporte ciudadano es anónimo (sin login); solo el panel de autoridades requiere Cognito.
