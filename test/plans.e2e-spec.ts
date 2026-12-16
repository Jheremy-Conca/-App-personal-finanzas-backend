import request from 'supertest';
import { runSeed } from '../src/seed/seed.js';
import { createTestApp, loggedInClient, resetDb } from './helpers.js';

type Client = Awaited<ReturnType<typeof loggedInClient>>;

describe('Plan mensual y día de pago (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;
  let c: Client;

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb(ctx.prisma);
    ctx.limiter.reset();
    await runSeed(ctx.prisma);
    c = await loggedInClient(ctx.server, ctx.auth);
  });
  afterAll(async () => {
    await ctx.app.close();
  });

  const funds = async () =>
    Object.fromEntries(
      (
        (await c.get('/funds')).body as { name: string; balanceCents: number }[]
      ).map((f) => [f.name, f.balanceCents]),
    );

  it('exige sesión', async () => {
    await request(ctx.server).get('/plans').expect(401);
    await request(ctx.server)
      .post('/plans/2027-01/confirm')
      .send({})
      .expect(401);
  });

  it('lista los 12 meses y valida el formato del mes', async () => {
    const list = (await c.get('/plans').expect(200)).body;
    expect(list).toHaveLength(12);
    expect(list[0]).toMatchObject({
      month: '2027-01',
      status: 'DRAFT',
      salaryCents: 143_000,
      plannedCents: 143_000,
    });
    await c.get('/plans/enero').expect(400);
    await c.get('/plans/2030-01').expect(404);
    await c.post('/plans/2027-13/confirm', {}).expect(400);
  });

  it('un mes sin confirmar muestra lo planeado y nada real todavía', async () => {
    const d = (await c.get('/plans/2027-01').expect(200)).body;
    expect(d).toMatchObject({
      status: 'DRAFT',
      plannedCents: 143_000,
      differenceCents: 0,
    });
    expect(d.income).toEqual({ plannedCents: 143_000, realCents: null });
    expect(
      d.lines.every((l: { realCents: number | null }) => l.realCents === null),
    ).toBe(true);
    expect(d.personalSpending).toEqual({ budgetCents: 21_700, spentCents: 0 });
    expect(
      d.lines.filter((l: { kind: string }) => l.kind === 'FIXED_EXPENSE'),
    ).toHaveLength(5);
  });

  it('confirmar con el sueldo esperado reparte todo y no sobra nada', async () => {
    const res = (
      await c
        .post('/plans/2027-01/confirm', { payDate: '2027-01-16' })
        .expect(200)
    ).body;
    expect(res).toEqual({
      month: '2027-01',
      movementsCreated: 11,
      surplusCents: 0,
    });
    const f = await funds();
    expect(f['Emergencia']).toBe(110_000 + 30_000);
    expect(f['Gastos personales']).toBe(21_700);
    expect(f['Disponible']).toBe(10_000);
    const d = (await c.get('/plans/2027-01')).body;
    expect(d.status).toBe('CONFIRMED');
    expect(d.income.realCents).toBe(143_000);
    expect(
      d.lines.every(
        (l: { amountCents: number; realCents: number }) =>
          l.realCents === l.amountCents,
      ),
    ).toBe(true);
  });

  it('sueldo mayor: sobra y queda en Disponible; ajustar líneas; monto 0 quita la línea', async () => {
    const plan = (await c.get('/plans/2027-01')).body;
    const line = (label: string) =>
      plan.lines.find((l: { label: string }) => l.label === label).id as string;
    const res = (
      await c
        .post('/plans/2027-01/confirm', {
          payDate: '2027-01-16',
          salaryCents: 160_000, // +170 de sueldo
          lines: [
            { id: line('Emergencia'), amountCents: 0 }, // este mes no aporto
            { id: line('Servicios'), amountCents: 12_000 }, // la luz subió
          ],
        })
        .expect(200)
    ).body;
    // reparto = 143000 − 30000 (emergencia) + 2000 (servicios) = 115000 → sobran 160000 − 115000 = 45000
    expect(res.surplusCents).toBe(45_000);
    expect(res.movementsCreated).toBe(10); // 11 − la línea quitada
    const f = await funds();
    expect(f['Disponible']).toBe(10_000 + 45_000);
    expect(f['Emergencia']).toBe(110_000);
    const d = (await c.get('/plans/2027-01')).body;
    // el plan ORIGINAL se conserva: así se ve la diferencia con lo real
    expect(
      d.lines.find((l: { label: string }) => l.label === 'Emergencia'),
    ).toMatchObject({ amountCents: 30_000, realCents: 0 });
    expect(
      d.lines.find((l: { label: string }) => l.label === 'Servicios'),
    ).toMatchObject({ amountCents: 10_000, realCents: 12_000 });
    expect(d.plannedCents).toBe(143_000);
  });

  it('el sueldo real no pisa lo planeado, y el ingreso real cuenta aunque cobres otro día o mes', async () => {
    // cobras el 16 de diciembre el reparto de ENERO
    await c
      .post('/plans/2027-01/confirm', {
        payDate: '2026-12-16',
        salaryCents: 150_000,
      })
      .expect(200);
    const d = (await c.get('/plans/2027-01')).body;
    expect(d.salaryCents).toBe(143_000); // lo planeado queda igual
    expect(d.income).toEqual({ plannedCents: 143_000, realCents: 150_000 });
    expect((await c.get('/plans')).body[0].salaryCents).toBe(143_000);
  });

  it('si falta dinero avisa cuánto, no confirma y no guarda nada', async () => {
    const before = await ctx.prisma.movement.count();
    const res = await c
      .post('/plans/2027-01/confirm', {
        payDate: '2027-01-16',
        salaryCents: 100_000,
      })
      .expect(409);
    expect(res.body).toMatchObject({ shortfallCents: 43_000 });
    expect(res.body.message).toMatch(/faltan S\/ 430.00/);
    expect(await ctx.prisma.movement.count()).toBe(before);
    expect((await c.get('/plans/2027-01')).body.status).toBe('DRAFT');
    // y tampoco quedaron a medias los ajustes de líneas
    const plan = (await c.get('/plans/2027-01')).body;
    await c
      .post('/plans/2027-01/confirm', {
        salaryCents: 100_000,
        lines: [{ id: plan.lines[0].id, amountCents: 1 }],
      })
      .expect(409);
    // el ajuste se deshizo junto con todo lo demás (todo o nada)
    expect(
      await ctx.prisma.planLine.count({
        where: { confirmedCents: { not: null } },
      }),
    ).toBe(0);
  });

  it('no deja confirmar dos veces ni usar líneas de otro mes', async () => {
    const feb = (await c.get('/plans/2027-02')).body;
    await c
      .post('/plans/2027-01/confirm', {
        lines: [{ id: feb.lines[0].id, amountCents: 100 }],
      })
      .expect(400);
    await c
      .post('/plans/2027-01/confirm', { payDate: '2027-01-16' })
      .expect(200);
    await c
      .post('/plans/2027-01/confirm', { payDate: '2027-01-16' })
      .expect(409);
  });

  it('plan vs real: si editas un gasto fijo, la diferencia aparece', async () => {
    await c
      .post('/plans/2027-01/confirm', { payDate: '2027-01-16' })
      .expect(200);
    const internet = (await c.get('/movements?q=Internet')).body.items[0];
    await c
      .patch(`/movements/${internet.id}`, { amountCents: 3800 })
      .expect(200); // pagaste 38, no 33
    const d = (await c.get('/plans/2027-01')).body;
    expect(
      d.lines.find((l: { label: string }) => l.label === 'Internet'),
    ).toMatchObject({ amountCents: 3300, realCents: 3800 });
  });

  it('gastos personales: asignado vs gastado en el mes', async () => {
    await c
      .post('/plans/2027-01/confirm', { payDate: '2027-01-16' })
      .expect(200);
    const f = (await c.get('/funds')).body as { id: string; name: string }[];
    const cats = (await c.get('/categories')).body as {
      id: string;
      name: string;
    }[];
    await c
      .post('/movements', {
        type: 'EXPENSE',
        occurredOn: '2027-01-20',
        amountCents: 5000,
        fromFundId: f.find((x) => x.name === 'Gastos personales')!.id,
        categoryId: cats.find((x) => x.name === 'Ocio')!.id,
      })
      .expect(201);
    await c
      .post('/movements', {
        // otro mes: no cuenta
        type: 'EXPENSE',
        occurredOn: '2027-02-02',
        amountCents: 700,
        fromFundId: f.find((x) => x.name === 'Gastos personales')!.id,
        categoryId: cats.find((x) => x.name === 'Ocio')!.id,
      })
      .expect(201);
    expect((await c.get('/plans/2027-01')).body.personalSpending).toEqual({
      budgetCents: 21_700,
      spentCents: 5000,
    });
  });
});

