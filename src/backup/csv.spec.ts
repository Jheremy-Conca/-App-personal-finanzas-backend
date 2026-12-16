import { centsToSoles, safeText, toCsv } from './csv.js';

describe('csv', () => {
  it('centsToSoles usa enteros, sin errores de decimales', () => {
    expect(centsToSoles(1250)).toBe('12.50');
    expect(centsToSoles(5)).toBe('0.05');
    expect(centsToSoles(143_000)).toBe('1430.00');
    expect(centsToSoles(-1250)).toBe('-12.50');
    expect(centsToSoles(0)).toBe('0.00');
  });
  it('protege contra inyección de fórmulas', () => {
    for (const bad of ['=1+1', '+cmd', '-2+3', '@SUM(A1)', '\tx'])
      expect(safeText(bad).startsWith("'")).toBe(true);
    expect(safeText('Almuerzo')).toBe('Almuerzo');
  });
  it('escapa comas, comillas y saltos de línea; lleva BOM y \\r\\n', () => {
    const out = toCsv(
      ['a', 'b'],
      [
        ['hola, "mundo"', 'línea1\nlínea2'],
        ['=EVIL()', 5],
      ],
    );
    expect(out.startsWith('\uFEFF')).toBe(true);
    expect(out).toContain('"hola, ""mundo"""');
    expect(out).toContain('"línea1\nlínea2"');
    expect(out).toContain("'=EVIL()");
    expect(out.split('\r\n')).toHaveLength(4);
  });
});
