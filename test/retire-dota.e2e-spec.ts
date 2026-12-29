import { readFileSync } from 'node:fs';
import { runSeed } from '../src/seed/seed.js';
import { createTestApp, loggedInClient, resetDb } from './helpers.js';

const SQL = readFileSync(
  'prisma/migrations/20261229180000_retire_dota2_goal/migration.sql',
  'utf8',
);

describe('Migración: se cancela la meta Arcana (Dota 2)', () => {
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

  const planLine = async (month: string, fund: string) =>
    ctx.prisma.planLine.findMany({
      where: {
        plan: { month: new Date(`${month}-01T00:00:00Z`) },
        fund: { name: fund },
        source: 'SALARY',
      },
    });

  it('reparte el aporte del plan, pasa el saldo, quita la meta y oculta el fondo', async () => {
    const c = await loggedInClient(ctx.server, ctx.auth);
    await ctx.app
      .get((await import('../src/plans/plans.service.js')).PlansService)
      .ensureDecember2026();
    const fundsBefore = (await c.get('/funds')).body as {
      name: string;
      balanceCents: number;
    }[];
    const dota = fundsBefore.find((f) => f.name === 'Dota 2')!.balanceCents;
    const emer = fundsBefore.find((f) => f.name === 'Emergencia')!.balanceCents;
    expect(dota).toBe(12_000);

    await ctx.prisma.$executeRawUnsafe(SQL);

    // Plan: enero 2027 tenía Emergencia 300, Tarjeta 200, Dota 2 100
    expect((await planLine('2027-01', 'Dota 2')).length).toBe(0);
    expect((await planLine('2027-01', 'Emergencia'))[0]!.amountCents).toBe(
      30_000 + 5_000,
    );
    expect(
      (await planLine('2027-01', 'Tarjeta de video'))[0]!.amountCents,
    ).toBe(20_000 + 5_000);
    // Octubre 2027 no tenía esas líneas: se crean con S/ 50
    expect((await planLine('2027-10', 'Dota 2')).length).toBe(0);
    expect(
      (await planLine('2027-10', 'Emergencia')).map((l) => l.amountCents),
    ).toEqual([5_000]);
    expect(
      (await planLine('2027-10', 'Tarjeta de video')).map((l) => l.amountCents),
    ).toEqual([5_000]);
    // Diciembre 2026 (copia de enero) también suma S/ 50 a cada una
    expect((await planLine('2026-12', 'Dota 2')).length).toBe(0);
    expect((await planLine('2026-12', 'Emergencia'))[0]!.amountCents).toBe(
      35_000,
    );
    expect(
      (await planLine('2026-12', 'Tarjeta de video'))[0]!.amountCents,
    ).toBe(25_000);
    // El total repartido de cada mes no cambia (solo se movió de fondo)
    const jan = await ctx.prisma.planLine.aggregate({
      _sum: { amountCents: true },
      where: { plan: { month: new Date('2027-01-01T00:00:00Z') } },
    });
    expect(jan._sum.amountCents).toBe(
      263_00 + 350_00 + 300_00 + 200_00 + 100_00 + 217_00,
    );

    // Saldo: Dota 2 pasa a Emergencia; el fondo se oculta
    const fundsAfter = (await c.get('/funds')).body as {
      name: string;
      balanceCents: number;
    }[];
    expect(fundsAfter.some((f) => f.name === 'Dota 2')).toBe(false);
    expect(fundsAfter.find((f) => f.name === 'Emergencia')!.balanceCents).toBe(
      emer + dota,
    );
    const movs = (await c.get('/movements?type=TRANSFER')).body.items as {
      note: string;
      amountCents: number;
    }[];
    expect(movs.find((m) => m.note?.includes('Arcana'))?.amountCents).toBe(
      dota,
    );

    // Metas: Arcana ya no está; las demás siguen
    const goals = (await c.get('/summary')).body.goals as {
      goalName: string;
    }[];
    expect(goals.some((g) => g.goalName === 'Arcana')).toBe(false);
    expect(goals.some((g) => g.goalName === 'Emergencia')).toBe(true);
  });

  it('no toca meses ya cobrados y no hace nada si se corre otra vez', async () => {
    const c = await loggedInClient(ctx.server, ctx.auth);
    await c
      .post('/plans/2027-01/confirm', { payDate: '2027-01-03' })
      .expect(200);
    const before = await ctx.prisma.planLine.count({
      where: { plan: { month: new Date('2027-01-01T00:00:00Z') } },
    });
    await ctx.prisma.$executeRawUnsafe(SQL);
    // enero está CONFIRMED: conserva su línea de Dota 2
    expect((await planLine('2027-01', 'Dota 2')).length).toBe(1);
    expect(
      await ctx.prisma.planLine.count({
        where: { plan: { month: new Date('2027-01-01T00:00:00Z') } },
      }),
    ).toBe(before);

    const snapshot = async () =>
      JSON.stringify([
        await ctx.prisma.planLine.count(),
        await ctx.prisma.movement.count(),
        await ctx.prisma.goal.count(),
      ]);
    const once = await snapshot();
    await ctx.prisma.$executeRawUnsafe(SQL);
    expect(await snapshot()).toBe(once);
  });

  it('en una base sin esos fondos no hace nada', async () => {
    await resetDb(ctx.prisma);
    await ctx.prisma.$executeRawUnsafe(SQL);
    expect(await ctx.prisma.fund.count()).toBe(0);
  });
});
