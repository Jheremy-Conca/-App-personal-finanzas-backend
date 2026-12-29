import { readFileSync } from 'node:fs';
import { PlansService } from '../src/plans/plans.service.js';
import { runSeed } from '../src/seed/seed.js';
import { createTestApp, loggedInClient, resetDb } from './helpers.js';

const read = (dir: string) =>
  readFileSync(`prisma/migrations/${dir}/migration.sql`, 'utf8');
const ARCANA = read('20261229180000_retire_dota2_goal');
const LOAN_380 = read('20261229200000_loan_380_plan');
const CHANGE = read('20261229210000_card_monitor_no_studies');

describe('Migración: sin dinero extra a la tarjeta ni a Estudios, monitor en agosto', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb(ctx.prisma);
    ctx.limiter.reset();
    await runSeed(ctx.prisma);
    await ctx.app.get(PlansService).ensureDecember2026();
    await ctx.prisma.$executeRawUnsafe(ARCANA);
    await ctx.prisma.$executeRawUnsafe(LOAN_380); // el estado real antes de este cambio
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

  const lines = async (ym: string) => {
    const rows = await ctx.prisma.planLine.findMany({
      where: { plan: { month: new Date(`${ym}-01T00:00:00Z`) } },
      include: { fund: true },
    });
    const get = (fund: string, source: 'SALARY' | 'GRATIFICATION' = 'SALARY') =>
      rows.find(
        (l) =>
          l.fund?.name === fund &&
          l.source === source &&
          l.kind === 'FUND_TRANSFER',
      )?.amountCents;
    return {
      get,
      total: rows.reduce((s, l) => s + l.amountCents, 0),
      salaryTotal: rows
        .filter((l) => l.source === 'SALARY')
        .reduce((s, l) => s + l.amountCents, 0),
    };
  };

  it('ajusta julio a diciembre y cada mes sigue repartiendo lo mismo', async () => {
    const before = await Promise.all(MONTHS.map(lines));
    await ctx.prisma.$executeRawUnsafe(CHANGE);
    const after = await Promise.all(MONTHS.map(lines));
    for (const i of MONTHS.keys()) {
      expect(after[i]!.total).toBe(before[i]!.total);
      expect(after[i]!.salaryTotal).toBe(before[i]!.salaryTotal);
    }
    const at = (ym: string) => after[MONTHS.indexOf(ym)]!;
    // julio: la gratificación se parte entre tarjeta (345) y monitor (472)
    expect(at('2027-07').get('Tarjeta de video', 'GRATIFICATION')).toBe(34_500);
    expect(at('2027-07').get('Monitor', 'GRATIFICATION')).toBe(47_200);
    expect(at('2027-07').get('Tarjeta de video')).toBe(25_500); // sueldo de julio igual
    // agosto
    expect(at('2027-08').get('Tarjeta de video')).toBeUndefined();
    expect(at('2027-08').get('Monitor')).toBe(52_800);
    expect(at('2027-08').get('Meta grande')).toBe(19_700);
    expect(at('2027-08').get('Emergencia')).toBe(22_500);
    // septiembre
    expect(at('2027-09').get('Tarjeta de video')).toBeUndefined();
    expect(at('2027-09').get('Monitor')).toBeUndefined();
    expect(at('2027-09').get('Meta grande')).toBe(76_700);
    // octubre a diciembre
    for (const ym of ['2027-10', '2027-11', '2027-12']) {
      expect(at(ym).get('Tarjeta de video')).toBeUndefined();
      expect(at(ym).get('Estudios')).toBeUndefined();
      expect(at(ym).get('Meta grande')).toBe(86_700);
      expect(at(ym).get('Emergencia')).toBe(5_000);
    }
    expect(at('2027-12').get('Meta grande', 'GRATIFICATION')).toBe(50_000);
    // antes de julio no cambia nada
    for (const i of [0, 1, 2, 3, 4, 5, 6])
      expect(after[i]!.total).toBe(before[i]!.total);
    expect(at('2027-03').get('Emergencia')).toBe(
      before[MONTHS.indexOf('2027-03')]!.get('Emergencia'),
    );
  });

  it('cobrando todos los meses: tarjeta S/ 2,500 en julio, monitor S/ 1,000 en agosto, Meta grande S/ 4,065', async () => {
    await ctx.prisma.$executeRawUnsafe(CHANGE);
    const c = await loggedInClient(ctx.server, ctx.auth);
    const balance = async (name: string) =>
      (
        (await c.get('/funds')).body as { name: string; balanceCents: number }[]
      ).find((f) => f.name === name)?.balanceCents ?? 0;
    const startTarjeta = await balance('Tarjeta de video');
    const startEmer = await balance('Emergencia');
    for (const ym of MONTHS) {
      const day = `${ym}-03`;
      await c.post(`/plans/${ym}/confirm`, { payDate: day }).expect(200);
      if (ym === '2027-07')
        expect(await balance('Tarjeta de video')).toBe(
          startTarjeta + 7 * 25_000 + 25_500 + 34_500, // 7 meses de 250 + julio
        );
      if (ym === '2027-08') expect(await balance('Monitor')).toBe(100_000);
    }
    expect(await balance('Meta grande')).toBe(406_500);
    expect(await balance('Estudios')).toBe(0);
    expect(await balance('Monitor')).toBe(100_000);
    // la tarjeta ya no recibe nada después de julio
    expect(await balance('Tarjeta de video')).toBeGreaterThanOrEqual(250_000);
    expect(await balance('Emergencia')).toBe(
      startEmer + 7 * 35_000 + 35_500 + 22_500 + 15_000 + 3 * 5_000,
    );
    // las 8 cuotas suman justo los S/ 3,000 del préstamo (7 × 380 + 340)
    expect((await c.get('/loan')).body.paidCents).toBe(300_000);
  });

  it('repetirlo no cambia nada', async () => {
    await ctx.prisma.$executeRawUnsafe(CHANGE);
    const once = await Promise.all(
      MONTHS.map((m) => lines(m).then((l) => l.total)),
    );
    const sample = await ctx.prisma.planLine.count();
    await ctx.prisma.$executeRawUnsafe(CHANGE);
    expect(await ctx.prisma.planLine.count()).toBe(sample);
    expect(
      await Promise.all(MONTHS.map((m) => lines(m).then((l) => l.total))),
    ).toEqual(once);
  });

  it('no toca meses ya cobrados ni editados', async () => {
    const c = await loggedInClient(ctx.server, ctx.auth);
    for (const ym of MONTHS.slice(0, 9))
      // hasta agosto 2027 (cobrados en orden)
      await c.post(`/plans/${ym}/confirm`, { payDate: `${ym}-03` }).expect(200);
    const augBefore = await lines('2027-08');
    // octubre editado a mano: Estudios 250 (ya no es el monto original)
    await ctx.prisma.planLine.updateMany({
      where: {
        plan: { month: new Date('2027-10-01T00:00:00Z') },
        fund: { name: 'Estudios' },
      },
      data: { amountCents: 25_000 },
    });
    await ctx.prisma.$executeRawUnsafe(CHANGE);
    expect((await lines('2027-08')).get('Tarjeta de video')).toBe(
      augBefore.get('Tarjeta de video'),
    );
    expect((await lines('2027-10')).get('Estudios')).toBe(25_000); // editado: igual
    expect((await lines('2027-11')).get('Estudios')).toBeUndefined(); // el resto sí cambia
  });

  it('en una base sin esos fondos no hace nada', async () => {
    await resetDb(ctx.prisma);
    await ctx.prisma.$executeRawUnsafe(CHANGE);
    expect(await ctx.prisma.planLine.count()).toBe(0);
  });
});
