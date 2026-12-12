<div align="center">

<img src="readme-assets/banner.svg" width="100%" alt="Trama">

### Trama — Spec del producto (versión inicial del hackathon)

Especificación inicial del hackathon (requisitos EARS). Se conserva como registro; el estado actual está en el README.

![Documento](https://img.shields.io/badge/documento-spec%20inicial-12303F) ![Formato](https://img.shields.io/badge/requisitos-EARS-007D71)

[README principal](README.md) · [Tareas](TASKS.md)

</div>

<img src="readme-assets/divider.svg" width="100%" alt="">

> Hackathon Kirothon · AWS User Group Chiclayo · Fenómeno El Niño Perú

<img src="readme-assets/divider.svg" width="100%" alt="">

> [!NOTE]
> Este documento es la versión inicial del hackathon. Algunas decisiones cambiaron después (por ejemplo, la clasificación usa reglas por defecto y Bedrock es opcional). El [README](README.md) describe lo que está desplegado.

## 🎯 1. Visión

Plataforma serverless en AWS que permite a ciudadanos reportar incidentes de inundación (texto + foto + ubicación GPS) desde el celular, clasifica cada reporte automáticamente con IA (Amazon Bedrock), y muestra un mapa en vivo a las autoridades con alertas automáticas por SMS/email cuando se acumula un clúster de incidentes críticos.

<img src="readme-assets/divider.svg" width="100%" alt="">

## 📋 2. Requisitos — Formato EARS

### 2.1 Reporte ciudadano

| ID | Enunciado EARS |
|----|----------------|
| R01 | WHEN un ciudadano abre la app, the system SHALL mostrar un formulario con campos: descripción (texto), foto (opcional, comprimida en cliente a ≤ 300 KB), y coordenadas GPS obtenidas del navegador. |
| R02 | WHEN el ciudadano envía el formulario, the system SHALL obtener una URL prefirmada de S3 (si hay foto), subir la foto directamente desde el cliente y luego llamar a POST /reports con los metadatos. |
| R03 | WHILE el formulario se envía, the system SHALL mostrar un indicador de progreso y deshabilitar el botón de envío para evitar duplicados. |
| R04 | WHERE la señal es baja, the system SHALL completar la subida con reintentos automáticos (máx 3) y notificar al usuario si falla definitivamente. |
| R05 | WHEN el reporte se registra exitosamente, the system SHALL mostrar un mensaje de confirmación con ID de reporte. |

### 2.2 Clasificación con IA

| ID | Enunciado EARS |
|----|----------------|
| A01 | WHEN se crea un nuevo reporte, the system SHALL invocar Amazon Bedrock (Claude 3 Haiku) de forma asíncrona para clasificarlo. |
| A02 | The system SHALL extraer del modelo: `type` (inundacion / puente_dañado / persona_en_riesgo / corte_vial / otro), `urgency` (entero 1–5, donde 5 es crítico) y `summary` (máx 80 caracteres en español). |
| A03 | WHEN la clasificación completa, the system SHALL actualizar el ítem en DynamoDB con los campos de IA y cambiar `status` a `classified`. |
| A04 | IF el modelo no responde en 10 s, the system SHALL guardar `type=otro`, `urgency=3`, `summary="Pendiente de clasificación"` y registrar el error en CloudWatch. |

### 2.3 Panel de autoridades

| ID | Enunciado EARS |
|----|----------------|
| P01 | WHEN una autoridad accede al panel, the system SHALL requerir autenticación vía Cognito (email + contraseña). |
| P02 | WHEN la autoridad está autenticada, the system SHALL mostrar un mapa Leaflet + OpenStreetMap centrado en Chiclayo con markers coloreados por urgencia (verde 1-2, amarillo 3, rojo 4-5). |
| P03 | The system SHALL mostrar una lista lateral de reportes ordenados por urgencia DESC, con filtros por: estado (nuevo / atendido / resuelto), tipo y rango de fechas. |
| P04 | WHEN la autoridad hace clic en un reporte, the system SHALL mostrar: descripción, foto (si existe), urgencia, tipo, resumen IA, coordenadas y tiempo transcurrido. |
| P05 | WHEN la autoridad cambia el estado de un reporte, the system SHALL actualizarlo en DynamoDB en ≤ 2 s y reflejar el cambio en el mapa sin recargar la página. |
| P06 | The system SHALL refrescar la lista de reportes cada 30 s automáticamente. |

### 2.4 Alertas SNS

| ID | Enunciado EARS |
|----|----------------|
| S01 | WHEN se clasifican 3 o más reportes con urgency ≥ 4 en un radio de 2 km en los últimos 30 minutos, the system SHALL publicar una alerta en el topic SNS `alertanino-critical`. |
| S02 | The system SHALL incluir en la alerta: número de reportes, zona aproximada, lista de IDs y resumen. |
| S03 | El topic SNS SHALL tener al menos una suscripción email configurada al desplegar (variable de entorno `ALERT_EMAIL`). |

### 2.5 No funcionales

| ID | Enunciado |
|----|-----------|
| NF01 | Tiempo de respuesta de POST /reports ≤ 3 s (p95), excluyendo subida de foto. |
| NF02 | La app ciudadana DEBE funcionar en dispositivos Android con Chrome y red 3G. |
| NF03 | Costo estimado en hackathon (< 500 reportes): < USD 1. |
| NF04 | Sin secretos en código fuente; credenciales solo vía IAM roles y variables de entorno. |
| NF05 | Toda la infraestructura reproducible con `cdk deploy`. |

<img src="readme-assets/divider.svg" width="100%" alt="">

## 3. Arquitectura

```
┌─────────────────────────────────────────────────────────────────────┐
│  Ciudadano (móvil/web)          Autoridad (web)                     │
│       │                               │                             │
│  React + Vite (S3 + CloudFront)       │                             │
│       │  PUT foto → S3 presigned URL  │                             │
│       │  POST /reports ──────────────►│                             │
└───────┼───────────────────────────────┼─────────────────────────────┘
        │                               │
        ▼                               ▼
  API Gateway HTTP API (us-east-1)
        │
        ├─ POST /reports         → Lambda: createReport
        ├─ GET  /reports         → Lambda: listReports
        ├─ PATCH /reports/{id}   → Lambda: updateReport  (Cognito JWT auth)
        └─ GET  /presigned-url   → Lambda: getPresignedUrl
                │
                ▼
         DynamoDB: reports
         (PK: reportId, GSI: status-createdAt, GSI: urgency-createdAt)
                │
                ▼
         Lambda: classifyReport  (invocado async por createReport)
                │
                ├─ Amazon Bedrock (Claude 3 Haiku)
                ├─ Actualiza DynamoDB
                └─ Evalúa clúster → SNS: alertanino-critical

         S3 Bucket: alertanino-photos (fotos originales)

         Cognito User Pool + App Client (panel autoridades)
```

### Decisiones de diseño (supuestos)

| Decisión | Elección | Razón |
|----------|----------|-------|
| Modelo Bedrock | Claude 3 Haiku | Más barato y rápido; suficiente para clasificación estructurada |
| Invocación classify | Async (Lambda→Lambda invoke async) | No bloquea al ciudadano; p95 < 3 s en crear reporte |
| Clúster de alerta | Scan DynamoDB filtrado por tiempo | Simple para MVP; sin geolibrerías en backend |
| Auth panel | Cognito User Pool + JWT authorizer en API GW | Sin setup largo; Cognito Hosted UI no requerido (login propio en React) |
| Frontend deploy | S3 + CloudFront (CDK BucketDeployment) | Control explícito; sin costo Amplify Hosting |
| Fotos | S3 presigned PUT URL generada por Lambda | Cliente sube directo a S3; Lambda no procesa binarios |
| Compresión fotos | browser-image-compression en cliente | Sin costo; funciona offline-first |

<img src="readme-assets/divider.svg" width="100%" alt="">

## 4. Contrato de API (OpenAPI simplificado)

### POST /reports
**Cuerpo (JSON):**
```json
{
  "description": "string (1-500 chars)",
  "latitude": "number",
  "longitude": "number",
  "photoKey": "string | null"
}
```
**Respuesta 201:**
```json
{
  "reportId": "uuid",
  "status": "new",
  "createdAt": "ISO8601"
}
```

### GET /reports
**Query params:** `status`, `type`, `urgencyMin`, `limit` (default 50), `lastKey` (paginación)
**Respuesta 200:**
```json
{
  "items": [
    {
      "reportId": "uuid",
      "description": "string",
      "latitude": "number",
      "longitude": "number",
      "photoKey": "string | null",
      "status": "new | classified | attended | resolved",
      "type": "inundacion | puente_dañado | persona_en_riesgo | corte_vial | otro",
      "urgency": "1-5",
      "summary": "string",
      "createdAt": "ISO8601",
      "updatedAt": "ISO8601"
    }
  ],
  "lastKey": "string | null"
}
```

### PATCH /reports/{id}  🔒 Cognito JWT
**Cuerpo:**
```json
{ "status": "attended | resolved" }
```
**Respuesta 200:** ítem actualizado

### GET /presigned-url
**Query params:** `filename`, `contentType`
**Respuesta 200:**
```json
{
  "uploadUrl": "https://...",
  "photoKey": "photos/uuid-filename"
}
```

<img src="readme-assets/divider.svg" width="100%" alt="">

## 5. Modelo de datos — DynamoDB

**Tabla:** `alertanino-reports`

| Atributo | Tipo | Descripción |
|----------|------|-------------|
| `reportId` | S (PK) | UUID v4 |
| `createdAt` | S (SK) | ISO8601 |
| `description` | S | Texto del ciudadano |
| `latitude` | N | GPS |
| `longitude` | N | GPS |
| `photoKey` | S? | Key en S3 |
| `status` | S | `new` / `classified` / `attended` / `resolved` |
| `type` | S? | Categoría IA |
| `urgency` | N? | 1-5 |
| `summary` | S? | Resumen IA |
| `updatedAt` | S | ISO8601 |

**GSI 1:** `status-createdAt-index` (PK: status, SK: createdAt) — listar por estado
**GSI 2:** `urgency-createdAt-index` (PK: urgency, SK: createdAt) — alertas por urgencia

<img src="readme-assets/divider.svg" width="100%" alt="">

## 6. Lista de tareas (bloques paralelos)

### Bloque A — Infra CDK
- [x] A1: Proyecto CDK base (`cdk init`, tsconfig, estructura)
- [ ] A2: Stack: DynamoDB tabla + GSIs
- [ ] A3: Stack: S3 bucket fotos + política CORS
- [ ] A4: Stack: Cognito User Pool + App Client
- [ ] A5: Stack: SNS topic + suscripción email
- [ ] A6: Stack: API Gateway HTTP API + rutas + JWT authorizer
- [ ] A7: Stack: S3 bucket frontend + CloudFront distribution
- [ ] A8: Stack: Lambda functions (NodejsFunction con esBuild)

### Bloque B — Backend Lambdas
- [ ] B1: `createReport` — valida, escribe DynamoDB, invoca classify async
- [ ] B2: `listReports` — query DynamoDB con filtros y paginación
- [ ] B3: `updateReport` — PATCH status (autoridades)
- [ ] B4: `getPresignedUrl` — genera PUT URL firmada de S3
- [ ] B5: `classifyReport` — llama Bedrock, actualiza DynamoDB, evalúa clúster SNS

### Bloque C — Frontend ciudadano
- [ ] C1: React + Vite base + Tailwind CSS
- [ ] C2: Formulario de reporte (descripción + GPS + foto)
- [ ] C3: Compresión de imagen cliente (browser-image-compression)
- [ ] C4: Subida directa a S3 presigned URL + POST /reports
- [ ] C5: Pantalla de confirmación

### Bloque D — Frontend panel autoridades
- [ ] D1: Login Cognito (formulario propio, Amplify Auth o fetch directo)
- [ ] D2: Mapa Leaflet + markers por urgencia
- [ ] D3: Lista lateral con filtros
- [ ] D4: Modal detalle de reporte + cambio de estado
- [ ] D5: Polling cada 30 s

### Bloque E — Datos demo + scripts
- [ ] E1: Script seed 30 reportes realistas de Chiclayo (coordenadas reales)
- [ ] E2: Script `deploy.sh` completo (cdk deploy + build frontend + sync S3)
- [ ] E3: README con arquitectura y pasos
- [ ] E4: Guion demo 3 minutos

<img src="readme-assets/divider.svg" width="100%" alt="">

## 7. Prioridad MVP

1. **POST /reports** → reporte llega a DynamoDB ✅
2. **classifyReport** → Bedrock clasifica y actualiza ✅
3. **GET /reports** → panel muestra reportes en mapa ✅
4. **SNS alert** → email cuando hay clúster crítico ✅
5. Auth Cognito, fotos, filtros — post-MVP pero incluidos

<img src="readme-assets/divider.svg" width="100%" alt="">

## 8. Supuestos documentados

| # | Supuesto |
|---|----------|
| 1 | Email para alertas SNS se pasa como variable de entorno `ALERT_EMAIL` al hacer `cdk deploy` |
| 2 | El usuario de Cognito para la demo se crea manualmente con `aws cognito-idp admin-create-user` tras el primer deploy |
| 3 | Bedrock Claude 3 Haiku ya tiene acceso habilitado en us-east-1 (se activa en la consola antes del hackathon) |
| 4 | Fotos comprimidas a ≤ 300 KB en cliente; sin procesamiento backend |
| 5 | Clúster de alerta: consulta simple en DynamoDB por urgency ≥ 4 y createdAt en últimos 30 min; sin cálculo geoespacial real (suficiente para MVP) |
| 6 | Un solo stage de deploy (`prod`); sin ambientes separados |
| 7 | CloudFront usa OAC (Origin Access Control) para acceder al bucket S3 del frontend |

<div align="center">

<img src="readme-assets/divider.svg" width="100%" alt="">

[Volver al README principal](README.md)

</div>
