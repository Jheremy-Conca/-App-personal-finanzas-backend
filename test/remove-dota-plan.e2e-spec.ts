import { readFileSync } from 'node:fs';
import { PlansService } from '../src/plans/plans.service.js';
import { runSeed } from '../src/seed/seed.js';
import { createTestApp, loggedInClient, resetDb } from './helpers.js';

const read = (dir: string) =>
  readFileSync(`prisma/migrations/${dir}/migration.sql`, 'utf8');
const ARCANA = read('20261229180000_retire_dota2_goal');
const SQL = read('20261229230000_remove_dota_from_plan');

describe('Migración: quitar Dota 2 de los meses que aún no se cobran', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb(ctx.prisma);
    ctx.limiter.reset();
    await runSeed(ctx.prisma);
    await ctx.app.get(PlansService).ensureDecember2026();
  });
  afterAll(async () => {
    await ctx.app.close();
  });

  const lines = (month: string) =>
    ctx.prisma.planLine.findMany({
      where: {
        plan: { month: new Date(`${month}-01T00:00:00Z`) },
        source: 'SALARY',
        kind: 'FUND_TRANSFER',
      },
      include: { fund: true },
    });
  const by = async (month: string) =>
    Object.fromEntries((await lines(month)).map((l) => [l.fund!.name, l]));

  /** Estado real: se retiró Dota 2 mientras enero estaba confirmado; luego diciembre y enero quedaron con Dota. */
  const reproduce = async () => {
    const c = await loggedInClient(ctx.server, ctx.auth);
    await c.post('/plans/2027-01/confirm', { payDate: '2026-12-01' });
    await ctx.prisma.$executeRawUnsafe(ARCANA); // enero confirmado se salta
    // diciembre copió las líneas de enero (con Dota 2)
    await ctx.prisma.$executeRawUnsafe(`
      UPDATE "PlanLine" SET "amountCents" = 30000
        WHERE label = 'Emergencia' AND "planId" = (SELECT id FROM "MonthlyPlan" WHERE month = '2026-12-01');`);
    const dota = await ctx.prisma.fund.findFirstOrThrow({
      where: { name: 'Dota 2' },
    });
    const dec = await ctx.prisma.monthlyPlan.findFirstOrThrow({
      where: { month: new Date('2026-12-01T00:00:00Z') },
    });
    await ctx.prisma.planLine.create({
      data: {
        planId: dec.id,
        source: 'SALARY',
        kind: 'FUND_TRANSFER',
        label: 'Dota 2',
        amountCents: 10_000,
        fundId: dota.id,
        sortOrder: 99,
      },
    });
    await ctx.prisma.planLine.updateMany({
      where: { planId: dec.id, label: 'Emergencia' },
      data: { amountCents: 30_000 },
    });
    await ctx.prisma.planLine.updateMany({
      where: { planId: dec.id, label: 'Tarjeta de video' },
      data: { amountCents: 20_000 },
    });
  };

  it('diciembre: Dota 2 se reparte mitad Emergencia y mitad Tarjeta, y el total no cambia', async () => {
    await reproduce();
    const total = async () =>
      (await lines('2026-12')).reduce((s, l) => s + l.amountCents, 0);
    const before = await total();
    await ctx.prisma.$executeRawUnsafe(SQL);
    const dec = await by('2026-12');
    expect(dec['Dota 2']).toBeUndefined();
    expect(dec['Emergencia']!.amountCents).toBe(35_000);
    expect(dec['Tarjeta de video']!.amountCents).toBe(25_000);
    expect(await total()).toBe(before);
  });

  it('no toca meses confirmados ni saldos, y si se repite no hace nada', async () => {
    await reproduce();
    const movements = await ctx.prisma.movement.count();
    await ctx.prisma.$executeRawUnsafe(SQL);
    const after = await by('2026-12');
    await ctx.prisma.$executeRawUnsafe(SQL);
    expect(await ctx.prisma.movement.count()).toBe(movements);
    expect(
      Object.fromEntries(
        Object.entries(await by('2026-12')).map(([k, v]) => [k, v.amountCents]),
      ),
    ).toEqual(
      Object.fromEntries(
        Object.entries(after).map(([k, v]) => [k, v.amountCents]),
      ),
    );
    const jan = await ctx.prisma.monthlyPlan.findFirstOrThrow({
      where: { month: new Date('2027-01-01T00:00:00Z') },
    });
    expect(jan.status).toBe('CONFIRMED');
  });

  it('en una base vacía no hace nada', async () => {
    await resetDb(ctx.prisma);
    await ctx.prisma.$executeRawUnsafe(SQL);
    expect(await ctx.prisma.planLine.count()).toBe(0);
  });
});
