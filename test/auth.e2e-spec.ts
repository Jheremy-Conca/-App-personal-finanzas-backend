import request from 'supertest';
import { PASSWORD, USERNAME, createTestApp, resetDb } from './helpers.js';

describe('Autenticación (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb(ctx.prisma);
    ctx.limiter.reset();
    await ctx.auth.createUser(USERNAME, PASSWORD);
  });
  afterAll(async () => {
    await ctx.app.close();
  });

  it('health es público; el resto exige sesión', async () => {
    await request(ctx.server).get('/health').expect(200);
    for (const url of [
      '/funds',
      '/movements',
      '/loan',
      '/categories',
      '/auth/me',
    ]) {
      await request(ctx.server).get(url).expect(401);
    }
  });

  it('login correcto entrega cookie httpOnly + SameSite=Strict y guarda solo el hash', async () => {
    const res = await request(ctx.server)
      .post('/auth/login')
      .send({ username: USERNAME, password: PASSWORD })
      .expect(200);
    const cookie = (res.headers['set-cookie'] as unknown as string[])[0]!;
    expect(cookie).toMatch(/^sid=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    expect(res.body.csrfToken).toBeTruthy();
    const token = cookie.split(';')[0]!.slice('sid='.length);
    const session = await ctx.prisma.session.findFirstOrThrow();
    expect(session.tokenHash).not.toBe(token);
    expect(session.tokenHash).toHaveLength(64);
  });

  it('la contraseña se guarda con Argon2id', async () => {
    const user = await ctx.prisma.user.findFirstOrThrow();
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
  });

  it('credenciales incorrectas → 401 con el mismo mensaje para usuario y clave', async () => {
    const a = await request(ctx.server)
      .post('/auth/login')
      .send({ username: USERNAME, password: 'incorrecta' })
      .expect(401);
    const b = await request(ctx.server)
      .post('/auth/login')
      .send({ username: 'otro', password: 'incorrecta' })
      .expect(401);
    expect(a.body.message).toBe(b.body.message);
  });

  it('exige el token CSRF en peticiones que cambian datos', async () => {
    const agent = request.agent(ctx.server);
    const login = await agent
      .post('/auth/login')
      .send({ username: USERNAME, password: PASSWORD })
      .expect(200);
    await agent.post('/auth/logout').expect(403);
    await agent.post('/auth/logout').set('X-CSRF-Token', 'falso').expect(403);
    await agent.get('/auth/me').expect(200);
    await agent
      .post('/auth/logout')
      .set('X-CSRF-Token', login.body.csrfToken)
      .expect(204);
    await agent.get('/auth/me').expect(401);
  });

  it('rechaza un Origin que no es el del frontend', async () => {
    await request(ctx.server)
      .post('/auth/login')
      .set('Origin', 'https://malo.example')
      .send({ username: USERNAME, password: PASSWORD })
      .expect(403);
    await request(ctx.server)
      .post('/auth/login')
      .set('Origin', 'http://localhost:3001')
      .send({ username: USERNAME, password: PASSWORD })
      .expect(200);
  });

  it('limita los intentos: tras 5 fallos bloquea incluso la clave correcta', async () => {
    for (let i = 0; i < 5; i++) {
      await request(ctx.server)
        .post('/auth/login')
        .send({ username: USERNAME, password: 'mal' })
        .expect(401);
    }
    await request(ctx.server)
      .post('/auth/login')
      .send({ username: USERNAME, password: PASSWORD })
      .expect(429);
  });

  it('solo se permite un usuario y la clave debe ser larga', async () => {
    await expect(
      ctx.auth.createUser('segundo', 'otra-clave-bien-larga'),
    ).rejects.toThrow(/un solo usuario/);
    await resetDb(ctx.prisma);
    await expect(ctx.auth.createUser('yoyo', 'corta')).rejects.toThrow(
      /al menos 12/,
    );
  });

  it('rechaza campos desconocidos en el cuerpo', async () => {
    await request(ctx.server)
      .post('/auth/login')
      .send({ username: USERNAME, password: PASSWORD, admin: true })
      .expect(400);
  });
});
