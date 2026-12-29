import {
  addMonths,
  debtAt,
  principalForDebt,
  projectPayoff,
} from './loan-math.js';

const terms = (bps = 0) => ({
  principalCents: 300_000,
  monthlyInterestBps: bps,
  startedOn: '2026-12-16',
});

describe('debtAt', () => {
  it('sin interés: deuda = préstamo − pagos', () => {
    expect(debtAt(terms(), [], '2027-06-01')).toBe(300_000);
    const pays = [
      { date: '2027-01-16', amountCents: 35_000 },
      { date: '2027-02-16', amountCents: 35_000 },
    ];
    expect(debtAt(terms(), pays, '2027-03-01')).toBe(230_000);
  });
  it('ignora pagos posteriores a la fecha consultada', () => {
    expect(
      debtAt(
        terms(),
        [{ date: '2027-05-01', amountCents: 1000 }],
        '2027-03-01',
      ),
    ).toBe(300_000);
  });
  it('con interés: se suma el día 1 de cada mes sobre lo que se debe', () => {
    // 1 % mensual. 1-ene: 3000 → 3030. Se paga 1000 el 16-ene → 2030. 1-feb: +20.30 → 2050.30
    const pays = [{ date: '2027-01-16', amountCents: 100_000 }];
    expect(debtAt(terms(100), pays, '2027-01-31')).toBe(203_000);
    expect(debtAt(terms(100), pays, '2027-02-01')).toBe(205_030);
  });
});

describe('addMonths', () => {
  it('cruza años', () => {
    expect(addMonths('2026-12-01', 1)).toBe('2027-01-01');
    expect(addMonths('2027-01-01', -1)).toBe('2026-12-01');
  });
});

describe('projectPayoff', () => {
  it('usa el plan mes a mes', () => {
    const schedule = new Map([
      ['2027-01-01', 35_000],
      ['2027-02-01', 35_000],
      ['2027-03-01', 35_000],
      ['2027-04-01', 35_000],
      ['2027-05-01', 35_000],
      ['2027-06-01', 35_000],
      ['2027-07-01', 35_000],
      ['2027-08-01', 35_000],
      ['2027-09-01', 20_000],
    ]);
    expect(projectPayoff(300_000, 0, '2026-12-16', schedule, 0)).toEqual({
      payoffMonth: '2027-09',
      monthsLeft: 9,
    });
  });
  it('sin plan repite el último pago', () => {
    expect(
      projectPayoff(100_000, 0, '2027-01-10', new Map(), 40_000).payoffMonth,
    ).toBe('2027-04');
  });
  it('sin plan ni pagos no inventa una fecha', () => {
    expect(
      projectPayoff(100_000, 0, '2027-01-10', new Map(), 0).payoffMonth,
    ).toBeNull();
  });
  it('deuda 0 no tiene fecha', () => {
    expect(projectPayoff(0, 0, '2027-01-10', new Map(), 0)).toEqual({
      payoffMonth: null,
      monthsLeft: 0,
    });
  });
});

describe('principalForDebt', () => {
  const base = { monthlyInterestBps: 0, startedOn: '2026-12-16' };
  it('sin interés: monto = deuda deseada + pagos', () => {
    const pays = [{ date: '2027-01-10', amountCents: 50_000 }];
    expect(principalForDebt(base, pays, '2027-02-01', 300_000)).toBe(350_000);
  });
  it('con interés: la deuda de hoy queda en lo pedido (con redondeo de céntimos)', () => {
    const t = { monthlyInterestBps: 150, startedOn: '2026-12-16' };
    const pays = [{ date: '2027-02-05', amountCents: 20_000 }];
    const p = principalForDebt(t, pays, '2027-06-20', 300_000);
    expect(p).not.toBeNull();
    const debt = debtAt({ ...t, principalCents: p! }, pays, '2027-06-20');
    expect(Math.abs(debt - 300_000)).toBeLessThanOrEqual(2); // con interés hay redondeo de céntimos
  });
  it('deuda 0 sin pagos no es posible (monto original 0)', () => {
    expect(principalForDebt(base, [], '2027-02-01', 0)).toBeNull();
  });
  it('deuda 0 con pagos: monto = lo ya pagado', () => {
    const pays = [{ date: '2027-01-10', amountCents: 50_000 }];
    expect(principalForDebt(base, pays, '2027-02-01', 0)).toBe(50_000);
  });
});
