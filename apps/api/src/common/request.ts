import { ExecutionContext, createParamDecorator } from '@nestjs/common';
import { Request } from 'express';
import { AuthUser } from './auth-user';

export function clientIp(req: Request): string {
  const ip = req.ip || req.socket.remoteAddress || '';
  return ip.slice(0, 64);
}

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  return ctx.switchToHttp().getRequest<Request & { user: AuthUser }>().user;
});
