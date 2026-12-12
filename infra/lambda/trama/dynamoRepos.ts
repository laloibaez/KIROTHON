/** Implementaciones DynamoDB de los repositorios, con escrituras condicionales. */
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, ScanCommand, UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import type { IncidentsRepo, Page, RequestsRepo } from './ports';
import type {
  AuditEntry, BackingLevel, CitizenObservation, HistoryEntry, IncidentRecord, IncidentRequest, RequestStatus,
} from './types';
import { ConflictError, isConditionalFailure } from './errors';

export function documentClient(region: string) {
  return DynamoDBDocumentClient.from(new DynamoDBClient({ region }), {
    marshallOptions: { removeUndefinedValues: true },
  });
}
type Doc = ReturnType<typeof documentClient>;

const encodeToken = (k?: Record<string, unknown>) => (k ? Buffer.from(JSON.stringify(k), 'utf8').toString('base64url') : null);
function decodeToken(t?: string): Record<string, unknown> | undefined {
  if (!t) return undefined;
  try { return JSON.parse(Buffer.from(t, 'base64url').toString('utf8')); } catch { return undefined; }
}

async function conditional<T>(run: () => Promise<T>): Promise<T> {
  try { return await run(); } catch (e) {
    if (isConditionalFailure(e)) throw new ConflictError();
    throw e;
  }
}

/** Construye «SET a = :a, b = :b» a partir de un objeto. */
function setClause(values: Record<string, unknown>, names: Record<string, string>, vals: Record<string, unknown>, prefix: string): string[] {
  return Object.entries(values)
    .filter(([, v]) => v !== undefined)
    .map(([k, v], i) => {
      names[`#${prefix}${i}`] = k;
      vals[`:${prefix}${i}`] = v;
      return `#${prefix}${i} = :${prefix}${i}`;
    });
}

export class DynamoRequestsRepo implements RequestsRepo {
  constructor(private doc: Doc, private table: string) {}

  create(req: IncidentRequest) {
    return conditional(() => this.doc.send(new PutCommand({
      TableName: this.table, Item: req, ConditionExpression: 'attribute_not_exists(requestId)',
    }))).then(() => undefined);
  }

  async get(requestId: string) {
    const r = await this.doc.send(new GetCommand({ TableName: this.table, Key: { requestId }, ConsistentRead: true }));
    return r.Item as IncidentRequest | undefined;
  }

  async listByOwner(ownerSub: string, limit: number, nextToken?: string): Promise<Page<IncidentRequest>> {
    const r = await this.doc.send(new QueryCommand({
      TableName: this.table, IndexName: 'owner-createdAt-index',
      KeyConditionExpression: 'ownerSub = :s', ExpressionAttributeValues: { ':s': ownerSub },
      ScanIndexForward: false, Limit: limit, ExclusiveStartKey: decodeToken(nextToken),
    }));
    return { items: (r.Items ?? []) as IncidentRequest[], nextToken: encodeToken(r.LastEvaluatedKey) };
  }

  async transition(requestId: string, from: RequestStatus, patch: Partial<IncidentRequest> & { status: RequestStatus }) {
    const names: Record<string, string> = { '#st': 'status' };
    const vals: Record<string, unknown> = { ':from': from };
    const { status, ...rest } = patch;
    const sets = [`#st = :to`, ...setClause(rest, names, vals, 'p')];
    vals[':to'] = status;
    await conditional(() => this.doc.send(new UpdateCommand({
      TableName: this.table, Key: { requestId },
      UpdateExpression: `SET ${sets.join(', ')}`,
      ConditionExpression: 'attribute_exists(requestId) AND #st = :from',
      ExpressionAttributeNames: names, ExpressionAttributeValues: vals,
    })));
  }
}

export class DynamoIncidentsRepo implements IncidentsRepo {
  constructor(private doc: Doc, private table: string) {}

  async get(incidentId: string) {
    const r = await this.doc.send(new GetCommand({ TableName: this.table, Key: { incidentId }, ConsistentRead: true }));
    return r.Item as IncidentRecord | undefined;
  }

  async getBySlug(slug: string) {
    const r = await this.doc.send(new QueryCommand({
      TableName: this.table, IndexName: 'slug-index',
      KeyConditionExpression: 'slug = :s', ExpressionAttributeValues: { ':s': slug }, Limit: 1,
    }));
    return r.Items?.[0] as IncidentRecord | undefined;
  }

  create(rec: IncidentRecord) {
    return conditional(() => this.doc.send(new PutCommand({
      TableName: this.table, Item: rec, ConditionExpression: 'attribute_not_exists(incidentId)',
    }))).then(() => undefined);
  }

