import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserStatus } from '@prisma/client';
import { Request } from 'express';
import { SessionService } from '../auth/session.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from './auth-user';
import { IS_PUBLIC, PERMISSIONS_KEY } from './decorators';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    const method = request.method.toUpperCase();
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && request.header('x-viman-request') !== '1') {
      throw new ForbiddenException('Request was rejected.');
    }
    if (isPublic) return true;

    const token = request.cookies?.viman_session;
    if (!token || typeof token !== 'string') {
      throw new UnauthorizedException('Sign in required.');
    }
    const userId = this.sessions.read(token);
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        roles: {
          include: {
            role: {
              include: { permissions: { include: { permission: true } } },
            },
          },
        },
      },
    });
    if (!user || user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('Sign in required.');
    }

    const permissions = new Set<string>();
    const roles: string[] = [];
    for (const link of user.roles) {
      roles.push(link.role.name);
      for (const grant of link.role.permissions) {
        permissions.add(grant.permission.key);
      }
    }
    request.user = {
      id: user.id,
      name: user.name,
      email: user.email,
      roles,
      permissions,
    };

    const required = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (required?.length && required.some((key) => !permissions.has(key))) {
      throw new ForbiddenException('You do not have access.');
    }
    return true;
  }
}
