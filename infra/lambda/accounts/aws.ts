/** Implementaciones reales (DynamoDB, S3, Cognito) de los puertos de cuentas. */
import { randomUUID } from 'crypto';
import { BatchGetCommand, DeleteCommand, GetCommand, PutCommand, QueryCommand, ScanCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { S3Client, HeadObjectCommand, GetObjectCommand, PutObjectCommand, DeleteObjectCommand, ListObjectsV2Command, DeleteObjectsCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { CognitoIdentityProviderClient, AdminGetUserCommand, AdminDeleteUserCommand, ListUsersCommand, ListUsersInGroupCommand } from '@aws-sdk/client-cognito-identity-provider';
import { documentClient } from '../trama/dynamoRepos';
import type { AccountDeps, Anonymizer, AlertRecord, AlertsRepo, FileStore, Identity, IdentityUser, Profile, ProfilesRepo } from './model';

type Doc = ReturnType<typeof documentClient>;
const env = (k: string) => { const v = process.env[k]; if (!v) throw new Error(`Falta la variable de entorno ${k}`); return v; };
const region = () => process.env.REGION || process.env.AWS_REGION || 'us-east-2';

export class DynamoProfiles implements ProfilesRepo {
  constructor(private doc: Doc, private table: string) {}
  async get(userId: string) { return (await this.doc.send(new GetCommand({ TableName: this.table, Key: { userId } }))).Item as Profile | undefined; }
  async put(p: Profile) { await this.doc.send(new PutCommand({ TableName: this.table, Item: p })); }
  async delete(userId: string) { await this.doc.send(new DeleteCommand({ TableName: this.table, Key: { userId } })); }
  async batchGet(userIds: string[]) {
    if (!userIds.length) return [];
    const r = await this.doc.send(new BatchGetCommand({ RequestItems: { [this.table]: { Keys: userIds.map(userId => ({ userId })) } } }));
    return (r.Responses?.[this.table] ?? []) as Profile[];
  }
}

export class DynamoAlerts implements AlertsRepo {
  constructor(private doc: Doc, private table: string) {}
  async put(a: AlertRecord) { await this.doc.send(new PutCommand({ TableName: this.table, Item: a })); }
  async get(id: string) { return (await this.doc.send(new GetCommand({ TableName: this.table, Key: { alertId: id } }))).Item as AlertRecord | undefined; }
  async delete(id: string) { await this.doc.send(new DeleteCommand({ TableName: this.table, Key: { alertId: id } })); }
  /** Tabla pequeña (alertas de la administración): se lee entera y se ordena por fecha. */
  async list() {
    const out: AlertRecord[] = [];
    let key: Record<string, unknown> | undefined;
    do {
      const r = await this.doc.send(new ScanCommand({ TableName: this.table, ExclusiveStartKey: key }));
      out.push(...((r.Items ?? []) as AlertRecord[]));
      key = r.LastEvaluatedKey;
    } while (key && out.length < 2000);
    return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
}

export class S3Files implements FileStore {
  private s3: S3Client;
  constructor(private bucket: string, r: string) { this.s3 = new S3Client({ region: r }); }
  async head(key: string) {
    try {
      const h = await this.s3.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return { size: h.ContentLength ?? 0, contentType: (h.ContentType ?? '').toLowerCase() };
    } catch (e) {
      if (e instanceof Error && (e.name === 'NotFound' || e.name === 'NoSuchKey')) return undefined;
      throw e;
    }
  }
  async readStart(key: string, bytes: number) {
    const o = await this.s3.send(new GetObjectCommand({ Bucket: this.bucket, Key: key, Range: `bytes=0-${bytes - 1}` }));
    return o.Body!.transformToByteArray();
  }
  presignPut(key: string, contentType: string) { return getSignedUrl(this.s3, new PutObjectCommand({ Bucket: this.bucket, Key: key, ContentType: contentType }), { expiresIn: 300 }); }
  presignGet(key: string, seconds = 3600) { return getSignedUrl(this.s3, new GetObjectCommand({ Bucket: this.bucket, Key: key }), { expiresIn: seconds }); }
  async remove(key: string) { await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key })); }
  async removePrefix(prefix: string) {
    let n = 0; let token: string | undefined;
    do {
      const l = await this.s3.send(new ListObjectsV2Command({ Bucket: this.bucket, Prefix: prefix, ContinuationToken: token }));
      const keys = (l.Contents ?? []).map(o => ({ Key: o.Key! }));
      if (keys.length) { await this.s3.send(new DeleteObjectsCommand({ Bucket: this.bucket, Delete: { Objects: keys } })); n += keys.length; }
      token = l.NextContinuationToken;
    } while (token);
    return n;
  }
}

