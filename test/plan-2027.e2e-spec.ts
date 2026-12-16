import { FundsService } from '../src/funds/funds.service.js';
import { LoansService } from '../src/loans/loans.service.js';
import { MovementsService } from '../src/movements/movements.service.js';
import { PlansService } from '../src/plans/plans.service.js';
import { runSeed } from '../src/seed/seed.js';
import { createTestApp, resetDb } from './helpers.js';

const cents = (soles: number) => soles * 100;

/**
 * COMPROBACIÓN DE CIERRE: se confirma el plan de los 12 meses de 2027, se hacen las compras y,
 * al cierre de diciembre de 2027, debe haber emergencia 3200, meta grande 2417, estudios 651 y deuda 0.
 */
describe('Plan 2027 completo (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;

  beforeAll(async () => {
    ctx = await createTestApp();
    await resetDb(ctx.prisma);
    await runSeed(ctx.prisma);
  });
  afterAll(async () => {
    await ctx.app.close();
  });

  const fundIds = async () =>
    Object.fromEntries(
      (await ctx.prisma.fund.findMany()).map((f) => [f.name, f.id]),
    );
  it('antes de empezar: deuda 3000 y fin estimado en septiembre 2027', async () => {
    const loan = await ctx.app.get(LoansService).getSummary('2026-12-16');
    expect(loan.debtCents).toBe(cents(3000));
    expect(loan.estimatedPayoffMonth).toBe('2027-09');
  });

  it('cada mes del plan suma exactamente el sueldo (263 fijos + reparto)', async () => {
    const plans = await ctx.prisma.monthlyPlan.findMany({
      include: { lines: true },
      orderBy: { month: 'asc' },
    });
    expect(plans).toHaveLength(12);
    for (const p of plans) {
      const total = p.lines.reduce((s, l) => s + l.amountCents, 0);
      expect(total).toBe(p.salaryCents + p.gratificationCents);
      expect(
        p.lines
          .filter((l) => l.kind === 'FIXED_EXPENSE')
          .reduce((s, l) => s + l.amountCents, 0),
      ).toBe(cents(263));
    }
  });

  it('al cierre de diciembre 2027: emergencia 3200, meta grande 2417, estudios 651 y deuda 0', async () => {
    const plans = ctx.app.get(PlansService);
    const f = await fundIds();
    const compras = (
      await ctx.prisma.category.findFirstOrThrow({
        where: { name: 'Compras de metas' },
      })
    ).id;
    const buy = (
      fund: string,
      amount: number,
      occurredOn: string,
      note: string,
    ) =>
      ctx.prisma.$transaction((tx) =>
        ctx.app
          .get(MovementsService)
          .insertMany(tx, [
            {
              type: 'EXPENSE',
              occurredOn,
              amountCents: cents(amount),
              fromFundId: f[fund],
              categoryId: compras,
              note,
            },
          ]),
      );

    for (let m = 1; m <= 12; m++) {
      const mm = String(m).padStart(2, '0');
      await plans.confirm(`2027-${mm}-01`, { payDate: `2027-${mm}-16` });
      if (m === 4) await buy('Dota 2', 445, '2027-04-20', 'Arcana'); // Dota: 120 + 4×100 = 520 ≥ 445
      if (m === 7)
        await buy('Tarjeta de video', 2500, '2027-07-20', 'Tarjeta de video'); // 300 + 7×200 + 817 = 2517
      if (m === 9) await buy('Monitor', 1000, '2027-09-20', 'Monitor'); // 500 (ago) + 500 (sep)
    }

    const funds = Object.fromEntries(
      (await ctx.app.get(FundsService).list()).map((x) => [
        x.name,
        x.balanceCents,
      ]),
    );
    expect(funds['Emergencia']).toBe(cents(3200));
    expect(funds['Meta grande']).toBe(cents(2417));
    expect(funds['Estudios']).toBe(cents(651));
    const loan = await ctx.app.get(LoansService).getSummary('2027-12-31');
    expect(loan.debtCents).toBe(0);
    expect(loan.paidCents).toBe(cents(3000));

    // El resto también cuadra con lo planeado
    expect(funds).toMatchObject({
      'Tarjeta de video': cents(17),
      Monitor: 0,
      'Dota 2': cents(875),
      Disponible: cents(100),
      'Gastos personales': cents(3053),
      CTS: 0,
    });
    // Conservación del dinero: nada se crea ni se pierde
    const total = Object.values(funds).reduce((a, b) => a + b, 0);
    const opening = cents(1100 + 300 + 120 + 100);
    const income = cents(1430 * 12 + 817 * 2);
    const out = cents(263 * 12 + 3000 + 2500 + 1000 + 445);
    expect(total).toBe(opening + income - out);
  });

  it('todos los meses quedan confirmados y no se pueden confirmar dos veces', async () => {
    const list = await ctx.app.get(PlansService).list();
    expect(list.every((p) => p.status === 'CONFIRMED')).toBe(true);
    await expect(
      ctx.app
        .get(PlansService)
        .confirm('2027-03-01', { payDate: '2027-03-16' }),
    ).rejects.toThrow();
  });
});
