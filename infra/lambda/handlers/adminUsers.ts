/** GET /api/admin/users — usuarios registrados (solo grupo de administración). */
import { http } from '../trama/runtime';
import { listUsers } from '../live/users';
import { CognitoUsers } from '../live/cognitoUsers';

const port = new CognitoUsers(process.env.USER_POOL_ID ?? '', process.env.REGION || 'us-east-2');
export const handler = http((event) => listUsers(port, event));
