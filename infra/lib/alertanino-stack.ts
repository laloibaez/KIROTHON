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

    const alertEmail = this.node.tryGetContext('alertEmail') || process.env.ALERT_EMAIL || 'alertanino@example.com';

    // ─── DynamoDB ────────────────────────────────────────────────────────────
    const reportsTable = new dynamodb.Table(this, 'ReportsTable', {
      tableName: 'alertanino-reports',
      partitionKey: { name: 'reportId', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'createdAt', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    reportsTable.addGlobalSecondaryIndex({
      indexName: 'status-createdAt-index',
      partitionKey: { name: 'status', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'createdAt', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    reportsTable.addGlobalSecondaryIndex({
      indexName: 'urgency-createdAt-index',
      partitionKey: { name: 'urgency', type: dynamodb.AttributeType.NUMBER },
      sortKey: { name: 'createdAt', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // ─── S3 Fotos ────────────────────────────────────────────────────────────
    const photosBucket = new s3.Bucket(this, 'PhotosBucket', {
      bucketName: `alertanino-photos-${this.account}`,
      cors: [
        {
          allowedMethods: [s3.HttpMethods.PUT, s3.HttpMethods.GET],
          allowedOrigins: ['*'],
          allowedHeaders: ['*'],
          maxAge: 3000,
        },
      ],
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    // ─── SNS Topic ───────────────────────────────────────────────────────────
    const alertTopic = new sns.Topic(this, 'AlertTopic', {
      topicName: 'alertanino-critical',
      displayName: 'AlertaNiño — Incidentes Críticos',
    });

    alertTopic.addSubscription(new snsSubscriptions.EmailSubscription(alertEmail));

    // ─── Cognito ─────────────────────────────────────────────────────────────
    const userPool = new cognito.UserPool(this, 'AuthorityPool', {
      userPoolName: 'alertanino-authorities',
      selfSignUpEnabled: false,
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
      authFlows: {
        userPassword: true,
        userSrp: true,
      },
      accessTokenValidity: cdk.Duration.hours(8),
      idTokenValidity: cdk.Duration.hours(8),
    });

    // ─── Lambda shared environment + permissions ──────────────────────────────
    const lambdaEnv = {
      TABLE_NAME: reportsTable.tableName,
      PHOTOS_BUCKET: photosBucket.bucketName,
      ALERT_TOPIC_ARN: alertTopic.topicArn,
      REGION: 'us-east-2',
      // USE_BEDROCK=true activa Claude 3 Haiku. Por defecto usa clasificador por reglas.
      USE_BEDROCK: this.node.tryGetContext('useBedrock') || 'false',
    };

    const lambdaDefaults: lambdaNodejs.NodejsFunctionProps = {
      runtime: lambda.Runtime.NODEJS_20_X,
      architecture: lambda.Architecture.ARM_64,
      timeout: cdk.Duration.seconds(29),
      memorySize: 256,
      bundling: {
        minify: true,
        sourceMap: false,
        target: 'es2020',
        externalModules: ['@aws-sdk/*'],
      },
      environment: lambdaEnv,
    };

    // ─── Lambda Functions ────────────────────────────────────────────────────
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
      timeout: cdk.Duration.seconds(30),
      entry: path.join(__dirname, '../lambda/handlers/classifyReport.ts'),
    });

    // ─── Permissions ─────────────────────────────────────────────────────────
    reportsTable.grantReadWriteData(createReportFn);
    reportsTable.grantReadData(listReportsFn);
    reportsTable.grantReadWriteData(updateReportFn);
    reportsTable.grantReadWriteData(classifyReportFn);
    photosBucket.grantPut(getPresignedUrlFn);
    photosBucket.grantRead(classifyReportFn);
    alertTopic.grantPublish(classifyReportFn);

    // createReport invoca classifyReport de forma asíncrona
    classifyReportFn.grantInvoke(createReportFn);
    createReportFn.addEnvironment('CLASSIFY_FUNCTION_NAME', classifyReportFn.functionName);

    // Bedrock permissions (usadas cuando USE_BEDROCK=true)
    const bedrockPolicy = new iam.PolicyStatement({
      actions: ['bedrock:InvokeModel'],
      resources: [`arn:aws:bedrock:us-east-2::foundation-model/anthropic.claude-3-haiku-20240307-v1:0`],
    });
    classifyReportFn.addToRolePolicy(bedrockPolicy);

    // ─── API Gateway HTTP API ────────────────────────────────────────────────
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

    // JWT Authorizer (Cognito)
    const jwtAuthorizer = new apigatewayAuthorizers.HttpJwtAuthorizer(
      'CognitoAuthorizer',
      `https://cognito-idp.us-east-2.amazonaws.com/${userPool.userPoolId}`,
      {
        jwtAudience: [userPoolClient.userPoolClientId],
      }
    );

    // Routes
    httpApi.addRoutes({
      path: '/reports',
      methods: [apigateway.HttpMethod.POST],
      integration: new apigatewayIntegrations.HttpLambdaIntegration('CreateReportInt', createReportFn),
    });

    httpApi.addRoutes({
      path: '/reports',
      methods: [apigateway.HttpMethod.GET],
      integration: new apigatewayIntegrations.HttpLambdaIntegration('ListReportsInt', listReportsFn),
    });

    httpApi.addRoutes({
      path: '/reports/{id}',
      methods: [apigateway.HttpMethod.PATCH],
      integration: new apigatewayIntegrations.HttpLambdaIntegration('UpdateReportInt', updateReportFn),
      authorizer: jwtAuthorizer,
    });

    httpApi.addRoutes({
      path: '/presigned-url',
      methods: [apigateway.HttpMethod.GET],
      integration: new apigatewayIntegrations.HttpLambdaIntegration('PresignedUrlInt', getPresignedUrlFn),
    });

    // ─── Frontend S3 + CloudFront ────────────────────────────────────────────
    const frontendBucket = new s3.Bucket(this, 'FrontendBucket', {
      bucketName: `alertanino-frontend-${this.account}`,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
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
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
      },
      defaultRootObject: 'index.html',
      errorResponses: [
        {
          httpStatus: 403,
          responseHttpStatus: 200,
          responsePagePath: '/index.html',
        },
        {
          httpStatus: 404,
          responseHttpStatus: 200,
          responsePagePath: '/index.html',
        },
      ],
    });

    // ─── Outputs ─────────────────────────────────────────────────────────────
    new cdk.CfnOutput(this, 'ApiUrl', {
      value: httpApi.apiEndpoint,
      description: 'API Gateway endpoint URL',
      exportName: 'AlertaNinoApiUrl',
    });

    new cdk.CfnOutput(this, 'CloudFrontUrl', {
      value: `https://${distribution.distributionDomainName}`,
      description: 'Frontend CloudFront URL',
      exportName: 'AlertaNinoFrontendUrl',
    });

    new cdk.CfnOutput(this, 'FrontendBucketName', {
      value: frontendBucket.bucketName,
      description: 'S3 bucket for frontend deployment',
      exportName: 'AlertaNinoFrontendBucket',
    });

    new cdk.CfnOutput(this, 'UserPoolId', {
      value: userPool.userPoolId,
      description: 'Cognito User Pool ID',
      exportName: 'AlertaNinoUserPoolId',
    });

    new cdk.CfnOutput(this, 'UserPoolClientId', {
      value: userPoolClient.userPoolClientId,
      description: 'Cognito App Client ID',
      exportName: 'AlertaNinoUserPoolClientId',
    });

    new cdk.CfnOutput(this, 'PhotosBucketName', {
      value: photosBucket.bucketName,
      description: 'S3 bucket for photos',
      exportName: 'AlertaNinoPhotosBucket',
    });

    new cdk.CfnOutput(this, 'AlertTopicArn', {
      value: alertTopic.topicArn,
      description: 'SNS topic ARN for critical alerts',
    });
  }
}
