/** GET /api/live-alerts — PÚBLICO. IGP, INDECI·COEN y prensa (sin CORS) + correcciones del administrador. */
import { http } from '../trama/runtime';
import { documentClient } from '../trama/dynamoRepos';
import { DynamoOverridesRepo } from '../live/dynamoRepo';
import { listLive } from '../live/app';
import { fetchAll } from '../live/sources';

const repo = new DynamoOverridesRepo(documentClient(process.env.REGION || 'us-east-2'), process.env.LIVE_OVERRIDES_TABLE_NAME ?? '');
export const handler = http(() => listLive({ repo, clock: { now: () => new Date() }, fetchAll }));
