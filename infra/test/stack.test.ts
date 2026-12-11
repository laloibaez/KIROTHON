import * as cdk from 'aws-cdk-lib';
import { Template, Match } from 'aws-cdk-lib/assertions';
import { AlertaNinoStack } from '../lib/alertanino-stack';

// Bundling real con esbuild es lento; para el test basta con el template.
process.env.CDK_DOCKER = 'false';

function synth(ctx: Record<string, string> = {}) {
  const app = new cdk.App({ context: { 'aws:cdk:bundling-stacks': [], ...ctx } });
  return Template.fromStack(new AlertaNinoStack(app, 'TestStack', { env: { account: '111111111111', region: 'us-east-2' } }));
}

describe('Stack Trama', () => {
  const t = synth();

  it('EventBridge Scheduler de SINPAD existe y está DESACTIVADO por defecto', () => {
    t.hasResourceProperties('AWS::Scheduler::Schedule', {
      Name: 'trama-sinpad-probe',
      State: 'DISABLED',
      ScheduleExpression: 'rate(30 minutes)',
    });
  });

  it('solo se activa con -c sinpadSchedule=ENABLED', () => {
    synth({ sinpadSchedule: 'ENABLED' }).hasResourceProperties('AWS::Scheduler::Schedule', { State: 'ENABLED' });
  });

  it('rutas públicas de incidentes sin authorizer y PATCH protegido', () => {
    t.hasResourceProperties('AWS::ApiGatewayV2::Route', { RouteKey: 'GET /api/incidents', AuthorizationType: 'NONE' });
    t.hasResourceProperties('AWS::ApiGatewayV2::Route', { RouteKey: 'GET /api/incidents/{id}', AuthorizationType: 'NONE' });
    t.hasResourceProperties('AWS::ApiGatewayV2::Route', { RouteKey: 'PATCH /reports/{id}', AuthorizationType: 'JWT' });
    t.hasResourceProperties('AWS::ApiGatewayV2::Route', { RouteKey: 'GET /authority/reports', AuthorizationType: 'JWT' });
    t.hasResourceProperties('AWS::ApiGatewayV2::Route', { RouteKey: 'GET /reports', AuthorizationType: 'NONE' });
  });

  it('tablas: reportes, incidentes y hashes de fotos', () => {
    t.resourceCountIs('AWS::DynamoDB::Table', 3);
    t.hasResourceProperties('AWS::DynamoDB::Table', { TableName: 'trama-photo-hashes' });
    t.hasResourceProperties('AWS::DynamoDB::Table', { TableName: 'alertanino-reports' });
    t.hasResourceProperties('AWS::DynamoDB::Table', { TableName: 'trama-incidents' });
  });

  it('la Lambda de sondeo no tiene permisos sobre DynamoDB', () => {
    const policies = t.findResources('AWS::IAM::Policy');
    const probeRole = Object.entries(t.findResources('AWS::IAM::Role'))
      .find(([id]) => id.startsWith('ProbeSinpad'))?.[0];
    expect(probeRole).toBeDefined();
    const attached = Object.values(policies).filter(p =>
      JSON.stringify(p.Properties.Roles ?? []).includes(probeRole!));
    expect(JSON.stringify(attached)).not.toMatch(/dynamodb:/);
    t.hasResourceProperties('AWS::Lambda::Function', { FunctionName: 'trama-probeSinpad', Environment: Match.objectLike({ Variables: { REGION: 'us-east-2' } }) });
  });
});
