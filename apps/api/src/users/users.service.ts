import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, UserStatus } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../common/auth-user';
import { SITE_ROLE_CODES, locationForRoleNames } from '../common/site-roles';
import { LocationsService } from '../locations/locations.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';

const ROLE_ORDER = ['Super Administrator', 'Administrator', 'HR', 'Reception', 'Visitor', 'Towers', 'Bazullah', 'Employee'];

/** Desk staff work at one site, so these roles must be given a location. */
const ROLES_NEEDING_LOCATION = ['Reception', 'Visitor'];

const userInclude = {
  roles: { include: { role: true } },
  location: true,
} satisfies Prisma.UserInclude;

type UserWithRoles = Prisma.UserGetPayload<{ include: typeof userInclude }>;

function toUser(user: UserWithRoles) {
  const role = [...user.roles].sort(
    (a, b) => ROLE_ORDER.indexOf(a.role.name) - ROLE_ORDER.indexOf(b.role.name),
  )[0]?.role;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    status: user.status,
    role: role ? { id: role.id, name: role.name } : null,
    location: user.location ? { id: user.location.id, name: user.location.name } : null,
  };
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly locations: LocationsService,
  ) {}

  async list() {
    const [users, roles, locations] = await Promise.all([
      this.prisma.user.findMany({ include: userInclude, orderBy: { name: 'asc' } }),
      this.prisma.role.findMany(),
      this.locations.active(),
    ]);
    roles.sort((a, b) => {
      const ai = ROLE_ORDER.indexOf(a.name);
      const bi = ROLE_ORDER.indexOf(b.name);
      if (ai === -1 && bi === -1) return a.name.localeCompare(b.name);
      if (ai === -1) return 1;
      if (bi === -1) return -1;
      return ai - bi;
    });
    return {
      users: users.map(toUser),
      roles: roles.map((role) => ({ id: role.id, name: role.name, needsLocation: ROLES_NEEDING_LOCATION.includes(role.name) })),
      locations: locations.map((location) => ({ id: location.id, code: location.code, name: location.name })),
    };
  }

  async create(input: CreateUserDto, actor: AuthUser, ip: string) {
    const name = input.name.trim();
    if (!name) throw new BadRequestException('Enter a name.');
    const email = input.email.trim().toLowerCase();
    const role = await this.prisma.role.findUnique({ where: { id: input.roleId } });
    if (!role) throw new BadRequestException('Choose a role.');
    const roleSite = SITE_ROLE_CODES[role.name] ? await locationForRoleNames(this.prisma, [role.name]) : null;
    if (SITE_ROLE_CODES[role.name] && !roleSite) throw new BadRequestException('That location is not open.');
    let locationId = roleSite?.id ?? input.locationId ?? null;
    if (!roleSite && input.locationId) {
      const location = await this.prisma.location.findUnique({ where: { id: input.locationId } });
      if (!location || !location.active) throw new BadRequestException('Choose a location.');
    } else if (!roleSite && !locationId && ROLES_NEEDING_LOCATION.includes(role.name)) {
      throw new BadRequestException(`Choose a location for the ${role.name} role.`);
    }
    const passwordHash = await bcrypt.hash(input.password, 12);
    try {
      const user = await this.prisma.$transaction(async (tx) => {
        const created = await tx.user.create({
          data: {
            name,
            email,
            passwordHash,
            locationId,
            roles: { create: { roleId: role.id } },
          },
          include: userInclude,
        });
        await this.audit.record(
          {
            actorUserId: actor.id,
            action: 'user_create',
            entityType: 'user',
            entityId: created.id,
            metadata: { email, role: role.name, locationId },
            ipAddress: ip,
          },
          tx,
        );
        return created;
      });
      return toUser(user);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('A user with this email already exists.');
      }
      throw error;
    }
  }

  async update(id: string, input: UpdateUserDto, actor: AuthUser, ip: string) {
    const existing = await this.prisma.user.findUnique({
      where: { id },
      include: { roles: { include: { role: true } } },
    });
    if (!existing) throw new NotFoundException('User was not found.');
    const name = input.name.trim();
    if (!name) throw new BadRequestException('Enter a name.');
    const email = input.email.trim().toLowerCase();
    const role = await this.prisma.role.findUnique({ where: { id: input.roleId } });
    if (!role) throw new BadRequestException('Choose a role.');
    const wasSuper = existing.roles.some((link) => link.role.name === 'Super Administrator');
    if (wasSuper && role.name !== 'Super Administrator') {
      const others = await this.prisma.user.count({
        where: {
          status: UserStatus.ACTIVE,
          id: { not: existing.id },
          roles: { some: { role: { name: 'Super Administrator' } } },
        },
      });
      if (others === 0) throw new BadRequestException('The last Super Administrator cannot change role.');
    }
    const roleSite = SITE_ROLE_CODES[role.name] ? await locationForRoleNames(this.prisma, [role.name]) : null;
    if (SITE_ROLE_CODES[role.name] && !roleSite) throw new BadRequestException('That location is not open.');
    let locationId = roleSite?.id ?? input.locationId ?? null;
    if (!roleSite && input.locationId) {
      const location = await this.prisma.location.findUnique({ where: { id: input.locationId } });
      if (!location || !location.active) throw new BadRequestException('Choose a location.');
    } else if (!roleSite && !locationId && ROLES_NEEDING_LOCATION.includes(role.name)) {
      throw new BadRequestException(`Choose a location for the ${role.name} role.`);
    }
    const password = (input.password ?? '').trim();
    const passwordHash = password ? await bcrypt.hash(password, 12) : undefined;
    try {
      const user = await this.prisma.$transaction(async (tx) => {
        await tx.userRole.deleteMany({ where: { userId: id } });
        const updated = await tx.user.update({
          where: { id },
          data: {
            name,
            email,
            locationId,
            ...(passwordHash ? { passwordHash } : {}),
            roles: { create: { roleId: role.id } },
          },
          include: userInclude,
        });
        await this.audit.record(
          {
            actorUserId: actor.id,
            action: 'user_update',
            entityType: 'user',
            entityId: id,
            metadata: { email, role: role.name, locationId, passwordChanged: Boolean(passwordHash) },
            ipAddress: ip,
          },
          tx,
        );
        return updated;
      });
      return toUser(user);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('A user with this email already exists.');
      }
      throw error;
    }
  }

  async deactivate(id: string, actor: AuthUser, ip: string) {
    if (id === actor.id) {
      throw new BadRequestException('You cannot deactivate your own account.');
    }
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: { roles: { include: { role: true } } },
    });
    if (!user) throw new NotFoundException('User was not found.');
    if (user.status === UserStatus.INACTIVE) {
      throw new BadRequestException('This user is already deactivated.');
    }
    const isSuper = user.roles.some((link) => link.role.name === 'Super Administrator');
    if (isSuper) {
      const others = await this.prisma.user.count({
        where: {
          status: UserStatus.ACTIVE,
          id: { not: user.id },
          roles: { some: { role: { name: 'Super Administrator' } } },
        },
      });
      if (others === 0) {
        throw new BadRequestException('The last Super Administrator cannot be deactivated.');
      }
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.user.update({
        where: { id },
        data: { status: UserStatus.INACTIVE },
        include: userInclude,
      });
      await this.audit.record(
        {
          actorUserId: actor.id,
          action: 'user_deactivate',
          entityType: 'user',
          entityId: id,
          metadata: { email: user.email },
          ipAddress: ip,
        },
        tx,
      );
      return row;
    });
    return toUser(updated);
  }
}
