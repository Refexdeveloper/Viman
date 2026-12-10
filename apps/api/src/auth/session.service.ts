import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';
import { Response } from 'express';

const COOKIE = 'viman_session';

@Injectable()
export class SessionService {
  private readonly secret: string;

  constructor(config: ConfigService) {
    const secret = config.get<string>('SESSION_SECRET') ?? '';
    if (secret.length < 32) {
      throw new Error('SESSION_SECRET must be at least 32 characters.');
    }
    this.secret = secret;
  }

  writeCookie(res: Response, userId: string) {
    const ttlHours = Number(process.env.SESSION_TTL_HOURS ?? 12);
    const maxAge = ttlHours * 60 * 60 * 1000;
    const body = Buffer.from(JSON.stringify({ uid: userId, exp: Date.now() + maxAge })).toString('base64url');
    const sig = createHmac('sha256', this.secret).update(body).digest('base64url');
    res.cookie(COOKIE, `${body}.${sig}`, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge,
    });
  }

  clearCookie(res: Response) {
    res.clearCookie(COOKIE, { path: '/', httpOnly: true, sameSite: 'lax' });
  }

  read(token: string): string {
    const dot = token.lastIndexOf('.');
    if (dot <= 0) throw new UnauthorizedException('Sign in required.');
    const body = token.slice(0, dot);
    const sig = token.slice(dot + 1);
    const expected = createHmac('sha256', this.secret).update(body).digest('base64url');
    const actualBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expected);
    if (actualBuf.length !== expectedBuf.length || !timingSafeEqual(actualBuf, expectedBuf)) {
      throw new UnauthorizedException('Sign in required.');
    }
    let payload: { uid?: string; exp?: number };
    try {
      payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    } catch {
      throw new UnauthorizedException('Sign in required.');
    }
    if (!payload.uid || typeof payload.exp !== 'number' || payload.exp < Date.now()) {
      throw new UnauthorizedException('Sign in required.');
    }
    return payload.uid;
  }
}
