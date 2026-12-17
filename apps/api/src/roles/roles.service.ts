import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../common/auth-user';
import { PrismaService } from '../prisma/prisma.service';

const ROLE_ORDER = ['Super Administrator', 'Administrator', 'HR', 'Reception', 'Visitor', 'Towers', 'Bazullah', 'Employee'];
const PERMISSION_ORDER = [
  'dashboard.view',
  'users.view',
  'users.create',
  'users.deactivate',
  'roles.view',
  'roles.update',
  'settings.view',
  'settings.update',
  'employees.view',
  'employees.sync',
  'purposes.view',
  'purposes.create',
  'purposes.update',
  'visitors.view',
  'visitors.create',
  'visitors.checkin',
  'visitors.approve',
  'reports.view',
];
const SUPER_REQUIRED = [
  'dashboard.view',
  'users.view',
  'users.create',
  'users.deactivate',
  'roles.view',
  'roles.update',
];

@Injectable()
export class RolesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list() {
    const [permissions, roles] = await Promise.all([
      this.prisma.permission.findMany(),
      this.prisma.role.findMany({ include: { permissions: true } }),
    ]);
    permissions.sort((a, b) => PERMISSION_ORDER.indexOf(a.key) - PERMISSION_ORDER.indexOf(b.key));
    roles.sort(byRoleName);
    return {
      permissions: permissions.map((permission) => ({
        id: permission.id,
        key: permission.key,
        label: permission.label,
      })),
      roles: roles.map((role) => ({
        id: role.id,
        name: role.name,
        permissionIds: role.permissions.map((link) => link.permissionId),
      })),
    };
  }

  async update(roleId: string, permissionIds: string[], actor: AuthUser, ip: string) {
    const role = await this.prisma.role.findUnique({
      where: { id: roleId },
      include: { permissions: { include: { permission: true } } },
    });
    if (!role) throw new NotFoundException('Role was not found.');
    const unique = [...new Set(permissionIds)];
    const permissions = await this.prisma.permission.findMany({ where: { id: { in: unique } } });
    if (permissions.length !== unique.length) {
      throw new BadRequestException('One of the permissions is not valid.');
    }
    if (role.name === 'Super Administrator') {
      const keys = new Set(permissions.map((permission) => permission.key));
      if (SUPER_REQUIRED.some((key) => !keys.has(key))) {
        throw new BadRequestException('Super Administrator must keep user and role access.');
      }
    }
    const before = role.permissions.map((link) => link.permission.key).sort();
    const after = permissions.map((permission) => permission.key).sort();
    await this.prisma.$transaction(async (tx) => {
      await tx.rolePermission.deleteMany({ where: { roleId } });
      if (unique.length) {
        await tx.rolePermission.createMany({
          data: unique.map((permissionId) => ({ roleId, permissionId })),
        });
      }
      await this.audit.record(
        {
          actorUserId: actor.id,
          action: 'permissions_change',
          entityType: 'role',
          entityId: roleId,
          metadata: { role: role.name, before, after },
          ipAddress: ip,
        },
        tx,
      );
    });
    return { id: role.id, name: role.name, permissionIds: unique };
  }

  async create(rawName: string, permissionIds: string[], actor: AuthUser, ip: string) {
    const name = rawName.trim();
    if (!name) throw new BadRequestException('Enter a role name.');
    const unique = [...new Set(permissionIds)];
    const permissions = unique.length ? await this.prisma.permission.findMany({ where: { id: { in: unique } } }) : [];
    if (permissions.length !== unique.length) {
      throw new BadRequestException('One of the permissions is not valid.');
    }
    try {
      const role = await this.prisma.$transaction(async (tx) => {
        const created = await tx.role.create({
          data: {
            name,
            ...(unique.length ? { permissions: { create: unique.map((permissionId) => ({ permissionId })) } } : {}),
          },
        });
        await this.audit.record(
          {
            actorUserId: actor.id,
            action: 'role_create',
            entityType: 'role',
            entityId: created.id,
            metadata: { role: name, permissions: permissions.map((permission) => permission.key).sort() },
            ipAddress: ip,
          },
          tx,
        );
        return created;
      });
      return { id: role.id, name: role.name, permissionIds: unique };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('A role with this name already exists.');
      }
      throw error;
    }
  }

  async remove(roleId: string, actor: AuthUser, ip: string) {
    const role = await this.prisma.role.findUnique({
      where: { id: roleId },
      include: { _count: { select: { users: true } } },
    });
    if (!role) throw new NotFoundException('Role was not found.');
    if (role.name === 'Super Administrator') {
      throw new BadRequestException('Super Administrator cannot be removed.');
    }
    if (actor.roles.includes(role.name)) {
      throw new BadRequestException('You cannot remove your own role.');
    }
    if (role._count.users > 0) {
      throw new BadRequestException('Move the people on this role before removing it.');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.role.delete({ where: { id: role.id } });
      await this.audit.record(
        {
          actorUserId: actor.id,
          action: 'role_delete',
          entityType: 'role',
          entityId: role.id,
          metadata: { role: role.name },
          ipAddress: ip,
        },
        tx,
      );
    });
    return { id: role.id, name: role.name };
  }
}

function byRoleName(a: { name: string }, b: { name: string }) {
  const ai = ROLE_ORDER.indexOf(a.name);
  const bi = ROLE_ORDER.indexOf(b.name);
  if (ai === -1 && bi === -1) return a.name.localeCompare(b.name);
  if (ai === -1) return 1;
  if (bi === -1) return -1;
  return ai - bi;
}
