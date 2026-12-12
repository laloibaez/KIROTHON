/** GET /api/alerts?zone= : alertas de la administración (público; la imagen sale con URL firmada). */
import { http } from '../trama/runtime';
import { accountDeps } from '../accounts/aws';
import { listPublicAlerts } from '../accounts/useCases';

export const handler = http((event) => listPublicAlerts(accountDeps(), event));
