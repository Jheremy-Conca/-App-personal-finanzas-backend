import request from 'supertest';
import { CategoriesService } from '../src/categories/categories.service.js';
import { runSeed } from '../src/seed/seed.js';
import { createTestApp, loggedInClient, resetDb } from './helpers.js';

describe('Categorías (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb(ctx.prisma);
    ctx.limiter.reset();
    await runSeed(ctx.prisma);
  });
  afterAll(async () => {
    await ctx.app.close();
  });

  it('exige sesión', async () => {
    await request(ctx.server).get('/categories').expect(401);
    await request(ctx.server)
      .post('/categories')
      .send({ name: 'x' })
      .expect(401);
  });

  it('agrega una categoría al final de la lista', async () => {
    const api = await loggedInClient(ctx.server, ctx.auth);
    const res = await api
      .post('/categories', { name: '  Mascotas  ' })
      .expect(201);
    expect(res.body.name).toBe('Mascotas');
    const list = (await api.get('/categories').expect(200)).body as {
      name: string;
    }[];
    expect(list.at(-1)?.name).toBe('Mascotas');
  });

  it('rechaza nombres vacíos, muy largos o repetidos (sin importar mayúsculas)', async () => {
    const api = await loggedInClient(ctx.server, ctx.auth);
    await api.post('/categories', { name: '   ' }).expect(400);
    await api.post('/categories', { name: 'x'.repeat(41) }).expect(400);
    const dup = await api.post('/categories', { name: 'comida' }).expect(409);
    expect(dup.body.message).toContain('Comida');
  });

  it('renombra y no deja chocar con otra categoría', async () => {
    const api = await loggedInClient(ctx.server, ctx.auth);
    const list = (await api.get('/categories')).body as {
      id: string;
      name: string;
    }[];
    const comida = list.find((c) => c.name === 'Comida')!;
    await api
      .patch(`/categories/${comida.id}`, { name: 'Alimentos' })
      .expect(200);
    await api
      .patch(`/categories/${comida.id}`, { name: 'transporte' })
      .expect(409);
    // cambiar solo mayúsculas de la misma categoría sí se permite
    await api
      .patch(`/categories/${comida.id}`, { name: 'ALIMENTOS' })
      .expect(200);
  });

  it('ocultar no borra: el gasto viejo conserva su categoría y se puede volver a agregar', async () => {
    const api = await loggedInClient(ctx.server, ctx.auth);
    const cats = (await api.get('/categories')).body as {
      id: string;
      name: string;
    }[];
    const funds = (await api.get('/funds')).body as {
      id: string;
      name: string;
    }[];
    const comida = cats.find((c) => c.name === 'Comida')!;
    const disponible = funds.find((f) => f.name === 'Disponible')!;
    const mov = await api
      .post('/movements', {
        type: 'EXPENSE',
        occurredOn: '2026-12-16',
        amountCents: 500,
        fromFundId: disponible.id,
        categoryId: comida.id,
      })
      .expect(201);

    await api.del(`/categories/${comida.id}`).expect(204);
    const after = (await api.get('/categories')).body as { name: string }[];
    expect(after.some((c) => c.name === 'Comida')).toBe(false);
    // el gasto sigue mostrando su categoría
    const old = await api.get(`/movements/${mov.body.id}`).expect(200);
    expect(old.body.category.name).toBe('Comida');
    // no se puede gastar en una categoría oculta
    await api
      .post('/movements', {
        type: 'EXPENSE',
        occurredOn: '2026-12-16',
        amountCents: 100,
        fromFundId: disponible.id,
        categoryId: comida.id,
      })
      .expect(400);
    // ocultar dos veces o una inexistente da 404
    await api.del(`/categories/${comida.id}`).expect(404);
    // agregarla otra vez la reactiva con el mismo id (conserva historial)
    const back = await api.post('/categories', { name: 'comida' }).expect(201);
    expect(back.body.id).toBe(comida.id);
  });

  it('deja lista la categoría Hormiga y respeta si la ocultas', async () => {
    const service = ctx.app.get(CategoriesService);
    await ctx.prisma.category.deleteMany({ where: { name: 'Hormiga' } });
    await service.ensureAntCategory();
    await service.ensureAntCategory(); // no se duplica
    const api = await loggedInClient(ctx.server, ctx.auth);
    const list = (await api.get('/categories')).body as {
      id: string;
      name: string;
    }[];
    expect(list.filter((c) => c.name === 'Hormiga')).toHaveLength(1);
    const ant = list.find((c) => c.name === 'Hormiga')!;
    await api.del(`/categories/${ant.id}`).expect(204);
    await service.ensureAntCategory(); // oculta: no reaparece sola
    const after = (await api.get('/categories')).body as { name: string }[];
    expect(after.some((c) => c.name === 'Hormiga')).toBe(false);
  });
});