describe('Fechas estimadas de las metas (e2e)', () => {
  it('con el plan 2027 del seed', async () => {
    const ctx = await createTestApp();
    await resetDb(ctx.prisma);
    await runSeed(ctx.prisma);
    const c = await loggedInClient(ctx.server, ctx.auth);
    const funds = (await c.get('/funds')).body as {
      name: string;
      goals: {
        name: string;
        estimatedMonth: string | null;
        reached: boolean;
        active: boolean;
      }[];
    }[];
    const goal = (fund: string, name: string) =>
      funds.find((f) => f.name === fund)!.goals.find((g) => g.name === name)!;
    expect(goal('Emergencia', 'Emergencia')).toMatchObject({
      estimatedMonth: '2027-05',
      reached: false,
      active: true,
    });
    expect(goal('Emergencia', 'Emergencia ampliada')).toMatchObject({
      estimatedMonth: '2027-07',
      active: false,
    });
    expect(goal('Tarjeta de video', 'Tarjeta de video').estimatedMonth).toBe(
      '2027-07',
    ); // con la gratificación
    expect(goal('Dota 2', 'Arcana').estimatedMonth).toBe('2027-04');
    expect(goal('Monitor', 'Monitor').estimatedMonth).toBe('2027-09');
    await ctx.app.close();
  });
});
