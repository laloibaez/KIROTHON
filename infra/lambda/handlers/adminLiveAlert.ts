/** PUT | DELETE /api/admin/live-alerts/{id} — corrección de una alerta en vivo (solo grupo de administración). */
import { http } from '../trama/runtime';
import { documentClient } from '../trama/dynamoRepos';
import { DynamoOverridesRepo } from '../live/dynamoRepo';
import { deleteOverride, putOverride } from '../live/app';

const repo = new DynamoOverridesRepo(documentClient(process.env.REGION || 'us-east-2'), process.env.LIVE_OVERRIDES_TABLE_NAME ?? '');
const deps = { repo, clock: { now: () => new Date() } };
export const handler = http((event) => (event.requestContext.http.method === 'DELETE' ? deleteOverride(deps, event) : putOverride(deps, event)));
