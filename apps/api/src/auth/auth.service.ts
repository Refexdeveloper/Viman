import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { UserStatus } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { AuditService } from '../audit/audit.service';
import { locationForRoleNames } from '../common/site-roles';
import { LocationsService } from '../locations/locations.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AuthService {
  private readonly dummyHash = bcrypt.hashSync('viman-dummy-password', 12);
  private readonly failures = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly locations: LocationsService,
  ) {}

  async login(email: string, password: string, ip: string, locationCode?: string) {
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
    // A location sign-in page only lets in people who belong to that location.
    // This runs after the password check, so it does not reveal which emails exist.
    const wanted = locationCode?.trim();
    if (wanted) {
      const site = await this.prisma.location.findFirst({
        where: { code: wanted, active: true },
      });
      if (!site) throw new BadRequestException('Choose a location.');
      if (user.locationId && user.locationId !== site.id) {
        await this.audit.record({
          actorUserId: user.id,
          action: 'sign_in',
          entityType: 'session',
          entityId: user.id,
          metadata: { outcome: 'wrong_location', requested: site.code },
          ipAddress: ip,
        });
        throw new ForbiddenException('This account does not belong to this location.');
      }
    }
    this.failures.delete(ip);
    await this.audit.record({
      actorUserId: user.id,
      action: 'sign_in',
      entityType: 'session',
      entityId: user.id,
      metadata: { outcome: 'success', ...(wanted ? { via: wanted.toLowerCase() } : {}) },
      ipAddress: ip,
    });
    return { userId: user.id };
  }

  async profile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        location: true,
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
    const permissions = new Set<string>();
    const roles: string[] = [];
    for (const link of user?.roles ?? []) {
      roles.push(link.role.name);
      for (const grant of link.role.permissions) permissions.add(grant.permission.key);
    }
    const roleSite = user.location ? null : await locationForRoleNames(this.prisma, roles);
    const location = user.location
      ? { id: user.location.id, code: user.location.code, name: user.location.name }
      : roleSite;
    const locations = await this.locations.visibleTo({ locationId: location?.id ?? null });
    return {
      user: {
        id: user?.id,
        name: user?.name,
        email: user?.email,
        role: roles.join(', '),
        permissions: [...permissions],
        location,
      },
      locations,
      locationName: location?.name ?? 'All locations',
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
