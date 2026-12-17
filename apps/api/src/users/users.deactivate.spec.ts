import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BadRequestException } from '@nestjs/common';
import { UserStatus } from '@prisma/client';
import { AuthUser } from '../common/auth-user';
import { LocationsService } from '../locations/locations.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { UsersService } from './users.service';

const actor = (id: string): AuthUser => ({
  id,
  name: 'Actor',
  email: 'actor@example.com',
  roles: ['Super Administrator'],
  permissions: new Set(['users.deactivate']),
  locationId: null,
  locationName: null,
});

function service(user: { id: string; status: UserStatus; roles: { role: { name: string } }[] }, others: number) {
  let wrote = false;
  const prisma = {
    user: {
      findUnique: async () => user,
      count: async () => others,
    },
    $transaction: async () => {
      wrote = true;
      throw new Error('should not write');
    },
  };
  const users = new UsersService(prisma as unknown as PrismaService, {} as AuditService, {} as LocationsService);
  return {
    users,
    wrote: () => wrote,
  };
}

describe('deactivate user', () => {
  it('refuses to deactivate the signed-in account', async () => {
    const row = service(
      { id: 'self', status: UserStatus.ACTIVE, roles: [{ role: { name: 'Super Administrator' } }] },
      0,
    );
    await assert.rejects(
      () => row.users.deactivate('self', actor('self'), '127.0.0.1'),
      (error: unknown) => {
        assert.ok(error instanceof BadRequestException);
        assert.match(error.message, /own account/);
        return true;
      },
    );
    assert.equal(row.wrote(), false);
  });

  it('refuses to deactivate the last Super Administrator', async () => {
    const row = service(
      { id: 'only-super', status: UserStatus.ACTIVE, roles: [{ role: { name: 'Super Administrator' } }] },
      0,
    );
    await assert.rejects(
      () => row.users.deactivate('only-super', actor('someone-else'), '127.0.0.1'),
      (error: unknown) => {
        assert.ok(error instanceof BadRequestException);
        assert.match(error.message, /last Super Administrator/);
        return true;
      },
    );
    assert.equal(row.wrote(), false);
  });
});
