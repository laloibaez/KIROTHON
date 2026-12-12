<div align="center">

<img src="../readme-assets/banner.svg" width="100%" alt="Trama: emergencias e inundaciones en un solo mapa">

### Infraestructura de Trama (AWS CDK · TypeScript)

![CDK](https://img.shields.io/badge/AWS_CDK-v2-FF9900?logo=amazonaws&logoColor=white) ![Región](https://img.shields.io/badge/región-us--east--2-232F3E) ![Lambda](https://img.shields.io/badge/Lambda-Node.js_22-FF9900?logo=awslambda&logoColor=white) ![Jest](https://img.shields.io/badge/pruebas-192%20pasan-007D71)

[README principal](../README.md) · [Contrato de escrituras](examples/README.md) · [Guion de demo](../docs/guion-demo.md)

</div>

<img src="../readme-assets/divider.svg" width="100%" alt="">

## 📦 Qué hay aquí

| Carpeta o archivo | Contenido |
|---|---|
| `bin/infra.ts` | Punto de entrada: crea la `App` y el stack `AlertaNinoStack` en `us-east-2`. |
| `lib/alertanino-stack.ts` | Todo lo desplegado: DynamoDB, S3, CloudFront, Cognito, API Gateway, Lambdas, EventBridge Scheduler, alarma y SNS. |
| `lambda/handlers/` | Una Lambda por ruta o tarea (`NodejsFunction`, empaquetada con esbuild). |
| `lambda/live/` | Alertas en vivo y correcciones de la administración. |
| `lambda/accounts/` | Perfil, eliminación de cuenta, alertas por zona y usuarios registrados. |
| `lambda/ws/` | WebSocket: conexión con token de Cognito y reparto de reportes y alertas. |
| `lambda/zones/` | Catálogo de zonas del Perú y ubicación de una coordenada en su distrito. |
| `lambda/trama/` | Altas, retiros y administración de incidentes (con verificación por IA). |
| `lambda/ingest/` y `lambda/utils/` | Ingesta de SINPAD, contrato público, upsert versionado y revisión de fotos. |
| `scripts/` | Utilidades: `loadSanaIncident`, `testSinpad`, `e2ePhotos`, `writeExamples`, `seed`. |
| `test/` | Jest. DynamoDB y S3 se simulan en memoria: no necesitan AWS. |
| `examples/` | Respuestas reales de la API y el [contrato de escrituras](examples/README.md). |

> [!IMPORTANT]
> El ID del stack es `AlertaNinoStack` y los recursos antiguos conservan el prefijo `alertanino-`. Cambiarlos crearía recursos nuevos. La marca visible es Trama.

<img src="../readme-assets/divider.svg" width="100%" alt="">

## 🧪 Comandos

```powershell
npm ci                 # dependencias (usa el package-lock.json)
npm run build          # typecheck (tsc --noEmit)
npm test               # pruebas de Jest
npx cdk synth          # genera la plantilla de CloudFormation
npx cdk diff           # compara con lo desplegado
npx cdk deploy         # despliega en la cuenta real: hazlo con ..\deploy.ps1
```

> [!WARNING]
> `cdk deploy` cambia la cuenta real de AWS. Usa `..\deploy.ps1`: corre las pruebas, muestra el diff, se detiene si se reemplazan o borran tablas, el User Pool, buckets o CloudFront, y luego publica el frontend.

<img src="../readme-assets/divider.svg" width="100%" alt="">

## ⚙️ Contexto de CDK

Se pasa con `-c clave=valor` o en `cdk.json`.

| Clave | Valores | Efecto |
|---|---|---|
| `sinpadSchedule` | `ENABLED` · `DISABLED` | Enciende o apaga la ingesta de SINPAD cada 30 min. |
| `useBedrock` | `true` · `false` | Clasifica los reportes con Bedrock en lugar de reglas. |
| `visionModelId` | id de modelo o perfil | Modelo de visión para verificar fotos (por defecto `us.amazon.nova-lite-v1:0`). |
| `alertEmail` | correo | Destino de la alarma de ingesta (SNS). |
| `budgetEmail` | correo | Crea el presupuesto mensual de 5 USD. Sin él no se crea. |
| `citizenSignUp` | `true` · `false` | Permite o no el registro ciudadano en el User Pool. |

<img src="../readme-assets/divider.svg" width="100%" alt="">

## 📚 Referencia

- [Documentación de AWS CDK](https://docs.aws.amazon.com/cdk/api/)
- La documentación de cada servicio viene en `node_modules/aws-cdk-lib/<servicio>/README.md`.
