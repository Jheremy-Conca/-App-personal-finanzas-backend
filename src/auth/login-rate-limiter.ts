import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

/**
 * Límite de intentos de login FALLIDOS (en memoria; basta para una sola instancia).
 * - Por IP: 5 fallos cada 15 min.
 * - Global: 30 fallos cada 15 min (frena ataques repartidos entre muchas IP).
 */
@Injectable()
export class LoginRateLimiter {
  private readonly windowMs = 15 * 60_000;
  private readonly failures = new Map<string, number[]>();
  maxPerIp = 5;
  maxGlobal = 30;

  private recent(key: string, now: number): number[] {
    const list = (this.failures.get(key) ?? []).filter(
      (t) => now - t < this.windowMs,
    );
    this.failures.set(key, list);
    return list;
  }

  /** Lanza 429 si ya no se permiten más intentos. */
  assertAllowed(ip: string, now = Date.now()): void {
    const byIp = this.recent(`ip:${ip}`, now);
    const global = this.recent('global', now);
    const blocked =
      (byIp.length >= this.maxPerIp ? byIp[0] : undefined) ??
      (global.length >= this.maxGlobal ? global[0] : undefined);
    if (blocked !== undefined) {
      const retryAfter = Math.ceil((blocked + this.windowMs - now) / 1000);
      throw new HttpException(
        {
          statusCode: 429,
          message:
            'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.',
          retryAfterSeconds: retryAfter,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  registerFailure(ip: string, now = Date.now()): void {
    this.recent(`ip:${ip}`, now).push(now);
    this.recent('global', now).push(now);
  }

  registerSuccess(ip: string): void {
    this.failures.delete(`ip:${ip}`);
  }

  reset(): void {
    this.failures.clear();
  }
}