  async findActiveInDepartment(departamento: string, sinceIso: string) {
    const r = await this.doc.send(new QueryCommand({
      TableName: this.table, IndexName: 'dept-eventDate-index',
      KeyConditionExpression: 'departamento = :d AND eventDate >= :since',
      FilterExpression: 'attribute_not_exists(retiredAt)',
      ExpressionAttributeValues: { ':d': departamento, ':since': sinceIso },
      Limit: 200,
    }));
    return (r.Items ?? []) as IncidentRecord[];
  }

  async linkObservation(incidentId: string, obs: CitizenObservation, history: HistoryEntry, audit: AuditEntry, backing: BackingLevel) {
    await conditional(() => this.doc.send(new UpdateCommand({
      TableName: this.table, Key: { incidentId },
      UpdateExpression: [
        'SET citizenObservations = list_append(if_not_exists(citizenObservations, :empty), :obs)',
        'history = list_append(if_not_exists(history, :empty), :h)',
        'audit = list_append(if_not_exists(audit, :empty), :a)',
        'linkedRequestIds = list_append(if_not_exists(linkedRequestIds, :empty), :rids)',
        'backing = :b', 'updatedAt = :now', 'version = if_not_exists(version, :zero) + :one',
      ].join(', '),
      ConditionExpression: 'attribute_exists(incidentId) AND attribute_not_exists(retiredAt) AND NOT contains(linkedRequestIds, :rid)',
      ExpressionAttributeValues: {
        ':empty': [], ':obs': [obs], ':h': [history], ':a': [audit], ':rids': [obs.requestId], ':rid': obs.requestId,
        ':b': backing, ':now': history.date, ':zero': 0, ':one': 1,
      },
    })));
  }

  async retire(incidentId: string, reason: string, at: string, history: HistoryEntry, audit: AuditEntry) {
    await conditional(() => this.doc.send(new UpdateCommand({
      TableName: this.table, Key: { incidentId },
      UpdateExpression: [
        'SET retiredAt = :at', 'retirementReason = :r',
        'history = list_append(if_not_exists(history, :empty), :h)',
        'audit = list_append(if_not_exists(audit, :empty), :a)',
        'updatedAt = :at', 'version = if_not_exists(version, :zero) + :one',
      ].join(', '),
      ConditionExpression: 'attribute_exists(incidentId) AND attribute_not_exists(retiredAt)',
      ExpressionAttributeValues: { ':at': at, ':r': reason, ':empty': [], ':h': [history], ':a': [audit], ':zero': 0, ':one': 1 },
    })));
  }

  async adminUpdate(incidentId: string, expectedVersion: number, set: Partial<IncidentRecord>, remove: Array<keyof IncidentRecord>, history: HistoryEntry, audit: AuditEntry) {
    const names: Record<string, string> = {};
    const vals: Record<string, unknown> = {
      ':empty': [], ':h': [history], ':a': [audit], ':now': history.date, ':zero': 0, ':one': 1, ':ev': expectedVersion,
    };
    const sets = [
      ...setClause(set as Record<string, unknown>, names, vals, 's'),
      'history = list_append(if_not_exists(history, :empty), :h)',
      'audit = list_append(if_not_exists(audit, :empty), :a)',
      'updatedAt = :now',
      'version = if_not_exists(version, :zero) + :one',
    ];
    const removes = remove.map((k, i) => { names[`#r${i}`] = k; return `#r${i}`; });
    const versionCond = expectedVersion === 0 ? '(attribute_not_exists(version) OR version = :ev)' : 'version = :ev';
    const r = await conditional(() => this.doc.send(new UpdateCommand({
      TableName: this.table, Key: { incidentId },
      UpdateExpression: `SET ${sets.join(', ')}${removes.length ? ` REMOVE ${removes.join(', ')}` : ''}`,
      ConditionExpression: `attribute_exists(incidentId) AND ${versionCond}`,
      ExpressionAttributeNames: Object.keys(names).length ? names : undefined,
      ExpressionAttributeValues: vals,
      ReturnValues: 'ALL_NEW',
    })));
    return r.Attributes as IncidentRecord;
  }

  async listAll(limit: number, nextToken?: string): Promise<Page<IncidentRecord>> {
    const r = await this.doc.send(new ScanCommand({ TableName: this.table, Limit: limit, ExclusiveStartKey: decodeToken(nextToken) }));
    return { items: (r.Items ?? []) as IncidentRecord[], nextToken: encodeToken(r.LastEvaluatedKey) };
  }
}
