<div align="center">

<img src="../../readme-assets/banner.svg" width="100%" alt="Trama">

### Contrato de escrituras de Trama (Paso 9)

Ejemplos de petición y respuesta para conectar el frontend con las rutas de escritura.

![Auth](https://img.shields.io/badge/auth-Cognito%20JWT-DD344C) ![IA](https://img.shields.io/badge/visión-Bedrock%20Nova%20Lite-FF9900)

[README principal](../../README.md) · [Infraestructura](../README.md)

</div>

<img src="../../readme-assets/divider.svg" width="100%" alt="">

Ejemplos de petición y respuesta para conectar el frontend. Los campos que empiezan con `_` son notas, no forman parte del contrato.

<img src="../../readme-assets/divider.svg" width="100%" alt="">

## 🔑 Autenticación

Todas las rutas de esta sección exigen `Authorization: Bearer <access token>` del User Pool de Cognito (salida `UserPoolId` y `UserPoolClientId` del stack). El autorizador JWT del API Gateway verifica el token, y la Lambda obtiene `sub`, usuario y `cognito:groups` de los claims ya verificados. Nunca se leen del cuerpo.

| Cuenta | Puede |
|---|---|
| Invitado | `GET /api/incidents`, `GET /api/incidents/{id}` |
| Ciudadana (cualquier cuenta verificada) | Subir foto, crear altas y retiros, ver sus propias solicitudes |
| Grupo `trama-admin` | Además, `GET /api/admin/incidents` y `PATCH /api/admin/incidents/{id}` |

Las cuentas ciudadanas se registran solas con correo verificado. Para dar permisos de administración:

```
aws cognito-idp admin-add-user-to-group --user-pool-id <UserPoolId> --username <correo> --group-name trama-admin
```

<img src="../../readme-assets/divider.svg" width="100%" alt="">

## 📸 Flujo ciudadano (alta o retiro)

1. Genera un `clientRequestId` (UUID) por solicitud y reutilízalo en los reintentos.
2. `POST /api/uploads` → [01-upload.request.json](01-upload.request.json) / [respuesta](01-upload.response.json).
3. `PUT uploadUrl` con la foto (JPEG, PNG o WebP de hasta 5 MB) y el mismo `Content-Type`.
4. `POST /api/incident-requests` → [alta](02-alta.request.json) o [retiro](04-retiro.request.json). Responde 202 con `status: "pending"`. La solicitud se guarda antes del análisis.
5. Consulta `GET /api/incident-requests/{requestId}` cada 2–3 s hasta que `status` deje de ser `pending` o `verifying`. Muestra `resultMessage` tal cual.

| status | Significado | Cambio aplicado |
|---|---|---|
| `pending`, `verifying` | En verificación | No |
| `approved` | Verificado. `result.action`: `created`, `linked` o `retired` | Sí |
| `insufficient` | La foto no alcanza ([ejemplo](03-consulta-insuficiente.response.json)) | No |
| `rejected` | Foto inválida, incidente inexistente o ya retirado | No |
| `error` | El modelo falló o no se pudo iniciar la verificación ([ejemplo](03-consulta-modelo-caido.response.json)) | No |

Reintentos: el mismo `clientRequestId` con el mismo cuerpo devuelve la misma solicitud (200, `replayed: true`) y no se analiza dos veces. Con datos distintos responde 409. Después de `error` o `insufficient`, un nuevo intento necesita un `clientRequestId` nuevo y una foto nueva.

<img src="../../readme-assets/divider.svg" width="100%" alt="">

## 🤖 Verificación con IA

- Modelo por defecto: `us.amazon.nova-lite-v1:0` (Amazon Nova Lite por perfil de inferencia, API Converse). Se cambia con `cdk deploy -c visionModelId=<id>`. La cuenta debe tener habilitado el acceso a ese modelo en Bedrock.
- El modelo solo devuelve un veredicto JSON. El servidor lo valida contra un esquema y decide: aprueba solo si `verdict = approve`, `matchesDescription = true` y `confidence ≥ 0.7`.
- Un alta aprobada se vincula a un incidente activo del mismo departamento, a 2 km o menos, con la misma categoría y de las últimas 72 h. Si no hay ninguno, crea un incidente ciudadano con `category: "pendiente"` y `backing: "sin_corroboracion"`: una foto aislada no se publica como emergencia confirmada. La segunda alta vinculada sube el respaldo a `corroboracion_ciudadana`.
- Umbrales del prototipo: `MIN_CONFIDENCE`, `LINK_RADIUS_KM` y `LINK_WINDOW_HOURS` en `lambda/trama/verification.ts`.

<img src="../../readme-assets/divider.svg" width="100%" alt="">

## 🌐 Lectura pública

- `GET /api/incidents` excluye los incidentes retirados.
- `GET /api/incidents/{id}`:
  - **200**: ficha.
  - **404**: el ID no existe.
  - **410**: incidente retirado, con el cuerpo de [04-enlace-retirado.response.json](04-enlace-retirado.response.json).
- Las evidencias ciudadanas salen con `hasPhoto` y sin la foto: la foto es privada hasta que exista una derivada publicable.

<img src="../../readme-assets/divider.svg" width="100%" alt="">

## 🛠️ Administración

- [Lista](05-admin-lista.response.json), [edición](05-admin-edicion.request.json) ([respuesta](05-admin-edicion.response.json)), [retiro](05-admin-retiro.request.json) y [restauración](05-admin-restauracion.request.json).
- `expectedVersion` es obligatorio. Si el incidente cambió, responde 409 `VERSION_CONFLICT`.
- No usa foto ni Bedrock: funciona con el modelo caído.
- Cada cambio queda en `audit`, que es privado y registra quién, cuándo y qué cambió, y en `history`, que es público y no nombra al administrador.

<img src="../../readme-assets/divider.svg" width="100%" alt="">

## ☁️ Token y carga a S3
**Token de la API.** Envía el *access token* de Cognito en `Authorization: Bearer <token>` (sin comillas). El autorizador JWT comprueba firma, emisor, expiración y que `client_id` (access token) o `aud` (ID token) sea `UserPoolClientId`; por eso sirve cualquiera de los dos, pero se recomienda el access token (dura 8 h). El cliente web permite los flujos `USER_PASSWORD_AUTH` y `USER_SRP_AUTH`. Un token vencido o ausente lo rechaza API Gateway con 401 antes de llegar a la Lambda, con un cuerpo `{"message":"Unauthorized"}` distinto del formato de errores de abajo: trátalo como «sesión vencida» y pide iniciar sesión de nuevo. La CORS de la API admite las cabeceras `Content-Type` y `Authorization` y los métodos GET, POST, PATCH y OPTIONS.

**PUT de la foto a S3.** Usa `method`, `uploadUrl` y `headers` de la respuesta de `POST /api/uploads`:
- `Content-Type`: exactamente el valor de `headers["Content-Type"]` (va firmado: si difiere, S3 responde 403 `SignatureDoesNotMatch`).
- **No** envíes `Authorization` ni otras cabeceras de Cognito; la firma ya va en la URL.
- Cuerpo: los bytes de la foto (un `Blob`/`File`, no `FormData` ni base64). JPEG, PNG o WebP, hasta 5 MB (`maxBytes`). El servidor verifica tipo y tamaño al procesar la solicitud; un archivo que no cumple termina en `rejected`.
- La URL vence a los 300 s (`expiresIn`). Si venció (S3 responde 403 `Request has expired`), pide otra con el **mismo** `clientRequestId`.
- La CORS del bucket permite PUT y GET desde cualquier origen con cualquier cabecera.
- Respuesta correcta: 200 sin cuerpo. Sólo después envía `POST /api/incident-requests`.

<img src="../../readme-assets/divider.svg" width="100%" alt="">

## 🧭 Qué debe interpretar el frontend
| Respuesta | Qué hacer |
|---|---|
| 202 `status: pending` | Mostrar «En verificación» y consultar la solicitud. Guardar `requestId` para «Mis solicitudes». |
| 200 `replayed: true` | Es la misma solicitud: continuar con su estado actual, sin crear otra. |
| `approved` | Mostrar `resultMessage`; usar `result.incidentId` y `result.action` (`created`, `linked`, `retired`) y recargar el mapa. |
| `insufficient` | Mostrar `resultMessage`. Ofrecer volver a tomar la foto con un `clientRequestId` nuevo. |
| `rejected` | Mostrar `resultMessage`; no reintentar con la misma foto. `errorCode`: `PHOTO_INVALID`, `INCIDENT_NOT_FOUND` o `ALREADY_RETIRED`. |
| `error` | Mostrar `resultMessage`. `errorCode`: `MODEL_UNAVAILABLE`, `MODEL_INVALID_OUTPUT`, `DISPATCH_FAILED` (reintentable con `clientRequestId` nuevo) o `INTERNAL`. No hubo cambios publicados. |
| 400 `VALIDATION`, `PHOTO_MISMATCH` | Mostrar `error`; corregir el formulario o pedir nueva URL de carga. |
| 401 | Sesión vencida o ausente: iniciar sesión. |
| 403 `FORBIDDEN` | Cuenta sin permisos de administración: ocultar los controles. |
| 404 en `/api/incident-requests/{id}` | La solicitud no existe **o es de otra cuenta** (no se distingue). |
| 409 `DUPLICATE_DIFFERENT_PAYLOAD`, `ALREADY_RETIRED`, `NOT_RETIRED`, `VERSION_CONFLICT` | Mostrar `error`; en `VERSION_CONFLICT` recargar `GET /api/admin/incidents` y reintentar con el `version` nuevo. |
| 410 en `GET /api/incidents/{id}` | Pantalla «Incidente retirado» con `retirementReason` e `history`. |
Los errores de las Lambdas tienen la forma `{ "error": "texto en español", "code": "CODIGO" }` ([06-errores.json](06-errores.json)).

<img src="../../readme-assets/divider.svg" width="100%" alt="">

## ⚙️ Configuración pública para el frontend
Valores que salen de `cdk deploy` (salidas del stack `AlertaNinoStack`, región `us-east-2`): `ApiUrl` → `VITE_API_URL`; `UserPoolId` y `UserPoolClientId` para Cognito; `AdminGroupName` (`trama-admin`). No hay secretos: el cliente de Cognito es público. Con `VITE_API_URL` definida, la demo local se desactiva y todo va por esta API.

<img src="../../readme-assets/divider.svg" width="100%" alt="">

## 🧪 Estado de la validación
- Verificado localmente (`npm test`): reenvío sin duplicados, aislamiento entre cuentas, 403 a ciudadanas en rutas de administración, caída e inválida de Bedrock sin cambios publicados, edición de administración con Bedrock caído, retiro, 410 y restauración en `history` y `audit`.
> [!WARNING]
> La parte marcada «Sin probar en AWS» describe el estado de cuando se escribió este contrato.

- **Sin probar en AWS** (no hay entorno autorizado desde este equipo): URL firmada y CORS reales de S3, autorizador JWT y claims `cognito:groups` reales, acceso al modelo de Bedrock en la cuenta, permisos IAM de las Lambdas y la verificación visual con fotos reales.
<img src="../../readme-assets/divider.svg" width="100%" alt="">

## 📝 Lo que debe adaptar el frontend

- Tratar 410 en `GET /api/incidents/{id}` como «Incidente retirado». Hoy `incidentsApi.ts` lo muestra como error.
- Las altas aprobadas llegan como «Aporte pendiente», no como «Emergencia». La demo local usa «Emergencia».
- Sustituir la demo de `contributions.ts` por este flujo cuando `VITE_API_URL` esté configurada.

Errores: [06-errores.json](06-errores.json).

<div align="center">

<img src="../../readme-assets/divider.svg" width="100%" alt="">

[Volver al README principal](../../README.md)

</div>
