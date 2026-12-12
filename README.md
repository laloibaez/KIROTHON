<div align="center">

<img src="./readme-assets/banner.svg" width="100%" alt="Trama: emergencias e inundaciones en un solo mapa">

**Emergencias e inundaciones en un solo mapa, con su fuente a la vista.**

![Estado](https://img.shields.io/badge/estado-listo%20para%20presentar-007D71?style=for-the-badge) ![Región](https://img.shields.io/badge/AWS-us--east--2-232F3E?style=for-the-badge&logo=amazonaws) ![Pruebas](https://img.shields.io/badge/pruebas-192%20pasan-007D71?style=for-the-badge) ![Licencia](https://img.shields.io/badge/licencia-MIT-12303F?style=for-the-badge)

![React](https://img.shields.io/badge/React-Vite-61DAFB?logo=react&logoColor=white) ![CDK](https://img.shields.io/badge/AWS_CDK-TypeScript-FF9900?logo=amazonaws&logoColor=white) ![Lambda](https://img.shields.io/badge/Lambda-Node.js_22-FF9900?logo=awslambda&logoColor=white) ![DynamoDB](https://img.shields.io/badge/DynamoDB-4053D6?logo=amazondynamodb&logoColor=white) ![Cognito](https://img.shields.io/badge/Cognito-DD344C?logo=amazonaws&logoColor=white)

Piloto en Lambayeque, Perú · Hackathon Kirothon · AWS User Group Chiclayo

[**Abrir el sitio**](https://d3bprxm4jlko26.cloudfront.net) · [**Ver el mapa**](https://d3bprxm4jlko26.cloudfront.net/mapa) · [**Guion de demo**](docs/guion-demo.md)

</div>

> [!NOTE]
> Trama muestra la fuente de cada dato. Lo que no tiene fuente oficial vigente se etiqueta como «Ejemplo» o «Modo demo».

<br>

<div align="center"><img src="./readme-assets/carousel.svg" width="100%" alt="Funciones de Trama: mapa, reporte con foto, panel de autoridades, alertas en vivo, búsqueda de lugares y guía Qué hacer"></div>

<img src="./readme-assets/divider.svg" width="100%" alt="">

## 🌊 1. El problema

Durante El Niño costero, las lluvias intensas inundan calles y cortan vías en Lambayeque en pocas horas. La información queda dispersa: un registro de INDECI, una incidencia vial, varios mensajes de vecinos. Quien necesita desplazarse no sabe qué es oficial, qué es reciente ni si dos avisos hablan del mismo hecho.

<img src="./readme-assets/divider.svg" width="100%" alt="">

## 🧭 2. La solución

Trama reúne en una ficha por incidente los registros oficiales y los aportes de vecinos, y conserva el enlace a cada original.

| Para quién | Qué hace |
|---|---|
| **Ciudadanos** | Consultan el mapa, las fichas y las alertas sin cuenta, y envían reportes con foto y ubicación. La foto se revisa en el servidor. |
| **Autoridades** (`trama-autoridad`) | Entran al panel único, en `/autoridades` y con Cognito. Ven los reportes en tiempo real (WebSocket), los crean, los editan con historial y los marcan como atendidos, resueltos o descartados. También tienen estadísticas, historial y puntos de ayuda. |
| **Administración** (`trama-admin`) | Entra al mismo panel y ve todo: además corrige incidentes oficiales y alertas en vivo, envía avisos por zona y consulta los usuarios registrados. `/admin` redirige a `/autoridades`. |

<img src="./readme-assets/divider.svg" width="100%" alt="">

## 🔗 3. Sitio

| Qué | Enlace |
|---|---|
| Sitio (CloudFront) | https://d3bprxm4jlko26.cloudfront.net |
| Mapa / monitor | https://d3bprxm4jlko26.cloudfront.net/mapa |
| Ficha de ejemplo (Saña, COEN n.º 1222) | https://d3bprxm4jlko26.cloudfront.net/incidentes/sana-2026-12-07 |
| Panel de autoridades | `/autoridades`: no se enlaza desde la app ciudadana y lleva `noindex` |
| API pública | `https://adu07ah5y1.execute-api.us-east-2.amazonaws.com/api/incidents` |

> [!NOTE]
> **Cuenta de demo del panel** (`/autoridades`): se crea con `.\deploy.ps1 -CrearUsuarioAutoridad` y queda **solo en el grupo `trama-autoridad`** (nunca `trama-admin`). La contraseña no está en el repositorio: pásala con `-AutoridadPassword` o el script genera una al azar y la muestra una sola vez. Para dar administración a una persona: `aws cognito-idp admin-add-user-to-group --user-pool-id <pool> --username <correo> --group-name trama-admin`.

> [!TIP]
> Si ves una versión anterior, abre una ventana privada o usa <kbd>Ctrl</kbd>+<kbd>F5</kbd>.

Ejemplos reales de respuesta en [`infra/examples/`](infra/examples/). Guion de 3 minutos en [`docs/guion-demo.md`](docs/guion-demo.md).

### Novedades de esta versión

| Función | Detalle |
|---|---|
| **Panel en tiempo real** | `/autoridades` recibe cada reporte nuevo o editado por API Gateway WebSocket + DynamoDB Streams, sin recargar. Reconecta solo, renueva el token de Cognito y consulta por REST como respaldo. |
| **Crear y editar en el panel** | «Crear reporte» (tipo, descripción, urgencia, ubicación en el mapa y foto con vista previa). «Editar» con Guardar y Cancelar, estado **Descartado** para falsos (no se borra y sale del mapa público) e historial de quién, cuándo y valor anterior. La clasificación automática no pisa lo editado a mano. |
| **Fotos en el panel** | Miniatura completa y visor en grande, al elegirla y en el detalle. Se sirven con URL firmada temporal: el bucket sigue privado. |
| **Zonas del Perú** | Departamento → provincia → distrito (ubigeo INEI, 1.873 distritos). Cada reporte guarda su distrito, estimado por coordenadas. La misma lista se usa al reportar, al filtrar, en el perfil y en la administración. |
| **Reportar incidente** | Un solo flujo con cámara o galería, tipo, descripción y lugar. Con sesión, además puede pedir la publicación verificada con IA en el mapa. |
| **Alertas por zona** | La administración envía **avisos** (título, mensaje, nivel, zonas, imagen y vista previa). Llegan en tiempo real a quien tenga esa zona en su perfil y se ven en tarjetas. |
| **Perfil y cuenta** | Nombre, zona y foto guardados en el servidor (JPG, PNG o WebP, formato real comprobado). «Eliminar cuenta» pide escribir `CONFIRMAR`, borra la cuenta, el perfil y la foto, y deja los reportes sin autor. |
| **Alertas en vivo de todo el Perú** | Sismos, lluvia pronosticada, eventos naturales, reportes COEN y prensa en `GET /api/live-alerts`. Alcance «Todo el Perú» o «Chiclayo y Lambayeque». La administración puede corregir o retirar una alerta (`PUT`/`DELETE /api/admin/live-alerts/{id}`). |
| **Búsqueda de lugares** | En el mapa, el monitor y Alertas: escribe un distrito o ciudad y el mapa va hasta ahí y muestra lo que está a menos de 25 km. |
| **Usuarios registrados** | Sección «Usuarios registrados» del panel (`/autoridades/usuarios`): total, conteo por rol, lista con nombre, correo, zona, rol, estado y fecha de alta, búsqueda y filtros por rol y por zona (`GET /api/admin/users`, solo `trama-admin`). |
| **Solo año en curso** | El cliente descarta registros de años anteriores y la ingesta cubre desde el 1 de septiembre del año actual (mínimo 90 días). `TRAMA_SINPAD_DAYS` la fija a mano. |
| **Clima** | Panel con temperatura, 5 días y lectura de lluvia (Open-Meteo, pronóstico de modelo) con enlace al aviso oficial de SENAMHI. En Monitor y en Alertas. |
| **Reporte con dos puntos** | B = lugar del incidente (editable en el minimapa) y A = punto aproximado (~110 m) desde donde se envió. A se redondea en el dispositivo, solo lo ve la autoridad y nunca sale en la API pública. |
| **Más fuentes** | Registro `FUENTES` en `infra/lambda/ingest/config.ts` y franja «Fuentes consultadas» en el Monitor. |
| **Guía «Qué hacer»** | `/prevencion`: antes, durante y después de inundación, huaico, lluvias y sismo, con teléfonos y mochila de emergencia. |

<img src="./readme-assets/divider.svg" width="100%" alt="">

## 🏗️ 4. Arquitectura

<div align="center"><img src="./readme-assets/flow.svg" width="100%" alt="Fuentes, ingesta, ficha, mapa y autoridad"></div>

```mermaid
flowchart LR
  U[Ciudadano] --> CF[CloudFront + S3<br/>React + Vite]
  A[Autoridad] --> CF
  CF -->|HTTPS · CORS solo CloudFront| API[API Gateway HTTP API]
  A -->|login| COG[Cognito User Pool]
  COG -. JWT .-> API

  API -->|GET /api/incidents · /api/incidents/id| LI[Lambda listIncidents / getIncident]
  API -->|GET /api/sources/status| SS[Lambda getSourceStatus]
  API -->|GET /api/live-alerts| LV[Lambda liveAlerts]
  API -->|GET /reports público · POST /reports · /presigned-url| LR[Lambdas de reportes]
  API -->|GET /authority/reports · PATCH /reports/id<br/>JWT| LA[Lambdas privadas]
  API -->|/api/admin/*<br/>JWT + trama-admin| AD[Lambdas de administración]
  API -->|/api/me · /api/alerts<br/>JWT| ME[Lambdas de cuentas y alertas]
  ME --> DP[(DynamoDB trama-profiles · trama-alerts)]
  DR -. stream .-> FO[Lambda wsFanout]
  DP -. stream .-> FO
  FO -->|WebSocket| WS[API Gateway WebSocket]
  WS --> A
  LI --> DI[(DynamoDB trama-incidents)]
  SS --> DS[(DynamoDB trama-source-status)]
  LV --> DO[(DynamoDB trama-live-overrides)]
  LR --> DR[(DynamoDB alertanino-reports)]
  LR -->|revisión de foto| S3P[(S3 fotos: photos/ privado · public/ sin metadatos)]
  LR --> DH[(DynamoDB trama-photo-hashes)]
  LA --> DR
  AD --> DO
  AD --> COG
  LR -->|async| CL[Lambda classifyReport<br/>reglas · Bedrock opcional]

  EB[EventBridge Scheduler<br/>cada 30 min] --> PS[Lambda trama-probeSinpad<br/>ingesta]
  PS -->|1 consulta, 20 registros| SINPAD[(SINPAD · INDECI)]
  PS -->|upsert versionado| DI
  PS --> DS
  PS -. errores .-> AL[Alarma CloudWatch] --> SNS[SNS]
```

| Pieza | Qué hace |
|---|---|
| CloudFront + S3 | Sirve el frontend. Si la ruta no existe como archivo (403/404) devuelve `index.html` con 200, así `/autoridades` funciona al recargar. |
| API Gateway | CORS limitado al dominio de CloudFront y a `localhost`. Las rutas privadas exigen JWT de Cognito. |
| listIncidents / getIncident | Lista paginada y ficha pública, con validación de la entrada y lista blanca de campos. |
| Reportes | `POST /reports` revisa la foto y guarda el reporte. `GET /reports` público solo da tipo, urgencia, estado, fecha y coordenadas aproximadas. |
| Panel de autoridades | `GET /authority/reports` devuelve el detalle completo. `PATCH /reports/{id}` cambia el estado. |
| liveAlerts / adminLiveAlert | Lee las fuentes en vivo (caché de 5 min por contenedor) y aplica las correcciones de la administración guardadas en `trama-live-overrides`. |
| adminUsers | Lista los usuarios del User Pool con su perfil (nombre, zona) y su rol. Exige el grupo `trama-admin`. |
| me / alertsPublic / adminAlerts | Perfil propio, eliminación de la propia cuenta, alertas por zona (públicas para leer, solo `trama-admin` para enviar). |
| wsHandler / wsFanout | WebSocket: valida el token de Cognito al conectar y reparte reportes (solo al personal) y alertas (por zona). |
| classifyReport | Asigna tipo y urgencia por reglas (por defecto) o con Bedrock si se activa. Guarda `classifiedBy`. |
| Ingesta SINPAD | Cada 30 min consulta SINPAD, normaliza y hace upsert sin duplicados. Guarda el estado de la fuente. |
| Alarma | `trama-sinpad-ingest-errors` avisa por SNS si la ingesta falla. |

<img src="./readme-assets/divider.svg" width="100%" alt="">

## 📁 5. Estructura de carpetas

<details>
<summary><b>Ver árbol de carpetas</b></summary>

```
.
├── frontend/
│   ├── src/styles/tokens.css   # ÚNICA fuente de colores, radios, sombras, tipografía, espacios
│   ├── src/components/         # Card, Badge, Button, BottomNav, TopBar, MapView, PlaceSearch, Modal, Toast…
│   ├── src/pages/              # App ciudadana (mapa, monitor, ficha, reporte, alertas, ayuda, perfil, admin)
│   ├── src/authority/          # Panel de autoridades (bundle aparte, carga diferida)
│   ├── src/lib/                # API, cola offline, fotos (exifr), confianza, prioridad, lugares, avatar
│   └── scripts/contrast.cjs    # Verifica contraste 4.5:1 leyendo tokens.css
├── infra/
│   ├── lib/alertanino-stack.ts # Todo lo desplegado (CDK)
│   ├── lambda/handlers/        # Una Lambda por ruta o tarea
│   ├── lambda/live/            # Alertas en vivo, correcciones y usuarios registrados
│   ├── lambda/utils/           # Contrato público, upsert, revisión de fotos, SINPAD
│   ├── scripts/                # loadSanaIncident, testSinpad, e2ePhotos, writeExamples, seed
│   ├── test/                   # Jest (192 pruebas)
│   └── examples/               # Respuestas reales de la API
├── docs/guion-demo.md
├── readme-assets/              # SVG de este README
├── deploy.ps1                  # Despliegue completo (con -SoloVerificar)
└── backend/                    # Copia antigua de handlers; el CDK empaqueta infra/lambda
```

</details>

<img src="./readme-assets/divider.svg" width="100%" alt="">

## 📋 6. Requisitos

| Herramienta | Versión y nota |
|---|---|
| Node.js | 22 o superior. Las Lambdas corren en `nodejs22.x`. |
| AWS CLI | v2, con credenciales de la cuenta del proyecto. |
| AWS CDK | v2: se instala con `npm ci` en `infra/` y se usa con `npx cdk`. |
| CDK bootstrap | Hecho en `us-east-2`. `deploy.ps1` lo hace si falta. |
| PowerShell | 7 (`pwsh`) para `deploy.ps1`. |

<img src="./readme-assets/divider.svg" width="100%" alt="">

## 🔑 7. Variables de entorno

> [!IMPORTANT]
> Aquí van solo los nombres. Los valores salen de los outputs del stack y **no se versionan**: `.env*`, `cdk-outputs*.json` y `cdk.context.json` están en `.gitignore`.

| Variable | Dónde | Para qué |
|---|---|---|
| `VITE_API_URL` | frontend (build) | URL de la API. Si falta, la app muestra un error y no arranca. |
| `VITE_USER_POOL_ID` | frontend (build) | User Pool de Cognito del panel de autoridades. Si falta, el panel no deja entrar. |
| `VITE_USER_POOL_CLIENT_ID` | frontend (build) | App client de Cognito. |
| `VITE_WS_URL` | frontend (build) | WebSocket (`wss://…/prod`) para el tiempo real. Sin ella, el panel consulta cada 15 s. |
| `VITE_ADMIN_GROUP` | frontend (build, opcional) | Grupo de administración (por defecto `trama-admin`). |
| `INCIDENTS_TABLE_NAME`, `REGION` | scripts | Tabla y región de `loadSanaIncident`. |

Contexto de CDK (`-c clave=valor` o `infra/cdk.json`): `sinpadSchedule` (`ENABLED` / `DISABLED`), `useBedrock` (`true` / `false`), `alertEmail` y `budgetEmail`. Sin `budgetEmail` no se crea el presupuesto.

<img src="./readme-assets/divider.svg" width="100%" alt="">

## 🚀 8. Cómo desplegar

<div align="center"><img src="./readme-assets/terminal.svg" width="700" alt="Comandos de despliegue"></div>

```powershell
pwsh .\deploy.ps1 -SoloVerificar      # pruebas, synth, diff y build; no despliega
pwsh .\deploy.ps1                     # muestra el diff y pide confirmación
pwsh .\deploy.ps1 -BudgetEmail <correo> -AlertEmail <correo> -CargarSana
```

<details>
<summary><b>Qué hace <code>deploy.ps1</code>, paso a paso</b></summary>

1. Corre `npm ci`, el typecheck, las pruebas y `cdk synth`.
2. Hace el bootstrap si falta.
3. Corre `cdk diff` y **se detiene** si reemplaza o borra tablas DynamoDB, el User Pool, buckets o la distribución de CloudFront.
4. Ejecuta `cdk deploy`. Los outputs van a `infra/cdk-outputs.json`.
5. Escribe `frontend/.env.production` y hace el build.
6. Sube a S3: los archivos con hash con caché de un año e `index.html` sin caché. Borra del bucket lo que ya no está en el build.
7. Invalida CloudFront y espera a que termine.

</details>

> [!NOTE]
> **Scheduler de SINPAD:** está encendido (`sinpadSchedule: ENABLED` en `cdk.json`) desde que `trama-probeSinpad` respondió `outcome: "ok"` desde AWS. Para apagarlo, pon `DISABLED` y vuelve a desplegar.

<img src="./readme-assets/divider.svg" width="100%" alt="">

## 📡 9. Contrato de la API

### `GET /api/incidents`

| Parámetro | Valores | Notas |
|---|---|---|
| `dept` | nombre del departamento, p. ej. `Lambayeque` | usa el índice por departamento |
| `category` | `emergencia` · `aviso` · `pendiente` | |
| `limit` | entero 1–100 (por defecto 50) | por encima de 100 se recorta |
| `nextToken` | cursor de la página anterior | solo vale con los mismos filtros |

```json
{
  "items": [{ "incidentId": "sana-2026-12-07", "slug": "sana-2026-12-07", "category": "emergencia",
              "title": "Lluvias intensas — Saña", "status": "sin_datos", "backing": "registro_oficial",
              "lat": -6.898, "lng": -79.594, "coordPrecision": "3 decimales (~110 m)", "isDemo": true }],
  "count": 1,
  "nextToken": null
}
```

### `GET /api/incidents/{id}`

Ficha pública por `incidentId` o `slug`, con `sources`, `citizenObservations`, `history` y `relatedIncidentIds`. Ejemplos: [Saña](infra/examples/incident-detail.json) y [SINPAD](infra/examples/incident-sinpad-detail.json).

### Otras rutas

| Ruta | Acceso | Devuelve |
|---|---|---|
| `GET /api/sources/status` | público | última consulta, última consulta correcta y resultado de cada fuente |
| `GET /api/live-alerts` | público | alertas en vivo, estado de cada fuente y correcciones vigentes |
| `GET /reports` | público | solo `type`, `urgency`, `status`, `createdAt`, `lat`, `lng` (3 decimales) |
| `POST /reports` | público | `{ reportId, status, createdAt, photo: { status, reasons, message } }` |
| `GET /authority/reports` | JWT + autoridad o admin | detalle completo e historial, con URL firmada de 5 min a la copia limpia de la foto |
| `POST /authority/reports` | JWT + autoridad o admin | crea un reporte con tipo, urgencia, descripción, ubicación y foto opcional |
| `PATCH /reports/{id}` | JWT + autoridad o admin | edita estado (`classified`, `attended`, `resolved`, `discarded`), tipo, urgencia y descripción; guarda historial; 409 si otra persona lo cambió |
| `GET` · `PUT` · `DELETE /api/me` | JWT | perfil propio (nombre, zona, foto) y eliminación de la propia cuenta (`{"confirm":"CONFIRMAR"}`) |
| `GET /api/alerts?zone=` | público | alertas de la administración para esa zona |
| `POST` · `DELETE /api/admin/alerts` | JWT + `trama-admin` | envía o borra una alerta por zona |
| `PUT` · `DELETE /api/admin/live-alerts/{id}` | JWT + `trama-admin` | corrige o retira una alerta en vivo |
| `GET /api/admin/users` | JWT + `trama-admin` | usuarios con nombre, correo, zona, rol, estado y fecha de alta; filtros `q`, `zone` y `role` |

### Errores

| Código | Cuándo | Ejemplo |
|---|---|---|
| `400` | filtro, `limit`, cursor, id o cuerpo inválido | `{"error":"category inválida: usa una de emergencia, aviso, pendiente."}` |
| `401` | ruta privada sin token o con token inválido | `{"message":"Unauthorized"}` |
| `403` | la cuenta no tiene el grupo que pide la ruta | `{"error":"Tu cuenta no tiene permisos de administración."}` |
| `404` | el incidente o el reporte no existe | `{"error":"Incidente no encontrado"}` |
| `409` | otra persona editó el reporte mientras lo editabas | `{"error":"Otra persona cambió este reporte…"}` |

<img src="./readme-assets/divider.svg" width="100%" alt="">

## 🛠️ 9b. Altas, retiros y administración

**Un solo panel, permisos por grupo.** La interfaz oculta lo que no corresponde y el servidor vuelve a validar cada ruta (403 con mensaje claro).

| Sección del panel | `trama-autoridad` | `trama-admin` |
|---|:-:|:-:|
| Reportes (ver, **crear reporte** = incidente, editar, descartar) | ✔ | ✔ |
| Estadísticas, Historial, Puntos de ayuda | ✔ | ✔ |
| Incidentes oficiales (editar, retirar, restaurar) | — | ✔ |
| Alertas: en vivo (corregir o retirar) y **enviar aviso** por zona | — | ✔ |
| Usuarios registrados | — | ✔ |


| Función | Detalle |
|---|---|
| **Ciudadanía con cuenta** | «Solicitar retiro» desde la ficha. La foto se toma dentro de Trama, se sube a S3 con URL firmada y una IA de visión (Bedrock, `us.amazon.nova-lite-v1:0`) decide. Resultado en «Mis solicitudes» (`/mis-solicitudes`). Contrato completo en [`infra/examples/README.md`](infra/examples/README.md). |
| **Administración** (`/autoridades`, grupo `trama-admin`) | Secciones «Incidentes oficiales» (editar título y estado, retirar y restaurar, con historial y auditoría), «Alertas» (en vivo: corregir o retirar; y «Enviar aviso» por zona) y «Usuarios registrados». No usa foto ni IA. |
| **Autoridades** (`/autoridades`) | Exige el grupo `trama-autoridad` (o `trama-admin`) además del JWT, porque el User Pool admite registro ciudadano. |
| **Incidente retirado** | Responde **410** con motivo e historial; la app muestra «Incidente retirado». |

Dar permisos:

```powershell
aws cognito-idp admin-add-user-to-group --user-pool-id <id> --username <correo> --group-name trama-admin   # o trama-autoridad
```

Sin `VITE_USER_POOL_ID` y `VITE_USER_POOL_CLIENT_ID` las cuentas quedan desactivadas y la app lo avisa.

<img src="./readme-assets/divider.svg" width="100%" alt="">

## 🎨 10. Diseño

| Tema | Detalle |
|---|---|
| **Tokens** | Todos están en `frontend/src/styles/tokens.css` (colores de los dos temas, radios, sombras, Inter, espacios, capas, movimiento). Tailwind solo lee esas variables. Ningún componente escribe colores a mano. |
| **Temas** | Claro, Oscuro y Sistema (por defecto), guardados en `localStorage` y aplicados antes del primer render para evitar el parpadeo. En oscuro, el filtro del mapa se aplica solo a las teselas. |
| **Contraste** | `node scripts/contrast.cjs` revisa las parejas de colores contra 4,5:1 y todas pasan. |
| **Celular (menos de 768 px)** | Barra inferior con Mapa, Alertas, Reportar, Ayuda y Perfil. |
| **PC** | Barra superior, monitor con mapa y lista, y ficha con línea de tiempo y botón Compartir. |
| **Rutas** | `/`, `/mapa`, `/incidentes/:id`, `/reportar`, `/alertas`, `/prevencion`, `/ayuda`, `/perfil`, `/pendientes`, `/mis-solicitudes` y `/autoridades` (con `/incidentes`, `/alertas`, `/usuarios`, `/estadisticas`, `/historial` y `/puntos`). `/admin` redirige a `/autoridades`. |

<img src="./readme-assets/divider.svg" width="100%" alt="">

## 🧪 11. Pruebas

```bash
cd infra && npx jest                     # 192 pruebas: contrato, privacidad, fotos, zonas, WebSocket, cuentas, panel, alertas, CDK
cd frontend && node scripts/contrast.cjs # contraste de los tokens
API_URL=... npx tsx infra/scripts/e2ePhotos.ts  # fotos ok / vieja / sin metadatos / editada contra la API real
```

Las pruebas de Jest no necesitan AWS: DynamoDB y S3 se simulan con tablas en memoria que evalúan las mismas condiciones.

<img src="./readme-assets/divider.svg" width="100%" alt="">

## 🔒 12. Seguridad y privacidad

| Tema | Detalle |
|---|---|
| **Público** | El mapa, las fichas (`/api/incidents`), las alertas en vivo y la versión reducida de `/reports`. Coordenadas a 3 decimales (unos 110 m). Sin descripción libre, autor, IP, identificador de dispositivo, clave de foto ni GPS exacto. |
| **Privado (Cognito)** | El panel único (autoridades y administración). `GET` y `POST /authority/reports`, `PATCH /reports/{id}` y `/api/admin/*` responden 401 sin token y 403 sin el grupo. El WebSocket rechaza tokens vencidos o ausentes. |
| **Fotos** | El navegador lee los metadatos de la foto original con `exifr` antes de comprimir, y comprime con `preserveExif` (sin esa opción la compresión borra el EXIF). El servidor revisa la fecha de toma, el software de edición, la diferencia entre fecha de modificación y de toma, la distancia del GPS al reporte y el hash. La copia en `public/` sale sin EXIF ni GPS; el original queda en `photos/`, privado. |
| **Foto de perfil** | Se guarda en el servidor (`avatars/`, privado) y se muestra con URL firmada. Se borra al eliminar la cuenta. |
| **Reportes descartados** | Se conservan para el personal, con historial, pero no salen en `GET /reports`. |
| **CORS** | La API y el bucket de fotos solo aceptan el dominio de CloudFront y `localhost`. |

<img src="./readme-assets/divider.svg" width="100%" alt="">

## ⚠️ 13. Limitaciones

> [!WARNING]
> Estas son las limitaciones conocidas del MVP. Léelas antes de usar los datos para decidir.

- **Clasificación por reglas.** `classifyReport` usa palabras clave por defecto. Bedrock solo corre con `-c useBedrock=true` y depende del acceso al modelo y de la cuota en la región. La interfaz dice "Evaluación automática por reglas" cuando corresponde.
- **SINPAD está desactualizado para Lambayeque.** La capa pública responde desde AWS (HTTP 200, unos 0,8 a 1,5 s), pero su registro más reciente de Lambayeque es del **20 de enero de 2024** y está `CERRADO`. Trama lo muestra como "Expediente cerrado en SINPAD", en gris. Un expediente cerrado no prueba que el riesgo terminó. Desde el equipo local la consulta se cortó a los 10,7 s.
- **Saña sale de una copia archivada.** Su ficha viene del reporte COEN n.º 1222, que no figura en la capa de SINPAD. Sus dos observaciones ciudadanas son simuladas y llevan la etiqueta "Ejemplo".
- **Las zonas del mapa son estimaciones.** Son círculos alrededor de cada incidente y no reemplazan los avisos de SENAMHI ni de INDECI.
- **Alertas en vivo de prensa y COEN.** Se ubican por el nombre del lugar que mencionan, en el centro de la ciudad: la ubicación es aproximada y la interfaz lo dice.
- **Puntos de ayuda de ejemplo.** No hay una fuente oficial de albergues conectada. La gestión de puntos se guarda solo en el navegador.
- **Marcas locales.** "Yo también lo veo" y "Observo descenso" se guardan solo en el dispositivo, porque aún no hay endpoint.
- **Zona por coordenadas.** Es una estimación (polígonos simplificados a unos 165 m) y puede errar cerca del límite entre dos distritos.
- **Metadatos manipulables.** Quien sabe editarlos puede falsearlos. La revisión baja la confianza; no prueba que la foto sea auténtica.
- **Confirmar el correo de alarmas.** La alarma de errores (SNS) y el presupuesto de 5 USD avisan a `kirothon2026@gmail.com`. AWS envía un mensaje de confirmación a esa bandeja: hay que abrirlo y confirmar la suscripción, o no llega nada.

<img src="./readme-assets/divider.svg" width="100%" alt="">

## 🗺️ Créditos de datos

- **Zonas:** «Peru - Subnational Administrative Boundaries» (COD-AB), publicado por [OCHA en HDX](https://data.humdata.org/dataset/cod-ab-per) con datos del **Instituto Geográfico Nacional (IGN)**. Licencia [CC BY-IGO](http://creativecommons.org/licenses/by/3.0/igo/legalcode). Trama simplifica los polígonos y corrige tildes de algunos nombres (`infra/scripts/buildZones.ts`).

<img src="./readme-assets/divider.svg" width="100%" alt="">

## 🗺️ 14. Hoja de ruta

```mermaid
flowchart LR
  A[1 · Correos reales<br/>presupuesto y alarma] --> B[2 · Fuente oficial vigente<br/>SENAMHI o COEN]
  B --> C[3 · Confirmaciones vecinales<br/>una por persona]
  C --> D[4 · Albergues y salud<br/>desde fuente oficial]
  D --> E[5 · Notificaciones<br/>por zona]
```

1. Confirmar la suscripción de la alarma y del presupuesto en `kirothon2026@gmail.com`.
2. Una fuente oficial con datos vigentes del piloto (SENAMHI o COEN) y correlación explicable entre registros.
3. Endpoint de confirmaciones vecinales ("Yo también lo veo") con una confirmación por persona.
4. Albergues y centros de salud desde una fuente oficial.
5. Notificaciones de alertas por zona.

<img src="./readme-assets/divider.svg" width="100%" alt="">

## 👥 15. Equipo y licencia

| | |
|---|---|
| **Equipo** | [TODO: nombres del equipo] |
| **Licencia** | [MIT](LICENSE) |
| **Mapa base** | © colaboradores de [OpenStreetMap](https://www.openstreetmap.org/copyright), con [Leaflet](https://leafletjs.com) |

<div align="center">

<img src="./readme-assets/divider.svg" width="100%" alt="">

Hecho para el **Kirothon 2026** · AWS User Group Chiclayo

</div>
