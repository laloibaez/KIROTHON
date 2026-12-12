<div align="center">

<img src="./readme-assets/banner.svg" width="100%" alt="Trama: emergencias e inundaciones en un solo mapa">

**Emergencias e inundaciones en un solo mapa, con su fuente a la vista.**

![Estado](https://img.shields.io/badge/estado-listo%20para%20presentar-007D71?style=for-the-badge) ![Región](https://img.shields.io/badge/AWS-us--east--2-232F3E?style=for-the-badge&logo=amazonaws) ![Pruebas](https://img.shields.io/badge/pruebas-174%20pasan-007D71?style=for-the-badge) ![Licencia](https://img.shields.io/badge/licencia-MIT-12303F?style=for-the-badge)

![React](https://img.shields.io/badge/React-Vite-61DAFB?logo=react&logoColor=white) ![CDK](https://img.shields.io/badge/AWS_CDK-TypeScript-FF9900?logo=amazonaws&logoColor=white) ![Lambda](https://img.shields.io/badge/Lambda-Node.js_22-FF9900?logo=awslambda&logoColor=white) ![DynamoDB](https://img.shields.io/badge/DynamoDB-4053D6?logo=amazondynamodb&logoColor=white) ![Cognito](https://img.shields.io/badge/Cognito-DD344C?logo=amazonaws&logoColor=white)

Piloto en Lambayeque, Perú · Hackathon Kirothon · AWS User Group Chiclayo

[**Abrir el sitio**](https://d3bprxm4jlko26.cloudfront.net) · [**Ver el mapa**](https://d3bprxm4jlko26.cloudfront.net/mapa) · [**Guion de demo**](docs/guion-demo.md)

</div>

> [!NOTE]
> Trama muestra la fuente de cada dato. Lo que no tiene fuente oficial vigente se etiqueta como «Ejemplo» o «Modo demo».

<br>

<div align="center"><img src="./readme-assets/carousel.svg" width="100%" alt="Funciones de Trama"></div>
<img src="./readme-assets/divider.svg" width="100%" alt="">

## 🌊 1. El problema

Durante El Niño costero, las lluvias intensas inundan calles y cortan vías en Lambayeque en pocas horas. La información queda dispersa: un registro de INDECI, una incidencia vial, varios mensajes de vecinos. Quien necesita desplazarse no sabe qué es oficial, qué es reciente ni si dos avisos hablan del mismo hecho.

<img src="./readme-assets/divider.svg" width="100%" alt="">

## 🧭 2. La solución

Trama reúne en una ficha por incidente los registros oficiales y los aportes de vecinos, y conserva el enlace a cada original.

- **Ciudadanos:** consultan el mapa y las fichas sin cuenta y envían reportes con foto y ubicación. La foto se revisa en el servidor.
- **Autoridades:** entran a un panel aparte, en `/autoridades` y con Cognito, para ver el detalle completo de los reportes y marcarlos como atendidos o resueltos.

<img src="./readme-assets/divider.svg" width="100%" alt="">

## 🔗 3. Sitio

| Qué | Enlace |
|---|---|
| Sitio (CloudFront) | https://d3bprxm4jlko26.cloudfront.net |
| Mapa / monitor | https://d3bprxm4jlko26.cloudfront.net/mapa |
| Ficha de ejemplo (Saña, COEN n.º 1222) | https://d3bprxm4jlko26.cloudfront.net/incidentes/sana-2026-12-07 |
| Panel de autoridades | `/autoridades`: no se enlaza desde la app ciudadana y lleva `noindex` |
| API pública | `https://adu07ah5y1.execute-api.us-east-2.amazonaws.com/api/incidents` |

> [!TIP]
> Si ves una versión anterior, abre una ventana privada o usa <kbd>Ctrl</kbd>+<kbd>F5</kbd>.

Ejemplos reales de respuesta en [`infra/examples/`](infra/examples/). Guion de 3 minutos en [`docs/guion-demo.md`](docs/guion-demo.md).

### Novedades de esta versión

- **Solo año en curso:** el cliente descarta registros de años anteriores y la ingesta cubre desde el 1 de septiembre del año actual (mínimo 90 días). `TRAMA_SINPAD_DAYS` la fija a mano.
- **Clima:** panel con temperatura, 5 días y lectura de lluvia (Open-Meteo, pronóstico de modelo) con enlace al aviso oficial de SENAMHI. En Monitor y en Alertas.
- **Reporte con dos puntos:** B = lugar del incidente (editable en el minimapa) y A = punto aproximado (~110 m) desde donde se envió. A se redondea en el dispositivo, solo lo ve la autoridad y nunca sale en la API pública.
- **Más fuentes:** registro `FUENTES` en `infra/lambda/ingest/config.ts` y franja «Fuentes consultadas» en el Monitor.
- **Rediseño:** Monitor, Alertas, reportes vecinales, Administración y panel de autoridades con tarjetas, filtros, contadores y transiciones.

<img src="./readme-assets/divider.svg" width="100%" alt="">

## 🏗️ 4. Arquitectura

<div align="center"><img src="./readme-assets/flow.svg" width="100%" alt="Fuentes, ingesta, ficha, mapa y alerta"></div>

```mermaid
flowchart LR
  U[Ciudadano] --> CF[CloudFront + S3<br/>React + Vite]
  A[Autoridad] --> CF
  CF -->|HTTPS · CORS solo CloudFront| API[API Gateway HTTP API]
  A -->|login| COG[Cognito User Pool]
  COG -. JWT .-> API

  API -->|GET /api/incidents · /api/incidents/id| LI[Lambda listIncidents / getIncident]
  API -->|GET /api/sources/status| SS[Lambda getSourceStatus]
  API -->|GET /reports público · POST /reports · /presigned-url| LR[Lambdas de reportes]
  API -->|GET /authority/reports · PATCH /reports/id<br/>JWT| LA[Lambdas privadas]
  LI --> DI[(DynamoDB trama-incidents)]
  SS --> DS[(DynamoDB trama-source-status)]
  LR --> DR[(DynamoDB alertanino-reports)]
  LR -->|revisión de foto| S3P[(S3 fotos: photos/ privado · public/ sin metadatos)]
  LR --> DH[(DynamoDB trama-photo-hashes)]
  LA --> DR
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
│   ├── src/components/         # Card, Badge, Button, BottomNav, TopBar, MapView, Modal, Toast…
│   ├── src/pages/              # App ciudadana (mapa, monitor, ficha, reporte, alertas, ayuda, perfil)
│   ├── src/authority/          # Panel de autoridades (bundle aparte, carga diferida)
│   ├── src/lib/                # API, cola offline, fotos (exifr), confianza, prioridad
│   └── scripts/contrast.cjs    # Verifica contraste 4.5:1 leyendo tokens.css
├── infra/
│   ├── lib/alertanino-stack.ts # Todo lo desplegado (CDK)
│   ├── lambda/handlers/        # Una Lambda por ruta o tarea
│   ├── lambda/utils/           # Contrato público, upsert, revisión de fotos, SINPAD
│   ├── scripts/                # loadSanaIncident, testSinpad, e2ePhotos, writeExamples, seed
│   ├── test/                   # Jest (174 pruebas)
│   └── examples/               # Respuestas reales de la API
├── docs/guion-demo.md
├── deploy.ps1                  # Despliegue completo (con -SoloVerificar)
└── backend/                    # Copia antigua de handlers; el CDK empaqueta infra/lambda
```

</details>

<img src="./readme-assets/divider.svg" width="100%" alt="">

## 📋 6. Requisitos

- Node.js 22 o superior. Las Lambdas corren en `nodejs22.x`.
- AWS CLI v2 con credenciales de la cuenta del proyecto.
- AWS CDK v2: se instala con `npm ci` en `infra/` y se usa con `npx cdk`.
- CDK bootstrap hecho en `us-east-2`. `deploy.ps1` lo hace si falta.

<img src="./readme-assets/divider.svg" width="100%" alt="">

## 🔑 7. Variables de entorno

> [!IMPORTANT]
> Aquí van solo los nombres. Los valores salen de los outputs del stack y **no se versionan**: `.env*`, `cdk-outputs*.json` y `cdk.context.json` están en `.gitignore`.

| Variable | Dónde | Para qué |
|---|---|---|
| `VITE_API_URL` | frontend (build) | URL de la API. Si falta, la app muestra un error y no arranca. |
| `VITE_USER_POOL_ID` | frontend (build) | User Pool de Cognito del panel de autoridades. Si falta, el panel no deja entrar. |
| `VITE_USER_POOL_CLIENT_ID` | frontend (build) | App client de Cognito. |
| `VITE_WS_URL` | frontend (build) | WebSocket (`wss://…/prod`) para reportes y alertas en tiempo real. Sin ella, el panel consulta cada 15 s. |
| `INCIDENTS_TABLE_NAME`, `REGION` | scripts | Tabla y región de `loadSanaIncident`. |

Contexto de CDK (`-c clave=valor` o `infra/cdk.json`): `sinpadSchedule` (`ENABLED` / `DISABLED`), `useBedrock` (`true` / `false`), `alertEmail` y `budgetEmail`. Sin `budgetEmail` no se crea el presupuesto.

<img src="./readme-assets/divider.svg" width="100%" alt="">

## 🚀 8. Cómo desplegar

<div align="center"><img src="./readme-assets/terminal.svg" width="700" alt="Comandos de despliegue"></div>

```powershell
.\deploy.ps1 -SoloVerificar      # pruebas, synth, diff y build; no despliega
.\deploy.ps1                     # muestra el diff y pide confirmación
.\deploy.ps1 -BudgetEmail <correo> -AlertEmail <correo> -CargarSana
```

`deploy.ps1` sigue estos pasos:
1. Corre `npm ci`, el typecheck, las pruebas y `cdk synth`.
2. Hace el bootstrap si falta.
3. Corre `cdk diff` y **se detiene** si reemplaza o borra tablas DynamoDB, el User Pool, buckets o la distribución de CloudFront.
4. Ejecuta `cdk deploy`. Los outputs van a `infra/cdk-outputs.json`.
5. Escribe `frontend/.env.production` y hace el build.
6. Sube a S3: los archivos con hash con caché de un año e `index.html` sin caché. Borra del bucket lo que ya no está en el build.
7. Invalida CloudFront y espera a que termine.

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
| `GET /reports` | público | solo `type`, `urgency`, `status`, `createdAt`, `lat`, `lng` (3 decimales) |
| `POST /reports` | público | `{ reportId, status, createdAt, photo: { status, reasons, message } }` |
| `GET /authority/reports` | JWT | detalle completo, con URL firmada de 5 min a la copia limpia de la foto |
| `PATCH /reports/{id}` | JWT | reporte actualizado (`attended` / `resolved`) |

### Errores

| Código | Cuándo | Ejemplo |
|---|---|---|
| `400` | filtro, `limit`, cursor, id o cuerpo inválido | `{"error":"category inválida: usa una de emergencia, aviso, pendiente."}` |
| `401` | ruta privada sin token o con token inválido | `{"message":"Unauthorized"}` |
| `404` | el incidente no existe | `{"error":"Incidente no encontrado"}` |

<img src="./readme-assets/divider.svg" width="100%" alt="">

## 🛠️ 9b. Altas, retiros y administración (rama trama-frontend-api)

- **Ciudadanía con cuenta:** «Agregar incidente» (Perfil o barra superior) y «Solicitar retiro» (ficha). La foto se toma dentro de Trama, se sube a S3 con URL firmada y una IA de visión (Bedrock, `us.amazon.nova-lite-v1:0`) decide. Resultado en «Mis solicitudes» (`/mis-solicitudes`). Contrato completo en [`infra/examples/README.md`](infra/examples/README.md).
- **Administración** (`/admin`, grupo Cognito `trama-admin`): editar título y estado, retirar y restaurar, con historial y auditoría. No usa foto ni IA.
- **Autoridades** (`/autoridades`): ahora exige el grupo `trama-autoridad` (o `trama-admin`) además del JWT, porque el User Pool admite registro ciudadano.
- Un incidente retirado responde **410** con motivo e historial; la app muestra «Incidente retirado».
- Dar permisos: `aws cognito-idp admin-add-user-to-group --user-pool-id <id> --username <correo> --group-name trama-admin` (o `trama-autoridad`).
- Variables de build opcionales: `VITE_ADMIN_GROUP` (por defecto `trama-admin`). Sin `VITE_USER_POOL_ID` y `VITE_USER_POOL_CLIENT_ID` las cuentas quedan desactivadas y la app lo avisa.
- Sin probar en AWS real: URL firmada y CORS de S3, claims reales de grupos y acceso al modelo en Bedrock.

<img src="./readme-assets/divider.svg" width="100%" alt="">

## 🎨 10. Diseño

- **Tokens:** todos están en `frontend/src/styles/tokens.css` (colores de los dos temas, radios, sombras, Inter, espacios, capas, movimiento). Tailwind solo lee esas variables. Ningún componente escribe colores a mano.
- **Temas:** Claro, Oscuro y Sistema (por defecto), guardados en `localStorage` y aplicados antes del primer render para evitar el parpadeo. En oscuro, el filtro del mapa se aplica solo a las teselas.
- **Contraste:** `node scripts/contrast.cjs` revisa 32 parejas de colores contra 4,5:1 y todas pasan.
- **Celular (menos de 768 px):** barra inferior con Mapa, Alertas, Reportar, Ayuda y Perfil.
- **PC:** barra superior, monitor con mapa y lista, y ficha con línea de tiempo y botón Compartir.
- **Rutas:** `/`, `/mapa`, `/incidentes/:id`, `/reportar`, `/alertas`, `/ayuda`, `/perfil`, `/pendientes` y `/autoridades` (con `/estadisticas`, `/historial` y `/puntos`).

<img src="./readme-assets/divider.svg" width="100%" alt="">

## 🧪 11. Pruebas

```bash
cd infra && npx jest                     # 174 pruebas: contrato, privacidad, fotos, upsert, SINPAD, CDK
cd frontend && node scripts/contrast.cjs # contraste de los tokens
API_URL=... npx tsx infra/scripts/e2ePhotos.ts  # fotos ok / vieja / sin metadatos / editada contra la API real
```

Las pruebas de Jest no necesitan AWS: DynamoDB y S3 se simulan con tablas en memoria que evalúan las mismas condiciones.

<img src="./readme-assets/divider.svg" width="100%" alt="">

## 🔒 12. Seguridad y privacidad

- **Público:** el mapa, las fichas (`/api/incidents`) y la versión reducida de `/reports`. Coordenadas a 3 decimales (unos 110 m). Sin descripción libre, autor, IP, identificador de dispositivo, clave de foto ni GPS exacto.
- **Privado (Cognito):** solo el panel de autoridades. `GET /authority/reports` y `PATCH /reports/{id}` responden 401 sin token. Esto está probado en AWS real.
- **Fotos:**
  - El navegador lee los metadatos de la foto original con `exifr` antes de comprimir.
  - Comprime con `preserveExif`. Sin esa opción, la compresión borra el EXIF; lo comprobé en Chrome.
  - El servidor revisa la fecha de toma, el software de edición, la diferencia entre fecha de modificación y de toma, la distancia del GPS al reporte y el hash.
  - La copia en `public/` sale sin EXIF ni GPS. El original queda en `photos/`, privado.
- **CORS:** la API y el bucket de fotos solo aceptan el dominio de CloudFront y `localhost`.

<img src="./readme-assets/divider.svg" width="100%" alt="">

## ⚠️ 13. Limitaciones

> [!WARNING]
> Estas son las limitaciones conocidas del MVP. Léelas antes de usar los datos para decidir.

- **Clasificación por reglas.** `classifyReport` usa palabras clave por defecto. Bedrock solo corre con `-c useBedrock=true` y depende del acceso al modelo y de la cuota en la región. La interfaz dice "Evaluación automática por reglas" cuando corresponde.
- **SINPAD está desactualizado para Lambayeque.** La capa pública responde desde AWS (HTTP 200, unos 0,8 a 1,5 s), pero su registro más reciente de Lambayeque es del **20 de enero de 2024** y está `CERRADO`. Trama lo muestra como "Expediente cerrado en SINPAD", en gris. Un expediente cerrado no prueba que el riesgo terminó. Desde el equipo local la consulta se cortó a los 10,7 s.
- **Saña sale de una copia archivada.** Su ficha viene del reporte COEN n.º 1222, que no figura en la capa de SINPAD. Sus dos observaciones ciudadanas son simuladas y llevan la etiqueta "Ejemplo".
- **Las zonas del mapa son estimaciones.** Son círculos alrededor de cada incidente y no reemplazan los avisos de SENAMHI ni de INDECI.
- **Puntos de ayuda de ejemplo.** No hay una fuente oficial de albergues conectada. La gestión de puntos se guarda solo en el navegador.
- **Marcas locales.** "Yo también lo veo" y "Observo descenso" se guardan solo en el dispositivo, porque aún no hay endpoint.
- **Metadatos manipulables.** Quien sabe editarlos puede falsearlos. La revisión baja la confianza; no prueba que la foto sea auténtica.
- **Correos sin configurar.** El presupuesto de AWS y la alarma necesitan un correo real. Hoy el tema SNS solo tiene la dirección de relleno `alertanino@example.com`, sin confirmar.

<img src="./readme-assets/divider.svg" width="100%" alt="">

## 🗺️ 14. Hoja de ruta

1. Configurar los correos reales del presupuesto (5 USD) y de la alarma.
2. Una fuente oficial con datos vigentes del piloto (SENAMHI o COEN) y correlación explicable entre registros.
3. Endpoint de confirmaciones vecinales ("Yo también lo veo") con una confirmación por persona.
4. Albergues y centros de salud desde una fuente oficial.
5. Notificaciones de alertas por zona.

<img src="./readme-assets/divider.svg" width="100%" alt="">

## 👤 Cuentas, zonas y alertas

| Qué | Cómo funciona |
|---|---|
| **Reportar incidente** | Un solo flujo (foto de cámara o galería, tipo, descripción y lugar en el mapa). Sin cuenta es anónimo; con sesión usa `POST /api/reports` y guarda la cuenta solo como `authorId` interno (nunca sale en la API pública ni en el panel). Todo reporte llega al panel de autoridades en tiempo real. |
| **Zonas** | Departamento → provincia → distrito (ubigeo INEI, 1.873 distritos). La misma lista se usa al reportar, al filtrar el mapa, el monitor y las alertas, en el perfil y en la administración. Cada reporte guarda su distrito, estimado por coordenadas. |
| **Alertas en tarjetas** | Nivel (color, ícono y texto), título, zona, fecha, descripción e imagen. Se muestran las de las autoridades, las de fuentes en vivo, avisos, eventos y reportes vecinales. |
| **Perfil** | Nombre, zona, foto (JPG, PNG o WebP; se valida el formato real en el servidor; máximo 2 MB guardados) y cierre de sesión. Los datos viven en la tabla `trama-profiles`, no en el User Pool. |
| **Eliminar cuenta** | Pide escribir `CONFIRMAR`. `DELETE /api/me` borra la cuenta del token (nunca otra), el perfil y la foto, y quita `authorId` de sus reportes, que se conservan sin autor. |
| **Enviar alertas** (`/admin`, grupo `trama-admin`) | Título, mensaje, nivel, zonas destino (o todo el Perú), imagen opcional y vista previa. Llega por WebSocket a quien tenga esa zona en su perfil; sin sesión se ve al abrir o recargar la página (consulta cada minuto). |
| **Usuarios registrados** (`/admin`) | Total, lista, búsqueda por nombre o correo y filtro por zona. Se valida el grupo en el backend en cada ruta `/api/admin/*`. |

Rutas nuevas: `GET/PUT/DELETE /api/me`, `POST /api/me/photo-upload`, `POST /api/reports` (JWT), `GET /api/alerts?zone=` (público), `GET/POST /api/admin/alerts`, `DELETE /api/admin/alerts/{id}`, `POST /api/admin/alerts/upload-url` y `GET /api/admin/users` (solo `trama-admin`).

> [!NOTE]
> La zona de una alerta o de un perfil se compara por prefijo: quien eligió «Lambayeque» recibe los avisos de cualquiera de sus distritos, y un aviso dirigido al distrito de Chiclayo llega a quien eligió ese distrito, su provincia o su departamento.

<img src="./readme-assets/divider.svg" width="100%" alt="">

## 🗺️ Créditos de datos

- **Zonas (departamento → provincia → distrito):** «Peru - Subnational Administrative Boundaries» (COD-AB), publicado por [OCHA en HDX](https://data.humdata.org/dataset/cod-ab-per) con datos del **Instituto Geográfico Nacional (IGN)**. Licencia [CC BY-IGO](http://creativecommons.org/licenses/by/3.0/igo/legalcode). Trama simplifica los polígonos (tolerancia de unos 165 m) y corrige tildes de algunos nombres. El resultado está en `infra/lambda/zones/` y se regenera con `infra/scripts/buildZones.ts`. La zona de un reporte es una **estimación por coordenadas** y puede errar cerca del límite entre dos distritos.
- **Mapa base:** © colaboradores de [OpenStreetMap](https://www.openstreetmap.org/copyright), con [Leaflet](https://leafletjs.com).

<img src="./readme-assets/divider.svg" width="100%" alt="">

## 👥 15. Equipo y licencia

- **Equipo:** por completar.
- **Licencia:** [MIT](LICENSE).
