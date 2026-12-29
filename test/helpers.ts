import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { AuthService } from '../src/auth/auth.service.js';
import { LoginRateLimiter } from '../src/auth/login-rate-limiter.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { setupApp } from '../src/setup-app.js';

export const USERNAME = 'tester';
export const PASSWORD = 'una-clave-larga-de-prueba';

export async function createTestApp() {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app: INestApplication = moduleRef.createNestApplication();
  setupApp(app);
  await app.init();
  return {
    app,
    prisma: app.get(PrismaService),
    auth: app.get(AuthService),
    limiter: app.get(LoginRateLimiter),
    server: app.getHttpServer(),
  };
}

export async function resetDb(prisma: PrismaService): Promise<void> {
  await prisma.$executeRawUnsafe(
    'TRUNCATE "Session","User","Movement","PlanLine","MonthlyPlan","Goal","Loan","Receivable","ReceivablePayment","Category","Fund" RESTART IDENTITY CASCADE',
  );
}

/** Crea el usuario, inicia sesión y devuelve un cliente que ya manda cookie y CSRF. */
export async function loggedInClient(
  server: ReturnType<INestApplication['getHttpServer']>,
  auth: AuthService,
) {
  await auth.createUser(USERNAME, PASSWORD);
  const agent = request.agent(server);
  const res = await agent
    .post('/auth/login')
    .send({ username: USERNAME, password: PASSWORD })
    .expect(200);
  const csrf = res.body.csrfToken as string;
  return {
    agent,
    csrf,
    get: (url: string) => agent.get(url),
    post: (url: string, body?: object) =>
      agent.post(url).set('X-CSRF-Token', csrf).send(body),
    patch: (url: string, body?: object) =>
      agent.patch(url).set('X-CSRF-Token', csrf).send(body),
    del: (url: string) => agent.delete(url).set('X-CSRF-Token', csrf),
  };
}
