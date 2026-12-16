import { timingSafeEqual } from 'node:crypto';
import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { loadEnv } from '../config/env.js';
import { AuthService } from './auth.service.js';
import { IS_PUBLIC } from './public.decorator.js';

export const SESSION_COOKIE_DEV = 'sid';
export const SESSION_COOKIE_PROD = '__Host-sid';
export const sessionCookieName = () =>
  loadEnv().isProduction ? SESSION_COOKIE_PROD : SESSION_COOKIE_DEV;

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function sameToken(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

/**
 * Guard global. Reglas:
 *  1. Peticiones que cambian datos: si el navegador manda `Origin`, debe ser el del frontend.
 *  2. Endpoints no públicos: exigen cookie de sesión válida.
 *  3. Peticiones que cambian datos con sesión: exigen cabecera X-CSRF-Token igual al token de la sesión.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    const unsafe = !SAFE_METHODS.has(req.method);
    const env = loadEnv();

    if (unsafe) {
      const origin = req.headers.origin;
      if (origin && origin !== env.webOrigin)
        throw new ForbiddenException('Origen no permitido');
    }

    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const token = (req.cookies as Record<string, string> | undefined)?.[
      sessionCookieName()
    ];
    const ctx = token ? await this.auth.authenticate(token) : null;
    if (!ctx) throw new UnauthorizedException('Inicia sesión para continuar');

    if (unsafe) {
      const header = req.headers['x-csrf-token'];
      if (typeof header !== 'string' || !sameToken(header, ctx.csrfToken)) {
        throw new ForbiddenException('Token CSRF inválido');
      }
    }
    req.auth = ctx;
    return true;
  }
}
