import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, UserStatus } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../common/auth-user';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUserDto } from './dto/create-user.dto';

const ROLE_ORDER = ['Super Administrator', 'Administrator', 'HR', 'Reception', 'Security', 'Employee'];

const userInclude = {
  roles: { include: { role: true } },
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
  };
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list() {
    const [users, roles] = await Promise.all([
      this.prisma.user.findMany({ include: userInclude, orderBy: { name: 'asc' } }),
      this.prisma.role.findMany(),
    ]);
    roles.sort((a, b) => ROLE_ORDER.indexOf(a.name) - ROLE_ORDER.indexOf(b.name));
    return {
      users: users.map(toUser),
      roles: roles.map((role) => ({ id: role.id, name: role.name })),
    };
  }

  async create(input: CreateUserDto, actor: AuthUser, ip: string) {
    const name = input.name.trim();
    if (!name) throw new BadRequestException('Enter a name.');
    const email = input.email.trim().toLowerCase();
    const role = await this.prisma.role.findUnique({ where: { id: input.roleId } });
    if (!role) throw new BadRequestException('Choose a role.');
    const passwordHash = await bcrypt.hash(input.password, 12);
    try {
      const user = await this.prisma.$transaction(async (tx) => {
        const created = await tx.user.create({
          data: {
            name,
            email,
            passwordHash,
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
            metadata: { email, role: role.name },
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
