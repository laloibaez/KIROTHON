# AlertaNiño — Steering

Proyecto: plataforma de respuesta ante emergencias por inundaciones del Fenómeno El Niño en Perú (Chiclayo).
Hackathon: Kirothon, AWS User Group Chiclayo.

## Stack
- Infra: AWS CDK TypeScript, us-east-1
- Backend: API Gateway HTTP API + Lambda (Node.js 20, TypeScript)
- DB: DynamoDB (tabla `reports`)
- Storage: S3 (fotos), CloudFront (frontend)
- IA: Amazon Bedrock (Claude 3 Haiku)
- Auth: Cognito User Pool (solo panel autoridades)
- Alertas: SNS
- Frontend: React + Vite, desplegado en S3+CloudFront

## Convenciones
- Sin secretos en código: todo via IAM roles y env vars
- esBuild para bundlear Lambdas (NodejsFunction CDK L2)
- Prefijo de recursos: `alertanino-`
- Stage único: `prod` (MVP)
