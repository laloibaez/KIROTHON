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
import * as path from 'path';

export class AlertaNinoStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const alertEmail =
      this.node.tryGetContext('alertEmail') ||
      process.env.ALERT_EMAIL ||
      'alertanino@example.com';

    // ═══════════════════════════════════════════════════════════════════════
    // DynamoDB — reportes ciudadanos (tabla existente, sin cambios)
    // ═══════════════════════════════════════════════════════════════════════
    const reportsTable = new dynamodb.Table(this, 'ReportsTable', {
      tableName: 'alertanino-reports',
      partitionKey: { name: 'reportId', type: dynamodb.AttributeType.STRING },
      sortKey:      { name: 'createdAt', type: dynamodb.AttributeType.STRING },
      billingMode:  dynamodb.BillingMode.PAY_PER_REQUEST,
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
    // S3 — fotos ciudadanas
    // ═══════════════════════════════════════════════════════════════════════
    const photosBucket = new s3.Bucket(this, 'PhotosBucket', {
      bucketName: `alertanino-photos-${this.account}`,
      cors: [{
        allowedMethods: [s3.HttpMethods.PUT, s3.HttpMethods.GET],
        allowedOrigins: ['*'],
        allowedHeaders: ['*'],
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
      displayName: 'AlertaNiño — Incidentes Críticos',
    });
    alertTopic.addSubscription(new snsSubscriptions.EmailSubscription(alertEmail));

    // ═══════════════════════════════════════════════════════════════════════
    // Cognito
    // ═══════════════════════════════════════════════════════════════════════
    // Un solo User Pool para ciudadanos y administración (se conserva el ID lógico
    // y el nombre para no reemplazarlo). Las cuentas ciudadanas se registran solas
    // con correo verificado; la administración es el grupo ADMIN_GROUP.
    // Para desactivar el registro: cdk deploy -c citizenSignUp=false
    const citizenSignUp = (this.node.tryGetContext('citizenSignUp') ?? 'true') !== 'false';
    const adminGroupName: string = this.node.tryGetContext('adminGroup') || 'trama-admin';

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

    // Grupo de administración. Las cuentas se agregan con:
    //   aws cognito-idp admin-add-user-to-group --user-pool-id <id> --username <correo> --group-name trama-admin
    new cognito.CfnUserPoolGroup(this, 'TramaAdminGroup', {
      userPoolId:  userPool.userPoolId,
      groupName:   adminGroupName,
      description: 'Administración de Trama: edición directa, retiro y restauración de incidentes',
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
    reportsTable.grantReadData(listReportsFn);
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
          apigateway.CorsHttpMethod.OPTIONS,
        ],
        allowOrigins: ['*'],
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
    // Frontend — S3 + CloudFront
    // ═══════════════════════════════════════════════════════════════════════
    const frontendBucket = new s3.Bucket(this, 'FrontendBucket', {
      bucketName: `alertanino-frontend-${this.account}`,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      removalPolicy:     cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    const oac = new cloudfront.S3OriginAccessControl(this, 'FrontendOAC', {
      description: 'OAC for AlertaNino frontend',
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
