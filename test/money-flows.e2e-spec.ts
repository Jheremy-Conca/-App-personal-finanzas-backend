import { PlansService } from '../src/plans/plans.service.js';
import { runSeed } from '../src/seed/seed.js';
import { createTestApp, loggedInClient, resetDb } from './helpers.js';

type Client = Awaited<ReturnType<typeof loggedInClient>>;

describe('Movimientos, fondos y préstamo (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;
  let c: Client;
  let ids: Record<string, string>;
  let cat: Record<string, string>;

  const balances = async () => {
    const res = await c.get('/funds').expect(200);
    return Object.fromEntries(
      res.body.map((f: { name: string; balanceCents: number }) => [
        f.name,
        f.balanceCents,
      ]),
    ) as Record<string, number>;
  };

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb(ctx.prisma);
    ctx.limiter.reset();
    await runSeed(ctx.prisma);
    c = await loggedInClient(ctx.server, ctx.auth);
    const funds = (await c.get('/funds')).body as {
      id: string;
      name: string;
    }[];
    ids = Object.fromEntries(funds.map((f) => [f.name, f.id]));
    const cats = (await c.get('/categories')).body as {
      id: string;
      name: string;
    }[];
    cat = Object.fromEntries(cats.map((x) => [x.name, x.id]));
  });
  afterAll(async () => {
    await ctx.app.close();
  });

  it('el seed deja los saldos iniciales y la deuda de S/ 3000', async () => {
    expect(await balances()).toMatchObject({
      Emergencia: 110_000,
      'Tarjeta de video': 30_000,
      'Dota 2': 12_000,
      Disponible: 10_000,
      CTS: 0,
    });
    const loan = (await c.get('/loan').expect(200)).body;
    expect(loan).toMatchObject({
      debtCents: 300_000,
      paidCents: 0,
      monthlyInterestBps: 0,
    });
  });

  it('un gasto baja el saldo del fondo', async () => {
    await c
      .post('/movements', {
        type: 'EXPENSE',
        occurredOn: '2027-01-05',
        amountCents: 1250,
        fromFundId: ids['Disponible'],
        categoryId: cat['Comida'],
        note: 'menú',
      })
      .expect(201);
    expect((await balances())['Disponible']).toBe(10_000 - 1250);
  });

  it('una transferencia a un fondo NO es un gasto', async () => {
    await c
      .post('/movements', {
        type: 'TRANSFER',
        occurredOn: '2027-01-05',
        amountCents: 5000,
        fromFundId: ids['Disponible'],
        toFundId: ids['Emergencia'],
      })
      .expect(201);
    const b = await balances();
    expect(b['Disponible']).toBe(5000);
    expect(b['Emergencia']).toBe(115_000);
    const expenses = (await c.get('/movements?type=EXPENSE')).body;
    expect(expenses.total).toBe(0);
  });

  it('no deja gastar más de lo que hay en el fondo (409) y no guarda nada', async () => {
    const res = await c
      .post('/movements', {
        type: 'EXPENSE',
        occurredOn: '2027-01-05',
        amountCents: 10_001,
        fromFundId: ids['Disponible'],
        categoryId: cat['Otros'],
      })
      .expect(409);
    expect(res.body.message).toMatch(/Saldo insuficiente/);
    expect(
      await ctx.prisma.movement.count({ where: { type: 'EXPENSE' } }),
    ).toBe(0);
  });

  it('valida el monto y la forma del movimiento', async () => {
    const base = {
      type: 'EXPENSE',
      occurredOn: '2027-01-05',
      fromFundId: ids['Disponible'],
      categoryId: cat['Otros'],
    };
    await c.post('/movements', { ...base, amountCents: 12.5 }).expect(400); // no enteros
    await c.post('/movements', { ...base, amountCents: 0 }).expect(400);
    await c.post('/movements', { ...base, amountCents: -5 }).expect(400);
    await c
      .post('/movements', { ...base, amountCents: 100, categoryId: undefined })
      .expect(400);
    await c
      .post('/movements', {
        ...base,
        amountCents: 100,
        occurredOn: '2027-02-30',
      })
      .expect(400);
    await c
      .post('/movements', {
        type: 'TRANSFER',
        occurredOn: '2027-01-05',
        amountCents: 100,
        fromFundId: ids['Disponible'],
        toFundId: ids['Disponible'],
      })
      .expect(400);
  });

  it('pagar el préstamo baja la deuda Y el dinero disponible', async () => {
    await c
      .post('/movements', {
        type: 'LOAN_PAYMENT',
        occurredOn: '2026-12-16',
        amountCents: 4000,
        fromFundId: ids['Disponible'],
      })
      .expect(201);
    const loan = (await c.get('/loan')).body;
    expect(loan.debtCents).toBe(296_000);
    expect(loan.paidCents).toBe(4000);
    expect((await balances())['Disponible']).toBe(6000);
  });

  it('no deja pagar más de lo que se debe', async () => {
    await c
      .post('/movements', {
        type: 'INCOME',
        occurredOn: '2026-12-16',
        amountCents: 400_000,
        toFundId: ids['Disponible'],
      })
      .expect(201);
    await c
      .post('/movements', {
        type: 'LOAN_PAYMENT',
        occurredOn: '2026-12-16',
        amountCents: 300_001,
        fromFundId: ids['Disponible'],
      })
      .expect(409);
    await c
      .post('/movements', {
        type: 'LOAN_PAYMENT',
        occurredOn: '2026-12-16',
        amountCents: 300_000,
        fromFundId: ids['Disponible'],
      })
      .expect(201);
    expect((await c.get('/loan')).body.debtCents).toBe(0);
  });

  it('el interés es opcional y se puede fijar después', async () => {
    await c.patch('/loan/interest', { monthlyInterestBps: -1 }).expect(400);
    const res = await c
      .patch('/loan/interest', { monthlyInterestBps: 0 })
      .expect(200);
    expect(res.body.monthlyInterestBps).toBe(0);
  });

  it('editar y eliminar mantienen los saldos coherentes', async () => {
    const created = (
      await c
        .post('/movements', {
          type: 'EXPENSE',
          occurredOn: '2027-01-05',
          amountCents: 3000,
          fromFundId: ids['Disponible'],
          categoryId: cat['Comida'],
        })
        .expect(201)
    ).body;
    await c
      .patch(`/movements/${created.id}`, {
        amountCents: 2000,
        note: 'corregido',
      })
      .expect(200);
    expect((await balances())['Disponible']).toBe(8000);
    await c
      .patch(`/movements/${created.id}`, { amountCents: 20_000 })
      .expect(409);
    await c.del(`/movements/${created.id}`).expect(204);
    expect((await balances())['Disponible']).toBe(10_000);
    await c.get(`/movements/${created.id}`).expect(404);
  });

  it('no deja eliminar un ingreso si otro movimiento depende de ese dinero', async () => {
    const inc = (
      await c
        .post('/movements', {
          type: 'INCOME',
          occurredOn: '2027-01-05',
          amountCents: 50_000,
          toFundId: ids['Monitor'],
        })
        .expect(201)
    ).body;
    await c
      .post('/movements', {
        type: 'EXPENSE',
        occurredOn: '2027-01-06',
        amountCents: 40_000,
        fromFundId: ids['Monitor'],
        categoryId: cat['Compras de metas'],
      })
      .expect(201);
    await c.del(`/movements/${inc.id}`).expect(409);
  });

  it('busca y filtra', async () => {
    await c
      .post('/movements', {
        type: 'EXPENSE',
        occurredOn: '2027-01-05',
        amountCents: 500,
        fromFundId: ids['Disponible'],
        categoryId: cat['Comida'],
        note: 'Almuerzo con Ana',
      })
      .expect(201);
    await c
      .post('/movements', {
        type: 'EXPENSE',
        occurredOn: '2027-02-05',
        amountCents: 700,
        fromFundId: ids['Disponible'],
        categoryId: cat['Transporte'],
        note: 'Taxi',
      })
      .expect(201);
    expect((await c.get('/movements?q=almuerzo')).body.total).toBe(1);
    expect(
      (await c.get('/movements?categoryId=' + cat['Transporte'])).body.total,
    ).toBe(1);
    expect(
      (await c.get('/movements?from=2027-02-01&to=2027-02-28&type=EXPENSE'))
        .body.items,
    ).toHaveLength(1);
    expect(
      (await c.get('/movements?fundId=' + ids['Disponible'])).body.total,
    ).toBe(3); // saldo inicial + 2 gastos
    await c.get('/movements?limit=9999').expect(400);
  });

  it('confirmar un plan es todo o nada: si falla, no queda ningún movimiento a medias', async () => {
    const plans = ctx.app.get(PlansService);
    const before = await ctx.prisma.movement.count();
    // el préstamo ya está pagado → la línea "Préstamo" del plan fallará al final
    await c
      .post('/movements', {
        type: 'INCOME',
        occurredOn: '2026-12-16',
        amountCents: 300_000,
        toFundId: ids['Disponible'],
      })
      .expect(201);
    await c
      .post('/movements', {
        type: 'LOAN_PAYMENT',
        occurredOn: '2026-12-16',
        amountCents: 300_000,
        fromFundId: ids['Disponible'],
      })
      .expect(201);
    const mid = await ctx.prisma.movement.count();
    await expect(
      plans.confirm('2027-01-01', { payDate: '2027-01-16' }),
    ).rejects.toThrow(/supera/);
    expect(await ctx.prisma.movement.count()).toBe(mid);
    expect(mid).toBe(before + 2);
    expect(
      (
        await ctx.prisma.monthlyPlan.findFirstOrThrow({
          where: { month: new Date('2027-01-01T00:00:00Z') },
        })
      ).status,
    ).toBe('DRAFT');
  });

  it('avisa si falta dinero para el reparto y no confirma', async () => {
    const plans = ctx.app.get(PlansService);
    await expect(
      plans.confirm('2027-01-01', {
        payDate: '2027-01-16',
        salaryCents: 100_000,
      }),
    ).rejects.toThrow(/faltan S\/ 430.00/);
    expect(await ctx.prisma.movement.count({ where: { type: 'INCOME' } })).toBe(
      0,
    );
  });

  it('si sobra dinero lo informa y queda en Disponible', async () => {
    const plans = ctx.app.get(PlansService);
    const res = await plans.confirm('2027-01-01', {
      payDate: '2027-01-16',
      salaryCents: 150_000,
    });
    expect(res.surplusCents).toBe(7000);
    expect((await balances())['Disponible']).toBe(10_000 + 7000);
    await expect(
      plans.confirm('2027-01-01', { payDate: '2027-01-16' }),
    ).rejects.toThrow(/ya fue confirmado/);
  });
});
