/**
 * Dependencias reales (DynamoDB, S3, Lambda, Bedrock) leídas del entorno de la Lambda,
 * y el adaptador HTTP común a los handlers.
 */
import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { S3Client, HeadObjectCommand, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { LambdaClient, InvokeCommand } from '@aws-sdk/client-lambda';
import type { Clock, Dispatcher, PhotoStore } from './ports';
import { DynamoIncidentsRepo, DynamoRequestsRepo, documentClient } from './dynamoRepos';
import { BedrockVisionModel } from './vision';
import { HttpError } from './errors';
import type { AppDeps, Result } from './app';
import type { VerificationDeps } from './verification';

const env = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`Falta la variable de entorno ${k}`);
  return v;
};
const region = () => process.env.REGION || process.env.AWS_REGION || 'us-east-2';

export class S3PhotoStore implements PhotoStore {
  private s3: S3Client;
  constructor(private bucket: string, r: string) { this.s3 = new S3Client({ region: r }); }

  async head(key: string) {
    try {
      const h = await this.s3.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return { contentType: (h.ContentType ?? '').toLowerCase(), size: h.ContentLength ?? 0 };
    } catch (e) {
      const name = e instanceof Error ? e.name : '';
      if (name === 'NotFound' || name === 'NoSuchKey') return undefined;
      throw e;
    }
  }

  async read(key: string) {
    const o = await this.s3.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    if (!o.Body) throw new Error('Objeto vacío');
    return o.Body.transformToByteArray();
  }

  presignPut(key: string, contentType: string) {
    return getSignedUrl(this.s3, new PutObjectCommand({ Bucket: this.bucket, Key: key, ContentType: contentType }), { expiresIn: 300 });
  }
}

class LambdaDispatcher implements Dispatcher {
  private client: LambdaClient;
  constructor(private fn: string, r: string) { this.client = new LambdaClient({ region: r }); }
  async dispatch(requestId: string) {
    await this.client.send(new InvokeCommand({
      FunctionName: this.fn, InvocationType: 'Event', Payload: Buffer.from(JSON.stringify({ requestId })),
    }));
  }
}

const clock: Clock = { now: () => new Date() };

let cached: AppDeps | undefined;
let incidentsRepo: DynamoIncidentsRepo | undefined;

function incidents() {
  incidentsRepo ??= new DynamoIncidentsRepo(documentClient(region()), env('INCIDENTS_TABLE_NAME'));
  return incidentsRepo;
}

function lazy<T>(make: () => T): () => T {
  let v: T | undefined;
  return () => (v ??= make());
}

/**
 * Dependencias de las rutas HTTP. Cada cliente se crea una vez por contenedor y
 * solo si la ruta lo usa (cada Lambda tiene variables de entorno distintas).
 */
export function appDeps(): AppDeps {
  if (cached) return cached;
  const requests = lazy(() => new DynamoRequestsRepo(documentClient(region()), env('REQUESTS_TABLE_NAME')));
  const photos = lazy(() => new S3PhotoStore(env('PHOTOS_BUCKET'), region()));
  const dispatcher = lazy(() => new LambdaDispatcher(env('VERIFY_FUNCTION_NAME'), region()));
  cached = {
    get requests() { return requests(); },
    get incidents() { return incidents(); },
    get photos() { return photos(); },
    get dispatcher() { return dispatcher(); },
    clock,
  };
  return cached;
}

export function publicIncidentsRepo() { return incidents(); }

export function verificationDeps(): VerificationDeps {
  const doc = documentClient(region());
  return {
    requests: new DynamoRequestsRepo(doc, env('REQUESTS_TABLE_NAME')),
    incidents: incidents(),
    photos: new S3PhotoStore(env('PHOTOS_BUCKET'), region()),
    model: new BedrockVisionModel(env('VISION_MODEL_ID'), process.env.BEDROCK_REGION || region()),
    clock,
  };
}

const json = (statusCode: number, body: unknown): APIGatewayProxyResultV2 => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' },
  body: JSON.stringify(body),
});

/** Convierte un caso de uso en handler HTTP con errores uniformes { error, code }. */
export function http(run: (event: APIGatewayProxyEventV2) => Promise<Result>) {
  return async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> => {
    try {
      const r = await run(event);
      return json(r.status, r.body);
    } catch (e) {
      if (e instanceof HttpError) return json(e.status, { error: e.message, code: e.code });
      console.error(JSON.stringify({ msg: 'error no controlado', route: event.routeKey, error: e instanceof Error ? e.message : String(e) }));
      return json(500, { error: 'Error interno del servidor', code: 'INTERNAL' });
    }
  };
}