export class CognitoIdentity implements Identity {
  private c: CognitoIdentityProviderClient;
  constructor(private poolId: string, r: string) { this.c = new CognitoIdentityProviderClient({ region: r }); }
  async email(username: string) {
    const u = await this.c.send(new AdminGetUserCommand({ UserPoolId: this.poolId, Username: username }));
    return u.UserAttributes?.find(a => a.Name === 'email')?.Value ?? '';
  }
  async deleteUser(username: string) { await this.c.send(new AdminDeleteUserCommand({ UserPoolId: this.poolId, Username: username })); }
  async listUsers() {
    const out: IdentityUser[] = [];
    let token: string | undefined;
    do {
      const r = await this.c.send(new ListUsersCommand({ UserPoolId: this.poolId, Limit: 60, PaginationToken: token }));
      for (const u of r.Users ?? []) {
        const attr = (n: string) => u.Attributes?.find(a => a.Name === n)?.Value ?? '';
        out.push({ userId: attr('sub') || u.Username!, username: u.Username!, email: attr('email'), createdAt: (u.UserCreateDate ?? new Date(0)).toISOString(), status: u.UserStatus ?? '', enabled: u.Enabled ?? true });
      }
      token = r.PaginationToken;
    } while (token && out.length < 5000);
    return out;
  }
  async membersOf(group: string) {
    const out = new Set<string>();
    let token: string | undefined;
    do {
      const r = await this.c.send(new ListUsersInGroupCommand({ UserPoolId: this.poolId, GroupName: group, NextToken: token }));
      for (const u of r.Users ?? []) if (u.Username) out.add(u.Username);
      token = r.NextToken;
    } while (token && out.size < 5000);
    return out;
  }
}

/** Quita los datos de la persona de lo que se conserva. Es idempotente: se puede repetir tras un fallo. */
export class DynamoAnonymizer implements Anonymizer {
  constructor(private doc: Doc, private t: { reports: string; requests: string; connections: string }) {}
  async reports(userId: string) {
    let n = 0; let key: Record<string, unknown> | undefined;
    do {
      const r = await this.doc.send(new QueryCommand({
        TableName: this.t.reports, IndexName: 'author-createdAt-index', KeyConditionExpression: 'authorId = :a',
        ExpressionAttributeValues: { ':a': userId }, ExclusiveStartKey: key,
      }));
      for (const it of r.Items ?? []) {
        await this.doc.send(new UpdateCommand({ TableName: this.t.reports, Key: { reportId: it.reportId, createdAt: it.createdAt }, UpdateExpression: 'REMOVE authorId' }));
        n++;
      }
      key = r.LastEvaluatedKey;
    } while (key);
    return n;
  }
  async requests(userId: string) {
    let n = 0; let key: Record<string, unknown> | undefined;
    do {
      const r = await this.doc.send(new QueryCommand({
        TableName: this.t.requests, IndexName: 'owner-createdAt-index', KeyConditionExpression: 'ownerSub = :a',
        ExpressionAttributeValues: { ':a': userId }, ExclusiveStartKey: key,
      }));
      for (const it of r.Items ?? []) {
        await this.doc.send(new UpdateCommand({ TableName: this.t.requests, Key: { requestId: it.requestId }, UpdateExpression: 'REMOVE ownerSub SET ownerName = :n', ExpressionAttributeValues: { ':n': 'Cuenta eliminada' } }));
        n++;
      }
      key = r.LastEvaluatedKey;
    } while (key);
    return n;
  }
  async connections(userId: string) {
    let n = 0; let key: Record<string, unknown> | undefined;
    do {
      const r = await this.doc.send(new ScanCommand({
        TableName: this.t.connections, FilterExpression: '#sub = :a', ExpressionAttributeNames: { '#sub': 'sub' }, ExpressionAttributeValues: { ':a': userId }, ProjectionExpression: 'connectionId', ExclusiveStartKey: key,
      }));
      for (const it of r.Items ?? []) { await this.doc.send(new DeleteCommand({ TableName: this.t.connections, Key: { connectionId: it.connectionId } })); n++; }
      key = r.LastEvaluatedKey;
    } while (key);
    return n;
  }
}

let cached: AccountDeps | undefined;
/** Dependencias reales; cada Lambda solo necesita las variables de lo que usa. */
export function accountDeps(): AccountDeps {
  if (cached) return cached;
  const doc = documentClient(region());
  const lazy = <T,>(make: () => T) => { let v: T | undefined; return () => (v ??= make()); };
  const profiles = lazy(() => new DynamoProfiles(doc, env('PROFILES_TABLE_NAME')));
  const alerts = lazy(() => new DynamoAlerts(doc, env('ALERTS_TABLE_NAME')));
  const files = lazy(() => new S3Files(env('PHOTOS_BUCKET'), region()));
  const identity = lazy(() => new CognitoIdentity(env('USER_POOL_ID'), region()));
  const anonymizer = lazy(() => new DynamoAnonymizer(doc, { reports: env('TABLE_NAME'), requests: env('REQUESTS_TABLE_NAME'), connections: env('CONNECTIONS_TABLE_NAME') }));
  cached = {
    get profiles() { return profiles(); }, get alerts() { return alerts(); }, get files() { return files(); },
    get identity() { return identity(); }, get anonymizer() { return anonymizer(); },
    now: () => new Date(), newId: () => randomUUID(),
  };
  return cached;
}
