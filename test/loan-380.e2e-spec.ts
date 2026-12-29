import { readFileSync } from 'node:fs';
import { PlansService } from '../src/plans/plans.service.js';
import { runSeed } from '../src/seed/seed.js';
import { createTestApp, loggedInClient, resetDb } from './helpers.js';

const read = (dir: string) =>
  readFileSync(`prisma/migrations/${dir}/migration.sql`, 'utf8');
const ARCANA = read('20261229180000_retire_dota2_goal');
const LOAN_380 = read('20261229200000_loan_380_plan');

describe('Migración: préstamo de 380 por mes (termina en julio 2027)', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb(ctx.prisma);
    ctx.limiter.reset();
    await runSeed(ctx.prisma);
    await ctx.app.get(PlansService).ensureDecember2026();
    await ctx.prisma.$executeRawUnsafe(ARCANA); // el estado real antes de este cambio
  });
  afterAll(async () => {
    await ctx.app.close();
  });

  const MONTHS = [
    '2026-12',
    ...Array.from(
      { length: 12 },
      (_, i) => `2027-${String(i + 1).padStart(2, '0')}`,
    ),
  ];

  /** Líneas del sueldo (sin gratificación) de un mes: nombre → céntimos, y el total. */
  const month = async (ym: string) => {
    const rows = await ctx.prisma.planLine.findMany({
      where: {
        plan: { month: new Date(`${ym}-01T00:00:00Z`) },
        source: 'SALARY',
      },
    });
    const by = (kind: string) =>
      Object.fromEntries(
        rows
          .filter((l) => l.kind === kind)
          .map((l) => [l.label, l.amountCents]),
      );
    return {
      loan: rows.find((l) => l.kind === 'LOAN_PAYMENT')?.amountCents ?? 0,
      funds: by('FUND_TRANSFER'),
      total: rows.reduce((s, l) => s + l.amountCents, 0),
    };
  };

  it('dic–jun: cuota 380 y personales 187; jul: última cuota 340; ago–sep: sin cuota', async () => {
    const before = await Promise.all(MONTHS.map(month));
    await ctx.prisma.$executeRawUnsafe(LOAN_380);
    const after = await Promise.all(MONTHS.map(month));

    for (const [i, ym] of MONTHS.entries()) {
      // lo repartido de cada mes no cambia: solo se movió de línea
      expect(after[i]!.total).toBe(before[i]!.total);
      if (ym <= '2027-06') {
        expect(after[i]!.loan).toBe(38_000);
        expect(after[i]!.funds['Gastos personales']).toBe(18_700);
        expect(after[i]!.funds['Emergencia']).toBe(
          before[i]!.funds['Emergencia'],
        );
      }
    }
    const idx = (ym: string) => MONTHS.indexOf(ym);
    // julio
    expect(after[idx('2027-07')]!.loan).toBe(34_000);
    expect(after[idx('2027-07')]!.funds['Gastos personales']).toBe(21_700);
    expect(after[idx('2027-07')]!.funds['Emergencia']).toBe(
      before[idx('2027-07')]!.funds['Emergencia']! + 500,
    );
    expect(after[idx('2027-07')]!.funds['Tarjeta de video']).toBe(
      before[idx('2027-07')]!.funds['Tarjeta de video']! + 500,
    );
    // agosto y septiembre: sin cuota; el dinero va mitad y mitad
    expect(after[idx('2027-08')]!.loan).toBe(0);
    expect(after[idx('2027-08')]!.funds['Emergencia']).toBe(5_000 + 17_500);
    expect(after[idx('2027-08')]!.funds['Tarjeta de video']).toBe(
      5_000 + 17_500,
    );
    expect(after[idx('2027-09')]!.loan).toBe(0);
    expect(after[idx('2027-09')]!.funds['Emergencia']).toBe(5_000 + 10_000);
    expect(after[idx('2027-09')]!.funds['Tarjeta de video']).toBe(
      5_000 + 10_000,
    );
    // octubre en adelante no cambia
    expect(after[idx('2027-10')]).toEqual(before[idx('2027-10')]);
    // el préstamo suma exactamente S/ 3,000 (7 × 380 + 340)
    const loans = after.map((a) => a.loan).reduce((s, x) => s + x, 0);
    expect(loans).toBe(300_000);
  });

  it('la app calcula que el préstamo termina en julio de 2027', async () => {
    const c = await loggedInClient(ctx.server, ctx.auth);
    expect((await c.get('/loan')).body.estimatedPayoffMonth).toBe('2027-08');
    await ctx.prisma.$executeRawUnsafe(LOAN_380);
    expect((await c.get('/loan')).body.estimatedPayoffMonth).toBe('2027-07');
  });

  it('repetirlo no cambia nada', async () => {
    await ctx.prisma.$executeRawUnsafe(LOAN_380);
    const once = await Promise.all(MONTHS.map(month));
    await ctx.prisma.$executeRawUnsafe(LOAN_380);
    expect(await Promise.all(MONTHS.map(month))).toEqual(once);
  });

  it('no toca meses ya cobrados ni meses que ya editaste', async () => {
    const c = await loggedInClient(ctx.server, ctx.auth);
    await c
      .post('/plans/2027-01/confirm', { payDate: '2027-01-03' })
      .expect(200);
    // marzo editado a mano: cuota 400 (ya no es el monto original)
    await ctx.prisma.planLine.updateMany({
      where: {
        plan: { month: new Date('2027-03-01T00:00:00Z') },
        kind: 'LOAN_PAYMENT',
      },
      data: { amountCents: 40_000 },
    });
    await ctx.prisma.$executeRawUnsafe(LOAN_380);
    expect((await month('2027-01')).loan).toBe(35_000); // cobrado
    expect((await month('2027-03')).loan).toBe(40_000); // editado
    expect((await month('2027-02')).loan).toBe(38_000); // el resto sí cambia
  });

  it('en una base sin esos fondos no hace nada', async () => {
    await resetDb(ctx.prisma);
    await ctx.prisma.$executeRawUnsafe(LOAN_380);
    expect(await ctx.prisma.planLine.count()).toBe(0);
  });
});
