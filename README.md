# Trama

**Emergencias e inundaciones en un solo mapa, con su fuente a la vista.**

![Estado](https://img.shields.io/badge/estado-demo-orange) ![Región](https://img.shields.io/badge/AWS-us--east--2-232F3E) ![Hackathon](https://img.shields.io/badge/Kirothon-2026-007D71)

Piloto en Lambayeque, Perú · Hackathon Kirothon · AWS User Group Chiclayo

---

## 1. El problema

Durante El Niño costero, las lluvias intensas inundan calles y cortan vías en Lambayeque en pocas horas. La información queda dispersa: un reporte de INDECI, una incidencia vial, varios mensajes de vecinos. Quien necesita desplazarse no sabe qué es oficial, qué es reciente ni si dos avisos hablan del mismo hecho.

## 2. La solución

Trama reúne en una ficha por incidente los registros oficiales y los aportes de vecinos, y conserva el enlace a cada original.

- **Ciudadanos:** consultan el mapa y las fichas sin cuenta y pueden enviar un reporte con foto y ubicación.
- **Autoridades:** entran con Cognito a un panel para marcar reportes como atendidos o resueltos.

## 3. Demo

| Qué | Enlace | Estado |
|---|---|---|
| API pública de incidentes | `https://adu07ah5y1.execute-api.us-east-2.amazonaws.com/api/incidents` | Desplegada y probada |
| Ficha de ejemplo (Saña, COEN n.º 1222) | `.../api/incidents/sana-2026-12-07` | Desplegada y probada |
| Frontend en CloudFront | https://d3bprxm4jlko26.cloudfront.net | Sirve la versión anterior (AlertaNiño) |
| Rediseño Trama (preview) | https://preview-rjjp--alertanino.amplify.app | Preview en Amplify; su código aún no está en esta rama |

Ejemplos reales de respuesta: [`infra/examples/`](infra/examples/).

## 4. Arquitectura

```mermaid
flowchart LR
  U[Ciudadano / Autoridad] --> FE[Frontend React + Vite]
  FE -->|hosting| CF[CloudFront + S3 / Amplify preview]
  FE -->|HTTPS| API[API Gateway HTTP API]
  FE -->|login autoridades| COG[Cognito User Pool]
  COG -. JWT .-> API

  API -->|GET /api/incidents, /api/incidents/id| LI[Lambda listIncidents / getIncident]
  API -->|/reports, /presigned-url| LR[Lambda reportes]
  LI --> DI[(DynamoDB trama-incidents)]
  LR --> DR[(DynamoDB alertanino-reports)]
  LR --> S3P[(S3 fotos, privado)]
  LR -->|async| CL[Lambda classifyReport]
  CL --> DR
  CL -. opcional .-> BR[Amazon Bedrock]
  CL --> SNS[SNS alertas]

  EB[EventBridge Scheduler cada 30 min] --> PS[Lambda probeSinpad]
  PS -->|1 consulta pequeña| SINPAD[(SINPAD · INDECI)]
  PS --> CW[CloudWatch Logs]
```

| Pieza | Qué hace |
|---|---|
| **API Gateway HTTP API** | Rutas públicas de lectura y escritura de reportes. `PATCH /reports/{id}` exige JWT de Cognito. |
| **listIncidents / getIncident** | Lista paginada y ficha pública. Validan la entrada y devuelven solo campos públicos. |
| **trama-incidents (DynamoDB)** | Incidentes consolidados. Índices por departamento + fecha y por `slug`. Política `RETAIN`. |
| **alertanino-reports (DynamoDB)** | Reportes ciudadanos. |
| **Lambdas de reportes** | Crear, listar, cambiar estado y pedir URL firmada para subir fotos. |
| **classifyReport** | Asigna tipo y urgencia. Por reglas por defecto; Bedrock solo si se activa. |
| **probeSinpad + Scheduler** | Consulta SINPAD y deja en CloudWatch código HTTP, tiempo y cantidad de registros. Todavía no escribe en DynamoDB. |
| **Cognito** | Solo para el panel de autoridades. |

## 5. Estructura de carpetas

```
.
├── frontend/                 # React + Vite (mapa, fichas, reporte, panel)
├── infra/                    # AWS CDK (TypeScript): todo lo desplegado
│   ├── bin/infra.ts          # App CDK (región us-east-2)
│   ├── lib/alertanino-stack.ts
│   ├── lambda/
│   │   ├── handlers/         # listIncidents, getIncident, probeSinpad, reportes…
│   │   └── utils/            # incidentPublic (contrato), incidentUpsert, sinpad
│   ├── scripts/              # loadSanaIncident, testSinpad, writeExamples, seed
│   ├── test/                 # Jest: contrato, upsert, plantilla CDK
│   └── examples/             # Respuestas reales de la API y del sondeo SINPAD
├── backend/                  # Copia antigua de handlers (el CDK empaqueta infra/lambda)
├── SPEC.md                   # Especificación original
└── Plan_Proyecto_e_Implementacion_Trama.txt
```

## 6. Requisitos

- Node.js 22 o superior (las Lambdas corren en `nodejs22.x`)
- AWS CLI v2 con credenciales para la cuenta del proyecto
- AWS CDK v2 (se instala con `npm ci` en `infra/`; usar `npx cdk`)
- Cuenta AWS con el CDK bootstrap hecho en `us-east-2`

## 7. Variables de entorno

Solo nombres. Los valores salen de los outputs del stack y **nunca** se versionan (`.env*` está en `.gitignore`).

| Variable | Dónde | Para qué |
|---|---|---|
| `VITE_API_URL` | frontend (build) | URL base de la API Gateway |
| `VITE_USER_POOL_ID` | frontend (build) | User Pool de Cognito para el login de autoridades |
| `VITE_USER_POOL_CLIENT_ID` | frontend (build) | App client de Cognito |
| `ALERT_EMAIL` | infra (deploy) | Correo suscrito al tema SNS de alertas |
| `INCIDENTS_TABLE_NAME` | scripts | Tabla destino de `loadSanaIncident` |
| `REGION` | scripts / Lambdas | Región AWS (`us-east-2`) |

Contexto de CDK (`-c clave=valor` o `infra/cdk.json`): `sinpadSchedule` (`ENABLED`/`DISABLED`), `useBedrock` (`true`/`false`), `alertEmail`.

## 8. Cómo desplegar

```bash
cd infra
npm ci

# 1. Una sola vez por cuenta/región
npx cdk bootstrap aws://<ID_DE_CUENTA>/us-east-2

# 2. Validar
npm run build -- --noEmit
npx jest
npm run cdk -- synth

# 3. Revisar cambios ANTES de desplegar
npx cdk diff AlertaNinoStack
#    Detente si aparece reemplazo o borrado de tablas DynamoDB, el User Pool,
#    buckets con fotos o la distribución CloudFront.

# 4. Desplegar y guardar outputs (cdk-outputs*.json está en .gitignore)
npx cdk deploy AlertaNinoStack --require-approval never --outputs-file ../cdk-outputs.json

# 5. Cargar el incidente de ejemplo (idempotente)
INCIDENTS_TABLE_NAME=trama-incidents REGION=us-east-2 npx tsx scripts/loadSanaIncident.ts
```

**Scheduler de SINPAD.** Se activa con el contexto `sinpadSchedule`. Hoy está en `ENABLED` en `cdk.json` porque `trama-probeSinpad` respondió `outcome: "ok"` desde AWS. Para apagarlo, cambia el valor a `DISABLED` y vuelve a desplegar. Antes de encenderlo en otra cuenta, invoca la Lambda a mano:

```bash
aws lambda invoke --function-name trama-probeSinpad --region us-east-2 out.json && cat out.json
```

## 9. Contrato de la API

### `GET /api/incidents`

| Parámetro | Valores | Notas |
|---|---|---|
| `dept` | nombre del departamento, p. ej. `Lambayeque` | Usa el índice por departamento |
| `category` | `emergencia` · `aviso` · `pendiente` | |
| `limit` | entero 1–100 (por defecto 50) | Por encima de 100 se recorta a 100 |
| `nextToken` | cursor de la página anterior | Solo vale con los mismos filtros |

Respuesta `200`:

```json
{
  "items": [
    {
      "incidentId": "sana-2026-12-07",
      "slug": "sana-2026-12-07",
      "category": "emergencia",
      "title": "Lluvias intensas — Saña",
      "departamento": "Lambayeque",
      "status": "sin_datos",
      "backing": "registro_oficial",
      "eventDate": "2026-12-07T11:30:00-05:00",
      "lat": -6.898,
      "lng": -79.594,
      "coordPrecision": "3 decimales (~110 m)",
      "isDemo": true
    }
  ],
  "count": 1,
  "nextToken": null
}
```

Con `category`, una página puede traer menos de `limit` ítems y aun así tener `nextToken`.

### `GET /api/incidents/{id}`

`{id}` es el `incidentId` o el `slug`. Devuelve la ficha con `sources`, `citizenObservations`, `history` y `relatedIncidentIds`. Ejemplo completo: [`infra/examples/incident-detail.json`](infra/examples/incident-detail.json).

### Errores

| Código | Cuándo | Cuerpo |
|---|---|---|
| `400` | filtro, `limit`, cursor o id inválido | `{"error":"category inválida: usa una de emergencia, aviso, pendiente."}` |
| `404` | el incidente no existe | `{"error":"Incidente no encontrado"}` |
| `401` | `PATCH /reports/{id}` sin token | `{"message":"Unauthorized"}` |

## 10. Pruebas

```bash
cd infra
npx jest                          # 36 pruebas: validación, contrato, privacidad, upsert, plantilla CDK
npx tsx scripts/testSinpad.ts     # una consulta a SINPAD desde tu equipo
npx tsx scripts/writeExamples.ts  # regenera examples/generated/ desde el código
```

Las pruebas no necesitan AWS: DynamoDB se reemplaza por una tabla en memoria que evalúa las mismas condiciones.

## 11. Seguridad y privacidad

**Público:** el mapa, la lista y las fichas de `/api/incidents`. Las fichas se arman con una lista blanca de campos y las coordenadas se redondean a 3 decimales (unos 110 m).

**No sale en `/api/incidents`:** autor de una observación, correo, IP, identificador de dispositivo, notas internas, clave de la foto, metadatos de imagen (EXIF), GPS exacto, versión interna y metadatos de carga.

**Fotos:** se guardan en un bucket S3 privado (`BLOCK_ALL`), sin copia pública. El navegador recomprime la foto antes de subirla con `browser-image-compression`, que por defecto no conserva EXIF. Esto último no está cubierto por una prueba propia.

**Autenticación:** Cognito se usa solo en el panel de autoridades. `PATCH /reports/{id}` exige JWT; sin token responde 401.

**Pendiente de corregir:** `GET /reports` es público y devuelve coordenadas exactas, descripción y `photoKey` de cada reporte ciudadano. El frontend lo usa hoy para el mapa, así que hay que reemplazarlo por una vista pública con coordenadas aproximadas antes de usarlo con datos reales.

## 12. Limitaciones

- **Clasificación por reglas.** Por defecto `classifyReport` usa palabras clave, no IA. Bedrock solo corre con `-c useBedrock=true`, y depende de tener acceso al modelo y cuota en la región.
- **SINPAD puede fallar.** Desde AWS respondió (HTTP 200, 1,8 s, 3 registros). Desde el equipo local del desarrollo la conexión se cortó a los 10,7 s. Si la fuente no responde, se usa la copia archivada del reporte COEN n.º 1222. El sondeo todavía **no crea incidentes**: solo registra si la fuente responde.
- **Las zonas del mapa son estimaciones.** Son círculos alrededor de los reportes y no reemplazan los avisos de SENAMHI ni de INDECI.
- **Datos de muestra.** Las observaciones ciudadanas del incidente de Saña son simuladas y llevan `label: "Ejemplo"`. La ficha marca `isDemo: true`.
- **Un solo incidente cargado.** No hay correlación automática entre fuentes todavía.
- **`deploy.ps1`** viene de la versión anterior y no se verificó en esta etapa.

## 13. Hoja de ruta

1. Convertir el sondeo SINPAD en ingesta: normalizar registros y crear o actualizar incidentes con `upsertIncident`.
2. Reemplazar `GET /reports` público por una vista con coordenadas aproximadas.
3. Llevar el rediseño Trama (preview en Amplify) a una rama y conectar el mapa a `/api/incidents`.
4. Correlación explicable entre registros (lugar, fecha y tipo) con ejemplos que queden separados.
5. Segunda fuente oficial (SENAMHI) tras comprobar su acceso.

## 14. Equipo y licencia

- **Equipo:** participantes de la Hackathon Kirothon 2026, AWS User Group Chiclayo. *Por completar con los nombres del equipo.*
- **Licencia:** sin definir. El repositorio todavía no tiene archivo `LICENSE`.
