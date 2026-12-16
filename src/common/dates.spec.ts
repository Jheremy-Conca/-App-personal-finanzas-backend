import { firstOfMonth, isIsoDate, todayInLima } from './dates.js';

describe('fechas', () => {
  it('usa el día de Lima (UTC-5), no el de UTC', () => {
    // 02:00 UTC del 17 = 21:00 del 16 en Lima
    expect(todayInLima(new Date('2026-12-17T02:00:00Z'))).toBe('2026-12-16');
  });
  it('valida fechas reales', () => {
    expect(isIsoDate('2027-02-28')).toBe(true);
    expect(isIsoDate('2027-02-30')).toBe(false);
    expect(isIsoDate('27-02-01')).toBe(false);
  });
  it('primer día del mes', () => {
    expect(firstOfMonth('2027-07-19')).toBe('2027-07-01');
  });
});
