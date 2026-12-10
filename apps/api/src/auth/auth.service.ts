import { HttpException, HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import { UserStatus } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AuthService {
  private readonly dummyHash = bcrypt.hashSync('viman-dummy-password', 12);
  private readonly failures = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async login(email: string, password: string, ip: string) {
    if (this.tooMany(ip)) {
      throw new HttpException('Too many sign-in attempts. Wait and try again.', HttpStatus.TOO_MANY_REQUESTS);
    }
    const normalized = email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email: normalized } });
    const hash = user?.passwordHash ?? this.dummyHash;
    const match = await bcrypt.compare(password, hash);
    const valid = Boolean(user && user.status === UserStatus.ACTIVE && match);
    if (!valid || !user) {
      this.markFailure(ip);
      await this.audit.record({
        actorUserId: user?.id ?? null,
        action: 'sign_in',
        entityType: 'session',
        entityId: user?.id ?? null,
        metadata: { outcome: 'failed', email: normalized },
        ipAddress: ip,
      });
      throw new UnauthorizedException('Email or password is wrong.');
    }
    this.failures.delete(ip);
    await this.audit.record({
      actorUserId: user.id,
      action: 'sign_in',
      entityType: 'session',
      entityId: user.id,
      metadata: { outcome: 'success' },
      ipAddress: ip,
    });
    return { userId: user.id };
  }

  async profile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        roles: {
          include: {
            role: { include: { permissions: { include: { permission: true } } } },
          },
        },
      },
    });
    if (!user || user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('Sign in required.');
    }
    const setting = await this.prisma.systemSetting.findUnique({ where: { key: 'location_name' } });
    const permissions = new Set<string>();
    const roles: string[] = [];
    for (const link of user?.roles ?? []) {
      roles.push(link.role.name);
      for (const grant of link.role.permissions) permissions.add(grant.permission.key);
    }
    return {
      user: {
        id: user?.id,
        name: user?.name,
        email: user?.email,
        role: roles.join(', '),
        permissions: [...permissions],
      },
      locationName: setting?.value || 'Head office',
    };
  }

  private tooMany(ip: string) {
    const row = this.failures.get(ip);
    if (!row || row.resetAt < Date.now()) return false;
    return row.count >= 8;
  }

  private markFailure(ip: string) {
    const now = Date.now();
    const row = this.failures.get(ip);
    if (!row || row.resetAt < now) {
      this.failures.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
      return;
    }
    row.count += 1;
  }
}
