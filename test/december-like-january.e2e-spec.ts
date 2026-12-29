import { readFileSync } from 'node:fs';
import { PlansService } from '../src/plans/plans.service.js';
import { runSeed } from '../src/seed/seed.js';
import { createTestApp, loggedInClient, resetDb } from './helpers.js';

const read = (dir: string) =>
  readFileSync(`prisma/migrations/${dir}/migration.sql`, 'utf8');
const ARCANA = read('20261229180000_retire_dota2_goal');
const DECEMBER = read('20261229190000_december_2026_like_january');

describe('Migración: diciembre 2026 se reparte como enero', () => {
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

  const lines = async (month: string) => {
    const rows = await ctx.prisma.planLine.findMany({
      where: { plan: { month: new Date(`${month}-01T00:00:00Z`) } },
      orderBy: { sortOrder: 'asc' },
    });
    const pick = (kind: string) =>
      rows
        .filter((l) => l.kind === kind && l.source === 'SALARY')
        .map((l) => `${l.label}:${l.amountCents}`)
        .sort();
    return {
      transfers: pick('FUND_TRANSFER'),
      loan: pick('LOAN_PAYMENT'),
      fixed: pick('FIXED_EXPENSE'),
      total: rows.reduce((s, l) => s + l.amountCents, 0),
    };
  };

  /** Deja diciembre como estaba en producción: copia del reparto de octubre. */
  async function decemberLikeOctober(): Promise<void> {
    await ctx.app.get(PlansService).ensureDecember2026();
    const dec = await ctx.prisma.monthlyPlan.findFirstOrThrow({
      where: { month: new Date('2026-12-01T00:00:00Z') },
    });
    await ctx.prisma.planLine.deleteMany({
      where: { planId: dec.id, kind: { not: 'FIXED_EXPENSE' } },
    });
    const oct = await ctx.prisma.planLine.findMany({
      where: {
        plan: { month: new Date('2027-10-01T00:00:00Z') },
        kind: { not: 'FIXED_EXPENSE' },
      },
    });
    await ctx.prisma.planLine.createMany({
      data: oct.map(({ id: _id, planId: _planId, ...l }) => ({
        ...l,
        planId: dec.id,
      })),
    });
  }

  it('diciembre queda igual que enero, con los mismos S/ 1,430 y sin tocar los gastos fijos', async () => {
    await decemberLikeOctober();
    const fixedBefore = (await lines('2026-12')).fixed;
    await ctx.prisma.$executeRawUnsafe(ARCANA);
    await ctx.prisma.$executeRawUnsafe(DECEMBER);

    const dec = await lines('2026-12');
    const jan = await lines('2027-01');
    expect(dec.transfers).toEqual(jan.transfers);
    expect(dec.loan).toEqual(jan.loan);
    expect(dec.loan).toEqual(['Préstamo:35000']);
    expect(dec.transfers).toContain('Emergencia:35000');
    expect(dec.transfers).toContain('Tarjeta de video:25000');
    expect(dec.fixed).toEqual(fixedBefore);
    expect(dec.total).toBe(143_000);
    // enero no cambió
    expect(jan.total).toBe(143_000);
  });

  it('repetirlo no cambia nada', async () => {
    await decemberLikeOctober();
    await ctx.prisma.$executeRawUnsafe(ARCANA);
    await ctx.prisma.$executeRawUnsafe(DECEMBER);
    const once = await lines('2026-12');
    await ctx.prisma.$executeRawUnsafe(DECEMBER);
    expect(await lines('2026-12')).toEqual(once);
  });

  it('no toca diciembre si ya se cobró', async () => {
    const c = await loggedInClient(ctx.server, ctx.auth);
    await decemberLikeOctober();
    await c
      .post('/plans/2026-12/confirm', { payDate: '2026-12-30' })
      .expect(200);
    const before = await lines('2026-12');
    await ctx.prisma.$executeRawUnsafe(DECEMBER);
    expect(await lines('2026-12')).toEqual(before);
  });

  it('sin plan de diciembre o de enero no hace nada', async () => {
    await ctx.prisma.$executeRawUnsafe(DECEMBER); // diciembre no existe: no falla
    expect(
      await ctx.prisma.monthlyPlan.count({
        where: { month: new Date('2026-12-01T00:00:00Z') },
      }),
    ).toBe(0);
  });
});
