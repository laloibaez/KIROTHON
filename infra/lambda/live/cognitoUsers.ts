import { CognitoIdentityProviderClient, ListUsersCommand, ListUsersInGroupCommand } from '@aws-sdk/client-cognito-identity-provider';
import type { UsersPort } from './users';

export class CognitoUsers implements UsersPort {
  private c: CognitoIdentityProviderClient;
  constructor(private poolId: string, region: string) { this.c = new CognitoIdentityProviderClient({ region }); }

  async list(limit: number, token?: string) {
    const r = await this.c.send(new ListUsersCommand({ UserPoolId: this.poolId, Limit: limit, PaginationToken: token }));
    return {
      users: (r.Users ?? []).map((u) => ({
        username: u.Username ?? '',
        email: u.Attributes?.find((a) => a.Name === 'email')?.Value ?? null,
        status: u.UserStatus ?? 'UNKNOWN',
        enabled: u.Enabled ?? true,
        createdAt: u.UserCreateDate?.toISOString() ?? null,
        lastModifiedAt: u.UserLastModifiedDate?.toISOString() ?? null,
      })),
      nextToken: r.PaginationToken,
    };
  }
  async membersOf(group: string) {
    const out = new Set<string>();
    let token: string | undefined;
    do {
      const r = await this.c.send(new ListUsersInGroupCommand({ UserPoolId: this.poolId, GroupName: group, NextToken: token }));
      for (const u of r.Users ?? []) if (u.Username) out.add(u.Username);
      token = r.NextToken;
    } while (token && out.size < 500);
    return out;
  }
}
