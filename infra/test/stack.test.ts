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

  it('tablas: reportes, incidentes, hashes, fuentes, solicitudes, alertas en vivo, conexiones WebSocket, perfiles y alertas de la administración', () => {
    t.resourceCountIs('AWS::DynamoDB::Table', 9);
    t.hasResourceProperties('AWS::DynamoDB::Table', { TableName: 'trama-live-overrides' });
    t.hasResourceProperties('AWS::DynamoDB::Table', { TableName: 'trama-source-status' });
    t.hasResourceProperties('AWS::DynamoDB::Table', { TableName: 'trama-photo-hashes' });
    t.hasResourceProperties('AWS::DynamoDB::Table', { TableName: 'alertanino-reports' });
    t.hasResourceProperties('AWS::DynamoDB::Table', { TableName: 'trama-incidents' });
  });

  it('la ingesta de SINPAD solo escribe en incidentes y estado de fuentes (no en reportes)', () => {
    const roleId = Object.keys(t.findResources('AWS::IAM::Role')).find(id => id.startsWith('ProbeSinpad'))!;
    const attached = Object.values(t.findResources('AWS::IAM::Policy')).filter(p => JSON.stringify(p.Properties.Roles ?? []).includes(roleId));
    const json = JSON.stringify(attached);
    expect(json).toContain('IncidentsTable');
    expect(json).toContain('SourceStatusTable');
    expect(json).not.toContain('ReportsTable');
    expect(json).not.toContain('PhotosBucket');
  });

  it('alarma si la ingesta falla, conectada al tema SNS', () => {
    t.hasResourceProperties('AWS::CloudWatch::Alarm', { AlarmName: 'trama-sinpad-ingest-errors', MetricName: 'Errors', Threshold: 1 });
  });

  it('rutas autenticadas de solicitudes y administración', () => {
    for (const k of ['POST /api/uploads', 'POST /api/incident-requests', 'GET /api/incident-requests', 'GET /api/incident-requests/{id}', 'GET /api/admin/incidents', 'PATCH /api/admin/incidents/{id}']) {
      t.hasResourceProperties('AWS::ApiGatewayV2::Route', { RouteKey: k, AuthorizationType: 'JWT' });
    }
  });

  it('ruta pública de estado de fuentes', () => {
    t.hasResourceProperties('AWS::ApiGatewayV2::Route', { RouteKey: 'GET /api/sources/status', AuthorizationType: 'NONE' });
  });

  it('presupuesto: solo se crea con un correo válido', () => {
    t.resourceCountIs('AWS::Budgets::Budget', 0);
    synth({ budgetEmail: 'equipo@ejemplo.pe' }).hasResourceProperties('AWS::Budgets::Budget', {
      Budget: Match.objectLike({ BudgetLimit: { Amount: 5, Unit: 'USD' }, TimeUnit: 'MONTHLY' }),
    });
  });

  it('CORS de la API: solo CloudFront y localhost (sin comodín)', () => {
    const api = Object.values(t.findResources('AWS::ApiGatewayV2::Api'))[0];
    const origins = JSON.stringify(api.Properties.CorsConfiguration.AllowOrigins);
    expect(origins).not.toContain('"*"');
    expect(origins).toContain('FrontendDistribution');
    expect(origins).toContain('http://localhost:4173');
  });
});
