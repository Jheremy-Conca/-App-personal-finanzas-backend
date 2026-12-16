import { weeksLeftInMonth } from './weeks.js';

describe('weeksLeftInMonth', () => {
  it('cuenta la semana actual y los lunes que faltan', () => {
    expect(weeksLeftInMonth('2026-12-16')).toBe(3); // miércoles; lunes 21 y 28
    expect(weeksLeftInMonth('2026-12-01')).toBe(5); // martes; lunes 7, 14, 21, 28
  });
  it('último día del mes = 1 semana', () => {
    expect(weeksLeftInMonth('2027-01-31')).toBe(1);
  });
  it('si hoy es lunes, ese lunes no se cuenta dos veces', () => {
    expect(weeksLeftInMonth('2026-12-28')).toBe(1);
    expect(weeksLeftInMonth('2026-12-21')).toBe(2);
  });
});
