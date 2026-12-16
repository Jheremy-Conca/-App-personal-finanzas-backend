import { PlansService } from '../src/plans/plans.service.js';
import { SummaryService } from '../src/summary/summary.service.js';
import { runSeed } from '../src/seed/seed.js';
import { createTestApp, loggedInClient, resetDb } from './helpers.js';

describe('Resumen de inicio (e2e)', () => {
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
    const { default: request } = await import('supertest');
    await request(ctx.server).get('/summary').expect(401);
  });

  it('con los datos iniciales: S/ 100 libres, metas, deuda 3000 y siguiente paso', async () => {
    const s = await ctx.app.get(SummaryService).get('2026-12-16');
    expect(s.spendable).toMatchObject({
      monthCents: 10_000,
      weeksLeft: 3,
      weekCents: 3333,
      personalCents: 0,
      availableCents: 10_000,
    });
    expect(s.loan).toMatchObject({
      debtCents: 300_000,
      progressPercent: 0,
      estimatedPayoffMonth: '2027-09',
    });
    expect(s.goals.find((g) => g.fundName === 'Emergencia')).toMatchObject({
      percent: 44,
      targetCents: 250_000,
    });
    expect(s.goals.find((g) => g.fundName === 'Dota 2')).toMatchObject({
      goalName: 'Arcana',
      percent: 26,
    });
    expect(s.goals.some((g) => g.fundName === 'Estudios')).toBe(false); // sin meta
    expect(s.nextStep).toEqual({
      kind: 'CONFIRM_PLAN',
      month: '2027-01',
      expectedSalaryCents: 143_000,
    });
  });

  it('tras confirmar enero: lo gastable incluye "Gastos personales" y el siguiente paso avanza', async () => {
    await ctx.app
      .get(PlansService)
      .confirm('2027-01-01', { payDate: '2027-01-16' });
    const s = await ctx.app.get(SummaryService).get('2027-01-16');
    expect(s.spendable.personalCents).toBe(21_700);
    expect(s.spendable.monthCents).toBe(21_700 + 10_000);
    expect(s.loan?.debtCents).toBe(300_000 - 35_000);
    expect(s.nextStep.month).toBe('2027-02');
  });

  it('un gasto del registro rápido baja lo que puedo gastar', async () => {
    const c = await loggedInClient(ctx.server, ctx.auth);
    const funds = (await c.get('/funds')).body as {
      id: string;
      name: string;
    }[];
    const cats = (await c.get('/categories')).body as {
      id: string;
      name: string;
    }[];
    await c
      .post('/movements', {
        type: 'EXPENSE',
        occurredOn: '2026-12-16',
        amountCents: 2500,
        fromFundId: funds.find((f) => f.name === 'Disponible')!.id,
        categoryId: cats.find((x) => x.name === 'Comida')!.id,
      })
      .expect(201);
    const s = (await c.get('/summary').expect(200)).body;
    expect(s.spendable.monthCents).toBe(7_500);
  });
});
