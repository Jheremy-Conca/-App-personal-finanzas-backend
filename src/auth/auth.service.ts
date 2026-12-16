import { createHash, randomBytes } from 'node:crypto';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { PrismaService } from '../prisma/prisma.service.js';
import { loadEnv } from '../config/env.js';
import type { AuthContext } from './auth.types.js';

export const MIN_PASSWORD_LENGTH = 12;

const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');

@Injectable()
export class AuthService {
  // Hash falso para que "usuario inexistente" tarde lo mismo que "clave incorrecta".
  private dummyHash: Promise<string> | undefined;

  constructor(private readonly prisma: PrismaService) {}

  /** Lo usa el comando `npm run user:create`. Solo se permite UN usuario. */
  async createUser(username: string, password: string): Promise<void> {
    if (!/^[a-zA-Z0-9._-]{3,40}$/.test(username)) {
      throw new Error(
        'El usuario debe tener 3-40 caracteres (letras, números, . _ -)',
      );
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      throw new Error(
        `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres`,
      );
    }
    if ((await this.prisma.user.count()) > 0) {
      throw new Error('Ya existe un usuario. Esta app es de un solo usuario.');
    }
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    await this.prisma.user.create({ data: { username, passwordHash } });
  }

  async login(username: string, password: string) {
    const user = await this.prisma.user.findUnique({ where: { username } });
    const hash = user?.passwordHash ?? (await this.getDummyHash());
    const ok = await argon2.verify(hash, password).catch(() => false);
    if (!user || !ok)
      throw new UnauthorizedException('Usuario o contraseña incorrectos');

    const token = randomBytes(32).toString('base64url');
    const csrfToken = randomBytes(32).toString('base64url');
    const { sessionDays } = loadEnv();
    const expiresAt = new Date(Date.now() + sessionDays * 86_400_000);
    await this.prisma.session.create({
      data: { userId: user.id, tokenHash: sha256(token), csrfToken, expiresAt },
    });
    // limpieza de sesiones vencidas
    await this.prisma.session.deleteMany({
      where: { expiresAt: { lt: new Date() } },
    });
    return { token, csrfToken, expiresAt, username: user.username };
  }

  async authenticate(token: string): Promise<AuthContext | null> {
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: sha256(token) },
      include: { user: true },
    });
    if (!session || session.expiresAt < new Date()) return null;
    return {
      sessionId: session.id,
      userId: session.userId,
      username: session.user.username,
      csrfToken: session.csrfToken,
    };
  }

  async logout(sessionId: string): Promise<void> {
    await this.prisma.session.deleteMany({ where: { id: sessionId } });
  }

  private getDummyHash(): Promise<string> {
    this.dummyHash ??= argon2.hash('contraseña-falsa-para-igualar-tiempos', {
      type: argon2.argon2id,
    });
    return this.dummyHash;
  }
}
