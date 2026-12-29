import { readFileSync } from 'node:fs';
import { fundBalances } from '../src/common/balances.js';
import { PlansService } from '../src/plans/plans.service.js';
import { runSeed } from '../src/seed/seed.js';
import { createTestApp, loggedInClient, resetDb } from './helpers.js';

const read = (dir: string) =>
  readFileSync(`prisma/migrations/${dir}/migration.sql`, 'utf8');
const ARCANA = read('20261229180000_retire_dota2_goal');
const LOAN_380 = read('20261229200000_loan_380_plan');
const REOPEN = read('20261229220000_reopen_january_2027');

describe('Migración: enero 2027 vuelve a "Planeado"', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;
  let client: Awaited<ReturnType<typeof loggedInClient>>;

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb(ctx.prisma);
    ctx.limiter.reset();
    await runSeed(ctx.prisma);
    await ctx.app.get(PlansService).ensureDecember2026();
    client = await loggedInClient(ctx.server, ctx.auth);
    await ctx.prisma.$executeRawUnsafe(ARCANA);
  });
  afterAll(async () => {
    await ctx.app.close();
  });

  const jan = () =>
    ctx.prisma.monthlyPlan.findFirstOrThrow({
      where: { month: new Date('2027-01-01T00:00:00Z') },
      include: { lines: true },
    });
  const confirmJan = async (payDate = '2027-01-03') => {
    const res = await client.post('/plans/2027-01/confirm', {
      payDate,
    });
    expect(res.status).toBe(200);
    // los cambios de plan anteriores se saltan el mes confirmado
    await ctx.prisma.$executeRawUnsafe(LOAN_380);
  };
  const balances = async () =>
    Object.fromEntries(await fundBalances(ctx.prisma));
  const debt = async () => (await client.get('/loan')).body.debtCents;

  it('quita lo que generó la confirmación, deja enero planeado y con el plan nuevo', async () => {
    await confirmJan();
    expect((await jan()).status).toBe('CONFIRMED');
    await ctx.prisma.$executeRawUnsafe(REOPEN);

    const plan = await jan();
    expect(plan.status).toBe('DRAFT');
    expect(plan.confirmedAt).toBeNull();
    expect(plan.actualSalaryCents).toBeNull();
    expect(plan.lines.every((l) => l.confirmedCents === null)).toBe(true);
    expect(
      await ctx.prisma.movement.count({ where: { planId: plan.id } }),
    ).toBe(0);
    const loan = plan.lines.find((l) => l.kind === 'LOAN_PAYMENT');
    expect(loan?.amountCents).toBe(38_000);
    const personal = plan.lines.find((l) => l.label === 'Gastos personales');
    expect(personal?.amountCents).toBe(18_700);
    // sigue repartiendo todo el sueldo
    expect(plan.lines.reduce((s, l) => s + l.amountCents, 0)).toBe(143_000);
  });

  it.each([
    ['con fecha de cobro ya pasada', '2026-12-01', 265_000],
    ['con fecha de cobro futura', '2027-01-03', 300_000],
  ])(
    'los saldos y la deuda del préstamo quedan exactamente igual (%s)',
    async (_name, payDate, expectedDebt) => {
      await confirmJan(payDate);
      const balancesBefore = await balances();
      const debtBefore = await debt();
      expect(debtBefore).toBe(expectedDebt);
      await ctx.prisma.$executeRawUnsafe(REOPEN);
      expect(await balances()).toEqual(balancesBefore);
      expect(await debt()).toBe(debtBefore);
    },
  );

  it('después se puede confirmar enero de verdad con la cuota de 380', async () => {
    await confirmJan('2026-12-01');
    await ctx.prisma.$executeRawUnsafe(REOPEN);
    const debtBefore = await debt();
    const res = await client.post('/plans/2027-01/confirm', {
      payDate: '2026-12-02',
    });
    expect(res.status).toBe(200);
    expect(await debt()).toBe(debtBefore - 38_000);
  });

  it('si se repite no hace nada más', async () => {
    await confirmJan();
    await ctx.prisma.$executeRawUnsafe(REOPEN);
    const b = await balances();
    const movements = await ctx.prisma.movement.count();
    await ctx.prisma.$executeRawUnsafe(REOPEN);
    expect(await balances()).toEqual(b);
    expect(await ctx.prisma.movement.count()).toBe(movements);
  });

  it('si enero ya está planeado no toca nada', async () => {
    const movements = await ctx.prisma.movement.count();
    const lines = (await jan()).lines.map((l) => l.amountCents);
    await ctx.prisma.$executeRawUnsafe(REOPEN);
    expect(await ctx.prisma.movement.count()).toBe(movements);
    expect((await jan()).lines.map((l) => l.amountCents)).toEqual(lines);
  });

  it('en una base vacía no hace nada', async () => {
    await resetDb(ctx.prisma);
    await ctx.prisma.$executeRawUnsafe(REOPEN);
    expect(await ctx.prisma.movement.count()).toBe(0);
  });
});
