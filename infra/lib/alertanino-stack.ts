import * as cdk from 'aws-cdk-lib';
import { Construct } from 'constructs';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as snsSubscriptions from 'aws-cdk-lib/aws-sns-subscriptions';
import * as apigateway from 'aws-cdk-lib/aws-apigatewayv2';
import * as apigatewayIntegrations from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import * as apigatewayAuthorizers from 'aws-cdk-lib/aws-apigatewayv2-authorizers';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as lambdaNodejs from 'aws-cdk-lib/aws-lambda-nodejs';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as scheduler from 'aws-cdk-lib/aws-scheduler';
import * as schedulerTargets from 'aws-cdk-lib/aws-scheduler-targets';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as cwActions from 'aws-cdk-lib/aws-cloudwatch-actions';
import * as budgets from 'aws-cdk-lib/aws-budgets';
import * as eventSources from 'aws-cdk-lib/aws-lambda-event-sources';
import * as path from 'path';

export class AlertaNinoStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const alertEmail =
      this.node.tryGetContext('alertEmail') ||
      process.env.ALERT_EMAIL ||
      'kirothon2026@gmail.com';

    // ═══════════════════════════════════════════════════════════════════════
    // DynamoDB — reportes ciudadanos (tabla existente, sin cambios)
    // ═══════════════════════════════════════════════════════════════════════
    const reportsTable = new dynamodb.Table(this, 'ReportsTable', {
      tableName: 'alertanino-reports',
      partitionKey: { name: 'reportId', type: dynamodb.AttributeType.STRING },
      sortKey:      { name: 'createdAt', type: dynamodb.AttributeType.STRING },
      billingMode:  dynamodb.BillingMode.PAY_PER_REQUEST,
      // Tiempo real: cada alta o cambio llega al panel de autoridades por WebSocket.
      stream:       dynamodb.StreamViewType.NEW_IMAGE,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    reportsTable.addGlobalSecondaryIndex({
      indexName: 'status-createdAt-index',
      partitionKey: { name: 'status',    type: dynamodb.AttributeType.STRING },
      sortKey:      { name: 'createdAt', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    reportsTable.addGlobalSecondaryIndex({
      indexName: 'urgency-createdAt-index',
      partitionKey: { name: 'urgency',   type: dynamodb.AttributeType.NUMBER },
      sortKey:      { name: 'createdAt', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // Reportes de cuentas con sesión: solo claves. Permite quitar el autor al eliminar la cuenta.
    reportsTable.addGlobalSecondaryIndex({
      indexName: 'author-createdAt-index',
      partitionKey: { name: 'authorId',  type: dynamodb.AttributeType.STRING },
      sortKey:      { name: 'createdAt', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.KEYS_ONLY,
    });

    // ═══════════════════════════════════════════════════════════════════════
    // DynamoDB — incidentes consolidados Trama (tabla nueva)
    // ═══════════════════════════════════════════════════════════════════════
    const incidentsTable = new dynamodb.Table(this, 'IncidentsTable', {
      tableName:    'trama-incidents',
      partitionKey: { name: 'incidentId', type: dynamodb.AttributeType.STRING },
      billingMode:  dynamodb.BillingMode.PAY_PER_REQUEST,
      // RETAIN: conservar datos entre re-deploys
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });

    // Hashes de fotos para detectar fotos repetidas (dato derivado, sin datos personales)
    const photoHashTable = new dynamodb.Table(this, 'PhotoHashTable', {
      tableName:    'trama-photo-hashes',
      partitionKey: { name: 'hash', type: dynamodb.AttributeType.STRING },
      billingMode:  dynamodb.BillingMode.PAY_PER_REQUEST,
      // Los contadores contra spam (claves rl:...) caducan solos; los hashes de fotos no llevan expiresAt.
      timeToLiveAttribute: 'expiresAt',
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });
    // Estado de cada fuente oficial (última consulta, resultado, conteos)
    const sourceStatusTable = new dynamodb.Table(this, 'SourceStatusTable', {
      tableName:    'trama-source-status',
      partitionKey: { name: 'sourceId', type: dynamodb.AttributeType.STRING },
      billingMode:  dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });
    // GSI: consultas por departamento + fecha del evento (paginadas)
    incidentsTable.addGlobalSecondaryIndex({
      indexName:    'dept-eventDate-index',
      partitionKey: { name: 'departamento', type: dynamodb.AttributeType.STRING },
      sortKey:      { name: 'eventDate',    type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // GSI: búsqueda por slug (URLs compartibles: /incidentes/sana-2026-12-07)
    incidentsTable.addGlobalSecondaryIndex({
      indexName:    'slug-index',
      partitionKey: { name: 'slug', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // ═══════════════════════════════════════════════════════════════════════
    // Frontend — S3 + CloudFront
    // ═══════════════════════════════════════════════════════════════════════
    const frontendBucket = new s3.Bucket(this, 'FrontendBucket', {
      bucketName: `alertanino-frontend-${this.account}`,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      removalPolicy:     cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    const oac = new cloudfront.S3OriginAccessControl(this, 'FrontendOAC', {
      description: 'OAC for Trama frontend',
    });

    const distribution = new cloudfront.Distribution(this, 'FrontendDistribution', {
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(frontendBucket, {
          originAccessControl: oac,
        }),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy:          cloudfront.CachePolicy.CACHING_OPTIMIZED,
      },
      defaultRootObject: 'index.html',
      errorResponses: [
        { httpStatus: 403, responseHttpStatus: 200, responsePagePath: '/index.html' },
        { httpStatus: 404, responseHttpStatus: 200, responsePagePath: '/index.html' },
      ],
    });

    // Orígenes web permitidos (CORS): el sitio en CloudFront y localhost para desarrollo.
    const allowedWebOrigins = [
      `https://${distribution.distributionDomainName}`,
      'http://localhost:4173',
      'http://localhost:5173',
      'http://localhost:3000',
    ];
    // ═══════════════════════════════════════════════════════════════════════
    // S3 — fotos ciudadanas
    // ═══════════════════════════════════════════════════════════════════════
    const photosBucket = new s3.Bucket(this, 'PhotosBucket', {
      bucketName: `alertanino-photos-${this.account}`,
      cors: [{
        allowedMethods: [s3.HttpMethods.PUT, s3.HttpMethods.GET],
        allowedOrigins: allowedWebOrigins,
        allowedHeaders: ['content-type'],
        maxAge: 3000,
      }],
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    // ═══════════════════════════════════════════════════════════════════════
    // SNS
    // ═══════════════════════════════════════════════════════════════════════
    const alertTopic = new sns.Topic(this, 'AlertTopic', {
      topicName:   'alertanino-critical',
      displayName: 'Trama — Incidentes Críticos',
    });
    alertTopic.addSubscription(new snsSubscriptions.EmailSubscription(alertEmail));

    // ═══════════════════════════════════════════════════════════════════════
    // Cognito
    // ═══════════════════════════════════════════════════════════════════════
    const citizenSignUp = (this.node.tryGetContext('citizenSignUp') ?? 'true') !== 'false';
    const adminGroupName: string = this.node.tryGetContext('adminGroup') || 'trama-admin';
    const authorityGroupName: string = this.node.tryGetContext('authorityGroup') || 'trama-autoridad';

    const userPool = new cognito.UserPool(this, 'AuthorityPool', {
      userPoolName: 'alertanino-authorities',
      selfSignUpEnabled: citizenSignUp,
      autoVerify: { email: true },
      signInAliases: { email: true },
      passwordPolicy: {
        minLength: 8,
        requireDigits: true,
        requireLowercase: true,
        requireUppercase: false,
        requireSymbols: false,
      },
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const userPoolClient = userPool.addClient('WebClient', {
      userPoolClientName: 'alertanino-web',
      authFlows: { userPassword: true, userSrp: true },
      accessTokenValidity: cdk.Duration.hours(8),
      idTokenValidity:     cdk.Duration.hours(8),
    });

    new cognito.CfnUserPoolGroup(this, 'TramaAdminGroup', {
      userPoolId: userPool.userPoolId, groupName: adminGroupName,
      description: 'Administración de Trama: edición directa, retiro y restauración de incidentes',
    });
    new cognito.CfnUserPoolGroup(this, 'TramaAuthorityGroup', {
      userPoolId: userPool.userPoolId, groupName: authorityGroupName,
      description: 'Autoridades: panel /autoridades',
    });

    // ═══════════════════════════════════════════════════════════════════════
    // Lambda — configuración base compartida
    // ═══════════════════════════════════════════════════════════════════════
    const lambdaEnv: Record<string, string> = {
      TABLE_NAME:       reportsTable.tableName,
      PHOTOS_BUCKET:    photosBucket.bucketName,
      ALERT_TOPIC_ARN:  alertTopic.topicArn,
      REGION:           'us-east-2',
      USE_BEDROCK:      this.node.tryGetContext('useBedrock') || 'false',
      ADMIN_GROUP:      adminGroupName,
      AUTHORITY_GROUP:  authorityGroupName,
    };

    const lambdaDefaults: lambdaNodejs.NodejsFunctionProps = {
      runtime:      lambda.Runtime.NODEJS_22_X,
      architecture: lambda.Architecture.ARM_64,
      timeout:      cdk.Duration.seconds(29),
      memorySize:   256,
      bundling: {
        minify:          true,
        sourceMap:       false,
        target:          'es2020',
        externalModules: ['@aws-sdk/*'],
      },
      environment: lambdaEnv,
    };

    // ═══════════════════════════════════════════════════════════════════════
    // Lambda — funciones de reportes ciudadanos (existentes)
    // ═══════════════════════════════════════════════════════════════════════
    const createReportFn = new lambdaNodejs.NodejsFunction(this, 'CreateReport', {
      ...lambdaDefaults,
      functionName: 'alertanino-createReport',
      memorySize:   512,
      entry: path.join(__dirname, '../lambda/handlers/createReport.ts'),
    });

    const listReportsFn = new lambdaNodejs.NodejsFunction(this, 'ListReports', {
      ...lambdaDefaults,
      functionName: 'alertanino-listReports',
      entry: path.join(__dirname, '../lambda/handlers/listReports.ts'),
    });

    const updateReportFn = new lambdaNodejs.NodejsFunction(this, 'UpdateReport', {
      ...lambdaDefaults,
      functionName: 'alertanino-updateReport',
      entry: path.join(__dirname, '../lambda/handlers/updateReport.ts'),
    });

    // Lista PRIVADA para autoridades (detalle completo). Protegida con JWT en la ruta.
    const authorityListReportsFn = new lambdaNodejs.NodejsFunction(this, 'AuthorityListReports', {
      ...lambdaDefaults,
      functionName: 'trama-authorityListReports',
      entry: path.join(__dirname, '../lambda/handlers/authorityListReports.ts'),
    });
    const getPresignedUrlFn = new lambdaNodejs.NodejsFunction(this, 'GetPresignedUrl', {
      ...lambdaDefaults,
      functionName: 'alertanino-getPresignedUrl',
      entry: path.join(__dirname, '../lambda/handlers/getPresignedUrl.ts'),
    });

    const classifyReportFn = new lambdaNodejs.NodejsFunction(this, 'ClassifyReport', {
      ...lambdaDefaults,
      functionName: 'alertanino-classifyReport',
      timeout:      cdk.Duration.seconds(30),
      entry: path.join(__dirname, '../lambda/handlers/classifyReport.ts'),
    });

    // Permisos — reportes
    reportsTable.grantReadWriteData(createReportFn);
    // Revisión de fotos: leer el original, escribir la copia pública, borrar las rechazadas
    photosBucket.grantRead(createReportFn, 'photos/*');
    photosBucket.grantPut(createReportFn, 'public/*');
    photosBucket.grantDelete(createReportFn, 'photos/*');
    photoHashTable.grantWriteData(createReportFn);
    createReportFn.addEnvironment('PHOTO_HASH_TABLE_NAME', photoHashTable.tableName);
    // El panel de autoridades recibe una URL firmada a la copia SIN metadatos
    photosBucket.grantRead(authorityListReportsFn, 'public/*');
    reportsTable.grantReadData(listReportsFn);
    // El mapa público muestra la copia SIN metadatos de las fotos que pasaron la revisión
    photosBucket.grantRead(listReportsFn, 'public/*');
    reportsTable.grantReadData(authorityListReportsFn);
    reportsTable.grantReadWriteData(updateReportFn);
    reportsTable.grantReadWriteData(classifyReportFn);
    photosBucket.grantPut(getPresignedUrlFn);
    photosBucket.grantRead(classifyReportFn);
    alertTopic.grantPublish(classifyReportFn);
    classifyReportFn.grantInvoke(createReportFn);
    createReportFn.addEnvironment('CLASSIFY_FUNCTION_NAME', classifyReportFn.functionName);

    const bedrockPolicy = new iam.PolicyStatement({
      actions:   ['bedrock:InvokeModel'],
      resources: ['arn:aws:bedrock:us-east-2::foundation-model/anthropic.claude-3-haiku-20240307-v1:0'],
    });
    classifyReportFn.addToRolePolicy(bedrockPolicy);

    // ═══════════════════════════════════════════════════════════════════════
    // Lambda — incidentes públicos Trama (nuevas)
    // ═══════════════════════════════════════════════════════════════════════
    const incidentsEnv: Record<string, string> = {
      INCIDENTS_TABLE_NAME: incidentsTable.tableName,
      REGION: 'us-east-2',
    };

    const listIncidentsFn = new lambdaNodejs.NodejsFunction(this, 'ListIncidents', {
      ...lambdaDefaults,
      functionName: 'trama-listIncidents',
      entry: path.join(__dirname, '../lambda/handlers/listIncidents.ts'),
      environment: { ...lambdaEnv, ...incidentsEnv },
    });
    incidentsTable.grantReadData(listIncidentsFn);

    const getIncidentFn = new lambdaNodejs.NodejsFunction(this, 'GetIncident', {
      ...lambdaDefaults,
      functionName: 'trama-getIncident',
      entry: path.join(__dirname, '../lambda/handlers/getIncident.ts'),
      environment: { ...lambdaEnv, ...incidentsEnv },
    });
    incidentsTable.grantReadData(getIncidentFn);

    // ═══════════════════════════════════════════════════════════════════════
    // SINPAD — sondeo desde AWS + EventBridge Scheduler (APAGADO por defecto)
    // Activar solo después de invocar trama-probeSinpad a mano y ver
    // outcome="ok" en CloudWatch:  cdk deploy -c sinpadSchedule=ENABLED
    // ═══════════════════════════════════════════════════════════════════════
    const probeSinpadFn = new lambdaNodejs.NodejsFunction(this, 'ProbeSinpad', {
      ...lambdaDefaults,
      functionName: 'trama-probeSinpad',
      entry: path.join(__dirname, '../lambda/handlers/probeSinpad.ts'),
      timeout: cdk.Duration.seconds(20),
      // Ingesta: escribe incidentes (upsert versionado) y el estado de la fuente.
      environment: {
        REGION: 'us-east-2',
        INCIDENTS_TABLE_NAME: incidentsTable.tableName,
        SOURCE_STATUS_TABLE_NAME: sourceStatusTable.tableName,
      },
    });
    incidentsTable.grantReadWriteData(probeSinpadFn);
    sourceStatusTable.grantReadWriteData(probeSinpadFn);

    // Alarma: la Lambda de ingesta terminó con error (SINPAD caído o fallo interno)
    const sinpadAlarm = new cloudwatch.Alarm(this, 'SinpadIngestErrors', {
      alarmName: 'trama-sinpad-ingest-errors',
      alarmDescription: 'La ingesta de SINPAD falló. Trama sigue mostrando la última información válida.',
      metric: probeSinpadFn.metricErrors({ period: cdk.Duration.minutes(30), statistic: 'Sum' }),
      threshold: 1,
      evaluationPeriods: 1,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    });
    sinpadAlarm.addAlarmAction(new cwActions.SnsAction(alertTopic));

    // Estado público de las fuentes
    const getSourceStatusFn = new lambdaNodejs.NodejsFunction(this, 'GetSourceStatus', {
      ...lambdaDefaults,
      functionName: 'trama-getSourceStatus',
      entry: path.join(__dirname, '../lambda/handlers/getSourceStatus.ts'),
      environment: { REGION: 'us-east-2', SOURCE_STATUS_TABLE_NAME: sourceStatusTable.tableName },
    });
    sourceStatusTable.grantReadData(getSourceStatusFn);

    // Presupuesto mensual de 5 USD con aviso por correo (solo si se pasa -c budgetEmail=...)
    const budgetEmail = this.node.tryGetContext('budgetEmail');
    if (typeof budgetEmail === 'string' && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(budgetEmail)) {
      new budgets.CfnBudget(this, 'MonthlyBudget', {
        budget: {
          budgetName: 'trama-mensual-5usd',
          budgetType: 'COST',
          timeUnit: 'MONTHLY',
          budgetLimit: { amount: 5, unit: 'USD' },
        },
        notificationsWithSubscribers: [
          { notification: { notificationType: 'ACTUAL', comparisonOperator: 'GREATER_THAN', threshold: 80, thresholdType: 'PERCENTAGE' }, subscribers: [{ subscriptionType: 'EMAIL', address: budgetEmail }] },
          { notification: { notificationType: 'FORECASTED', comparisonOperator: 'GREATER_THAN', threshold: 100, thresholdType: 'PERCENTAGE' }, subscribers: [{ subscriptionType: 'EMAIL', address: budgetEmail }] },
        ],
      });
    }

    const sinpadScheduleState = this.node.tryGetContext('sinpadSchedule') === 'ENABLED';
    new scheduler.Schedule(this, 'SinpadSchedule', {
      scheduleName: 'trama-sinpad-probe',
      description: 'Ingesta de SINPAD cada 30 min (upsert versionado en trama-incidents).',
      schedule: scheduler.ScheduleExpression.rate(cdk.Duration.minutes(30)),
      target: new schedulerTargets.LambdaInvoke(probeSinpadFn, { retryAttempts: 0 }),
      enabled: sinpadScheduleState,
    });
    // ═══════════════════════════════════════════════════════════════════════
    // API Gateway HTTP API
    // ═══════════════════════════════════════════════════════════════════════
    const httpApi = new apigateway.HttpApi(this, 'HttpApi', {
      apiName: 'alertanino-api',
      corsPreflight: {
        allowHeaders: ['Content-Type', 'Authorization'],
        allowMethods: [
          apigateway.CorsHttpMethod.GET,
          apigateway.CorsHttpMethod.POST,
          apigateway.CorsHttpMethod.PATCH,
          apigateway.CorsHttpMethod.PUT,
          apigateway.CorsHttpMethod.DELETE,
          apigateway.CorsHttpMethod.OPTIONS,
        ],
        allowOrigins: allowedWebOrigins,
        maxAge: cdk.Duration.hours(1),
      },
    });

    const jwtAuthorizer = new apigatewayAuthorizers.HttpJwtAuthorizer(
      'CognitoAuthorizer',
      `https://cognito-idp.us-east-2.amazonaws.com/${userPool.userPoolId}`,
      { jwtAudience: [userPoolClient.userPoolClientId] }
    );

    // ── Rutas de reportes ciudadanos (existentes) ──────────────────────────
    httpApi.addRoutes({
      path:    '/reports',
      methods: [apigateway.HttpMethod.POST],
      integration: new apigatewayIntegrations.HttpLambdaIntegration('CreateReportInt', createReportFn),
    });
    httpApi.addRoutes({
      path:    '/reports',
      methods: [apigateway.HttpMethod.GET],
      integration: new apigatewayIntegrations.HttpLambdaIntegration('ListReportsInt', listReportsFn),
    });
    httpApi.addRoutes({
      path:       '/reports/{id}',
      methods:    [apigateway.HttpMethod.PATCH],
      integration: new apigatewayIntegrations.HttpLambdaIntegration('UpdateReportInt', updateReportFn),
      authorizer: jwtAuthorizer,
    });
    httpApi.addRoutes({
      path:       '/authority/reports',
      methods:    [apigateway.HttpMethod.GET],
      integration: new apigatewayIntegrations.HttpLambdaIntegration('AuthorityListReportsInt', authorityListReportsFn),
      authorizer: jwtAuthorizer,
    });
    // Reporte creado por el personal (tipo y urgencia elegidos). El grupo se comprueba en la Lambda.
    httpApi.addRoutes({
      path:       '/authority/reports',
      methods:    [apigateway.HttpMethod.POST],
      integration: new apigatewayIntegrations.HttpLambdaIntegration('AuthorityCreateReportInt', createReportFn),
      authorizer: jwtAuthorizer,
    });    httpApi.addRoutes({
      path:    '/presigned-url',
      methods: [apigateway.HttpMethod.GET],
      integration: new apigatewayIntegrations.HttpLambdaIntegration('PresignedUrlInt', getPresignedUrlFn),
    });

    // ── Rutas de incidentes públicos Trama (nuevas, sin auth) ─────────────
    httpApi.addRoutes({
      path:    '/api/incidents',
      methods: [apigateway.HttpMethod.GET],
      integration: new apigatewayIntegrations.HttpLambdaIntegration('ListIncidentsInt', listIncidentsFn),
    });
    httpApi.addRoutes({
      path:    '/api/sources/status',
      methods: [apigateway.HttpMethod.GET],
      integration: new apigatewayIntegrations.HttpLambdaIntegration('GetSourceStatusInt', getSourceStatusFn),
    });    httpApi.addRoutes({
      path:    '/api/incidents/{id}',
      methods: [apigateway.HttpMethod.GET],
      integration: new apigatewayIntegrations.HttpLambdaIntegration('GetIncidentInt', getIncidentFn),
    });

    // ═══════════════════════════════════════════════════════════════════════
    // Trama — escrituras ciudadanas, verificación con IA y administración (Paso 9)
    // ═══════════════════════════════════════════════════════════════════════
    const requestsTable = new dynamodb.Table(this, 'IncidentRequestsTable', {
      tableName:    'trama-incident-requests',
      partitionKey: { name: 'requestId', type: dynamodb.AttributeType.STRING },
      billingMode:  dynamodb.BillingMode.PAY_PER_REQUEST,
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });
    requestsTable.addGlobalSecondaryIndex({
      indexName:    'owner-createdAt-index',
      partitionKey: { name: 'ownerSub',  type: dynamodb.AttributeType.STRING },
      sortKey:      { name: 'createdAt', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // Modelo visual. Por defecto Amazon Nova Lite mediante el perfil de inferencia «us.».
    // Cambiar con: cdk deploy -c visionModelId=<modelo o perfil>
    const visionModelId: string = this.node.tryGetContext('visionModelId') || 'us.amazon.nova-lite-v1:0';
    const baseModelId = visionModelId.replace(/^(us|eu|apac|global)\./, '');

    const writesEnv: Record<string, string> = {
      INCIDENTS_TABLE_NAME: incidentsTable.tableName,
      REQUESTS_TABLE_NAME:  requestsTable.tableName,
      PHOTOS_BUCKET:        photosBucket.bucketName,
      ADMIN_GROUP:          adminGroupName,
      REGION:               'us-east-2',
    };
    const writesFn = (id: string, name: string, entry: string, extra: Partial<lambdaNodejs.NodejsFunctionProps> = {}) =>
      new lambdaNodejs.NodejsFunction(this, id, {
        ...lambdaDefaults,
        functionName: name,
        entry: path.join(__dirname, `../lambda/handlers/${entry}.ts`),
        environment: writesEnv,
        ...extra,
      });

    // Verificación asíncrona con Bedrock: sin reintentos automáticos (la solicitud
    // queda en «error» y el ciudadano puede reenviar con otro clientRequestId).
    const verifyRequestFn = writesFn('VerifyIncidentRequest', 'trama-verifyIncidentRequest', 'verifyIncidentRequest', {
      timeout: cdk.Duration.seconds(60),
      memorySize: 512,
      retryAttempts: 0,
      environment: { ...writesEnv, VISION_MODEL_ID: visionModelId, BEDROCK_REGION: 'us-east-2' },
    });
    const createUploadFn   = writesFn('CreateUploadUrl', 'trama-createUploadUrl', 'createUploadUrl');
    const createRequestFn  = writesFn('CreateIncidentRequest', 'trama-createIncidentRequest', 'createIncidentRequest', {
      environment: { ...writesEnv, VERIFY_FUNCTION_NAME: verifyRequestFn.functionName },
    });
    const listRequestsFn   = writesFn('ListIncidentRequests', 'trama-listIncidentRequests', 'listIncidentRequests');
    const getRequestFn     = writesFn('GetIncidentRequest', 'trama-getIncidentRequest', 'getIncidentRequest');
    const adminListFn      = writesFn('AdminListIncidents', 'trama-adminListIncidents', 'adminListIncidents');
    const adminUpdateFn    = writesFn('AdminUpdateIncident', 'trama-adminUpdateIncident', 'adminUpdateIncident');

    // Permisos mínimos por función
    photosBucket.grantPut(createUploadFn, 'requests/*');
    requestsTable.grantReadWriteData(createRequestFn);
    incidentsTable.grantReadData(createRequestFn);
    verifyRequestFn.grantInvoke(createRequestFn);
    requestsTable.grantReadData(listRequestsFn);
    requestsTable.grantReadData(getRequestFn);
    requestsTable.grantReadWriteData(verifyRequestFn);
    incidentsTable.grantReadWriteData(verifyRequestFn);
    photosBucket.grantRead(verifyRequestFn, 'requests/*');
    incidentsTable.grantReadData(adminListFn);
    incidentsTable.grantReadWriteData(adminUpdateFn);

    verifyRequestFn.addToRolePolicy(new iam.PolicyStatement({
      actions: ['bedrock:InvokeModel'],
      resources: [
        `arn:aws:bedrock:*::foundation-model/${baseModelId}`,
        `arn:aws:bedrock:${this.region}:${this.account}:inference-profile/${visionModelId}`,
      ],
    }));

    // Rutas autenticadas: el autorizador JWT verifica el token de Cognito y las
    // Lambdas obtienen usuario y grupo de sus claims. La administración se valida
    // además en el servidor (grupo ADMIN_GROUP).
    const authRoute = (p: string, method: apigateway.HttpMethod, id: string, fn: lambda.IFunction) =>
      httpApi.addRoutes({
        path: p, methods: [method], authorizer: jwtAuthorizer,
        integration: new apigatewayIntegrations.HttpLambdaIntegration(id, fn),
      });
    authRoute('/api/uploads',                 apigateway.HttpMethod.POST,  'CreateUploadInt',   createUploadFn);
    authRoute('/api/incident-requests',       apigateway.HttpMethod.POST,  'CreateRequestInt',  createRequestFn);
    authRoute('/api/incident-requests',       apigateway.HttpMethod.GET,   'ListRequestsInt',   listRequestsFn);
    authRoute('/api/incident-requests/{id}',  apigateway.HttpMethod.GET,   'GetRequestInt',     getRequestFn);
    authRoute('/api/admin/incidents',         apigateway.HttpMethod.GET,   'AdminListInt',      adminListFn);
    authRoute('/api/admin/incidents/{id}',    apigateway.HttpMethod.PATCH, 'AdminUpdateInt',    adminUpdateFn);

    // ── Alertas en vivo (todo el Perú) y correcciones del administrador ──
    const liveOverridesTable = new dynamodb.Table(this, 'LiveOverridesTable', {
      tableName: 'trama-live-overrides',
      partitionKey: { name: 'alertId', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: 'expiresAt',
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });
    const liveEnv = { REGION: 'us-east-2', LIVE_OVERRIDES_TABLE_NAME: liveOverridesTable.tableName, ADMIN_GROUP: adminGroupName };
    const liveAlertsFn = new lambdaNodejs.NodejsFunction(this, 'LiveAlerts', {
      ...lambdaDefaults, functionName: 'trama-liveAlerts',
      entry: path.join(__dirname, '../lambda/handlers/liveAlerts.ts'), environment: liveEnv,
    });
    const adminLiveAlertFn = new lambdaNodejs.NodejsFunction(this, 'AdminLiveAlert', {
      ...lambdaDefaults, functionName: 'trama-adminLiveAlert',
      entry: path.join(__dirname, '../lambda/handlers/adminLiveAlert.ts'), environment: liveEnv,
    });
    liveOverridesTable.grantReadData(liveAlertsFn);
    liveOverridesTable.grantReadWriteData(adminLiveAlertFn);
    httpApi.addRoutes({
      path: '/api/live-alerts', methods: [apigateway.HttpMethod.GET],
      integration: new apigatewayIntegrations.HttpLambdaIntegration('LiveAlertsInt', liveAlertsFn),
    });
    authRoute('/api/admin/live-alerts/{id}', apigateway.HttpMethod.PUT,    'AdminLivePutInt',    adminLiveAlertFn);
    authRoute('/api/admin/live-alerts/{id}', apigateway.HttpMethod.DELETE, 'AdminLiveDeleteInt', adminLiveAlertFn);

    // Usuarios registrados: se define más abajo, junto a cuentas y perfiles (trama-adminUsers).

    new cdk.CfnOutput(this, 'IncidentRequestsTableName', {
      value: requestsTable.tableName,
      description: 'DynamoDB table for citizen add/remove requests',
    });
    new cdk.CfnOutput(this, 'VisionModelId', {
      value: visionModelId,
      description: 'Bedrock model or inference profile used for photo verification',
    });
    new cdk.CfnOutput(this, 'AdminGroupName', {
      value: adminGroupName,
      description: 'Cognito group allowed to use /api/admin/*',
    });

    // ═══════════════════════════════════════════════════════════════════════
    // Tiempo real: API Gateway WebSocket + DynamoDB Streams
    // El navegador abre wss://…/prod?token=<ID token de Cognito>. La ruta $connect valida el
    // token y el grupo (trama-admin o trama-autoridad). Los cambios de alertanino-reports
    // llegan por el stream y se reparten a las conexiones guardadas.
    // ═══════════════════════════════════════════════════════════════════════
    const wsConnectionsTable = new dynamodb.Table(this, 'WsConnectionsTable', {
      tableName:    'trama-ws-connections',
      partitionKey: { name: 'connectionId', type: dynamodb.AttributeType.STRING },
      billingMode:  dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: 'expiresAt',
      removalPolicy: cdk.RemovalPolicy.DESTROY,   // solo conexiones efímeras
    });
    const wsHandlerFn = new lambdaNodejs.NodejsFunction(this, 'WsHandler', {
      ...lambdaDefaults,
      functionName: 'trama-wsHandler',
      entry: path.join(__dirname, '../lambda/ws/wsHandler.ts'),
      environment: {
        ...lambdaEnv,
        CONNECTIONS_TABLE_NAME: wsConnectionsTable.tableName,
        USER_POOL_ID: userPool.userPoolId,
        USER_POOL_CLIENT_ID: userPoolClient.userPoolClientId,
        ALLOWED_ORIGINS: allowedWebOrigins.join(','),
      },
    });
    wsConnectionsTable.grant(wsHandlerFn, 'dynamodb:PutItem', 'dynamodb:DeleteItem');
    const webSocketApi = new apigateway.WebSocketApi(this, 'ReportsWebSocketApi', {
      apiName: 'trama-ws',
      connectRouteOptions:    { integration: new apigatewayIntegrations.WebSocketLambdaIntegration('WsConnectInt', wsHandlerFn) },
      disconnectRouteOptions: { integration: new apigatewayIntegrations.WebSocketLambdaIntegration('WsDisconnectInt', wsHandlerFn) },
      defaultRouteOptions:    { integration: new apigatewayIntegrations.WebSocketLambdaIntegration('WsDefaultInt', wsHandlerFn) },
    });
    const webSocketStage = new apigateway.WebSocketStage(this, 'ReportsWebSocketStage', {
      webSocketApi, stageName: 'prod', autoDeploy: true,
      throttle: { rateLimit: 50, burstLimit: 100 },
    });
    const wsFanoutFn = new lambdaNodejs.NodejsFunction(this, 'WsFanout', {
      ...lambdaDefaults,
      functionName: 'trama-wsFanout',
      entry: path.join(__dirname, '../lambda/ws/fanout.ts'),
      environment: { REGION: 'us-east-2', CONNECTIONS_TABLE_NAME: wsConnectionsTable.tableName, WS_CALLBACK_URL: webSocketStage.callbackUrl },
    });
    wsConnectionsTable.grant(wsFanoutFn, 'dynamodb:Scan', 'dynamodb:DeleteItem');
    webSocketApi.grantManageConnections(wsFanoutFn);
    wsFanoutFn.addEventSource(new eventSources.DynamoEventSource(reportsTable, {
      startingPosition: lambda.StartingPosition.LATEST,
      batchSize: 25,
      retryAttempts: 2,
      bisectBatchOnError: true,
    }));
    new cdk.CfnOutput(this, 'WebSocketUrl', {
      value: webSocketStage.url,
      description: 'WebSocket del panel de autoridades (requiere ?token=)',
    });

    // ═══════════════════════════════════════════════════════════════════════
    // Cuentas: perfil, alertas de la administración y usuarios registrados
    // La zona y la foto del perfil viven en `trama-profiles` (no se toca el User Pool).
    // ═══════════════════════════════════════════════════════════════════════
    const profilesTable = new dynamodb.Table(this, 'ProfilesTable', {
      tableName:    'trama-profiles',
      partitionKey: { name: 'userId', type: dynamodb.AttributeType.STRING },
      billingMode:  dynamodb.BillingMode.PAY_PER_REQUEST,
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });
    const alertsTable = new dynamodb.Table(this, 'AdminAlertsTable', {
      tableName:    'trama-alerts',
      partitionKey: { name: 'alertId', type: dynamodb.AttributeType.STRING },
      billingMode:  dynamodb.BillingMode.PAY_PER_REQUEST,
      stream:       dynamodb.StreamViewType.NEW_IMAGE,
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });
    const accountsEnv = {
      ...lambdaEnv,
      PROFILES_TABLE_NAME: profilesTable.tableName,
      ALERTS_TABLE_NAME: alertsTable.tableName,
      USER_POOL_ID: userPool.userPoolId,
      REQUESTS_TABLE_NAME: requestsTable.tableName,
      CONNECTIONS_TABLE_NAME: wsConnectionsTable.tableName,
    };
    const accountFn = (id: string, name: string, file: string, memory = 256) => new lambdaNodejs.NodejsFunction(this, id, {
      ...lambdaDefaults, functionName: name, memorySize: memory,
      entry: path.join(__dirname, `../lambda/handlers/${file}.ts`), environment: accountsEnv,
    });
    const meFn = accountFn('MeAccount', 'trama-me', 'me');
    // «Mis reportes»: cada cuenta lee solo los suyos (índice author-createdAt-index + lectura por clave)
    const myReportsFn = accountFn('MyReports', 'trama-myReports', 'myReports');
    reportsTable.grantReadData(myReportsFn);
    photosBucket.grantRead(myReportsFn, 'photos/*');
    photosBucket.grantRead(myReportsFn, 'public/*');
    // «Visto»: la primera vez que una autoridad abre el detalle de un reporte
    const reportSeenFn = accountFn('ReportSeen', 'trama-reportSeen', 'reportSeen');
    reportsTable.grantReadWriteData(reportSeenFn);
    const alertsPublicFn = accountFn('AlertsPublic', 'trama-alertsPublic', 'alertsPublic');
    const adminAlertsFn = accountFn('AdminAlerts', 'trama-adminAlerts', 'adminAlerts');
    const adminUsersFn = accountFn('AdminUsers', 'trama-adminUsers', 'adminUsers', 512);

    // Permisos mínimos por función
    profilesTable.grantReadWriteData(meFn);
    reportsTable.grantReadWriteData(meFn);                          // quitar authorId (índice author-createdAt-index)
    requestsTable.grantReadWriteData(meFn);                         // anonimizar solicitudes antiguas
    wsConnectionsTable.grant(meFn, 'dynamodb:Scan', 'dynamodb:DeleteItem');
    photosBucket.grantRead(meFn, 'avatars/*');
    photosBucket.grantPut(meFn, 'avatars/*');
    photosBucket.grantDelete(meFn, 'avatars/*');
    meFn.addToRolePolicy(new iam.PolicyStatement({ actions: ['cognito-idp:AdminGetUser', 'cognito-idp:AdminDeleteUser'], resources: [userPool.userPoolArn] }));

    alertsTable.grantReadData(alertsPublicFn);
    photosBucket.grantRead(alertsPublicFn, 'alerts/*');

    alertsTable.grantReadWriteData(adminAlertsFn);
    photosBucket.grantRead(adminAlertsFn, 'alerts/*');
    photosBucket.grantPut(adminAlertsFn, 'alerts/*');
    photosBucket.grantDelete(adminAlertsFn, 'alerts/*');

    profilesTable.grantReadData(adminUsersFn);
    adminUsersFn.addToRolePolicy(new iam.PolicyStatement({ actions: ['cognito-idp:ListUsers', 'cognito-idp:ListUsersInGroup'], resources: [userPool.userPoolArn] }));

    // El WebSocket lee la zona del perfil y reparte las alertas nuevas
    wsHandlerFn.addEnvironment('PROFILES_TABLE_NAME', profilesTable.tableName);
    profilesTable.grantReadData(wsHandlerFn);
    wsFanoutFn.addEnvironment('PHOTOS_BUCKET', photosBucket.bucketName);
    photosBucket.grantRead(wsFanoutFn, 'alerts/*');
    wsFanoutFn.addEventSource(new eventSources.DynamoEventSource(alertsTable, {
      startingPosition: lambda.StartingPosition.LATEST,
      batchSize: 10,
      retryAttempts: 2,
      bisectBatchOnError: true,
    }));

    // Rutas. Con JWT: perfil propio, reporte con sesión y administración (el grupo se vuelve a comprobar en cada Lambda).
    const accRoute = (p: string, method: apigateway.HttpMethod, id: string, fn: lambda.IFunction) => authRoute(p, method, id, fn);
    accRoute('/api/me',                    apigateway.HttpMethod.GET,    'MeGetInt',        meFn);
    accRoute('/api/me',                    apigateway.HttpMethod.PUT,    'MePutInt',        meFn);
    accRoute('/api/me',                    apigateway.HttpMethod.DELETE, 'MeDeleteInt',     meFn);
    accRoute('/api/me/photo-upload',       apigateway.HttpMethod.POST,   'MePhotoInt',      meFn);
    accRoute('/api/reports',               apigateway.HttpMethod.POST,   'ReportAuthedInt', createReportFn);
    accRoute('/api/my-reports',            apigateway.HttpMethod.GET,    'MyReportsInt',    myReportsFn);
    accRoute('/authority/reports/{id}/seen', apigateway.HttpMethod.POST, 'ReportSeenInt',   reportSeenFn);
    accRoute('/api/admin/alerts',          apigateway.HttpMethod.GET,    'AdminAlertsGetInt',    adminAlertsFn);
    accRoute('/api/admin/alerts',          apigateway.HttpMethod.POST,   'AdminAlertsPostInt',   adminAlertsFn);
    accRoute('/api/admin/alerts/{id}',     apigateway.HttpMethod.DELETE, 'AdminAlertsDeleteInt', adminAlertsFn);
    accRoute('/api/admin/alerts/upload-url', apigateway.HttpMethod.POST, 'AdminAlertsUploadInt', adminAlertsFn);
    accRoute('/api/admin/users',           apigateway.HttpMethod.GET,    'AdminUsersInt',   adminUsersFn);
    httpApi.addRoutes({
      path: '/api/alerts', methods: [apigateway.HttpMethod.GET],
      integration: new apigatewayIntegrations.HttpLambdaIntegration('AlertsPublicInt', alertsPublicFn),
    });

    // ═══════════════════════════════════════════════════════════════════════
    // Outputs
    // ═══════════════════════════════════════════════════════════════════════
    new cdk.CfnOutput(this, 'ApiUrl', {
      value:       httpApi.apiEndpoint,
      description: 'API Gateway endpoint URL',
      exportName:  'AlertaNinoApiUrl',
    });
    new cdk.CfnOutput(this, 'CloudFrontUrl', {
      value:       `https://${distribution.distributionDomainName}`,
      description: 'Frontend CloudFront URL',
      exportName:  'AlertaNinoFrontendUrl',
    });
    new cdk.CfnOutput(this, 'FrontendBucketName', {
      value:       frontendBucket.bucketName,
      description: 'S3 bucket for frontend deployment',
      exportName:  'AlertaNinoFrontendBucket',
    });
    new cdk.CfnOutput(this, 'UserPoolId', {
      value:       userPool.userPoolId,
      description: 'Cognito User Pool ID',
      exportName:  'AlertaNinoUserPoolId',
    });
    new cdk.CfnOutput(this, 'UserPoolClientId', {
      value:       userPoolClient.userPoolClientId,
      description: 'Cognito App Client ID',
      exportName:  'AlertaNinoUserPoolClientId',
    });
    new cdk.CfnOutput(this, 'PhotosBucketName', {
      value:       photosBucket.bucketName,
      description: 'S3 bucket for photos',
      exportName:  'AlertaNinoPhotosBucket',
    });
    new cdk.CfnOutput(this, 'AlertTopicArn', {
      value:       alertTopic.topicArn,
      description: 'SNS topic ARN for critical alerts',
    });
    new cdk.CfnOutput(this, 'IncidentsTableName', {
      value:       incidentsTable.tableName,
      description: 'DynamoDB table for Trama consolidated incidents',
      exportName:  'TramaIncidentsTable',
    });
  }
}

