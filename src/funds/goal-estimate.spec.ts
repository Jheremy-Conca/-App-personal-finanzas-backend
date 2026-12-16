import { estimateGoals } from './goal-estimate.js';

const inflows = (pairs: [string, number][]) => new Map(pairs);

describe('estimateGoals', () => {
  it('encuentra el mes en que el saldo + aportes alcanza la meta', () => {
    const r = estimateGoals(
      110_000,
      [
        { id: 'g1', targetCents: 250_000 },
        { id: 'g2', targetCents: 310_000 },
      ],
      inflows([
        ['2027-01', 30_000],
        ['2027-02', 30_000],
        ['2027-03', 30_000],
        ['2027-04', 30_000],
        ['2027-05', 30_000],
        ['2027-06', 30_000],
        ['2027-07', 30_000],
      ]),
    );
    expect(r.get('g1')).toEqual({ reached: false, month: '2027-05' });
    expect(r.get('g2')).toEqual({ reached: false, month: '2027-07' });
  });
  it('meta ya alcanzada', () => {
    expect(
      estimateGoals(
        50_000,
        [{ id: 'g', targetCents: 44_500 }],
        inflows([]),
      ).get('g'),
    ).toEqual({ reached: true, month: null });
  });
  it('sin aportes suficientes no inventa fecha', () => {
    expect(
      estimateGoals(
        0,
        [{ id: 'g', targetCents: 100_000 }],
        inflows([['2027-01', 1000]]),
      ).get('g'),
    ).toEqual({ reached: false, month: null });
    expect(
      estimateGoals(0, [{ id: 'g', targetCents: 100_000 }], inflows([])).get(
        'g',
      )?.month,
    ).toBeNull();
  });
  it('ordena los meses aunque lleguen desordenados', () => {
    const r = estimateGoals(
      0,
      [{ id: 'g', targetCents: 150 }],
      inflows([
        ['2027-03', 100],
        ['2027-01', 100],
      ]),
    );
    expect(r.get('g')?.month).toBe('2027-03');
  });
});
