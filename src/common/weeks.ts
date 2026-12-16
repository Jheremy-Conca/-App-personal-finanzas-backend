/**
 * Semanas (lunes a domingo) que quedan en el mes, contando la actual.
 * Sirve para repartir lo que queda del mes en "cuánto puedo gastar esta semana".
 */
export function weeksLeftInMonth(today: string): number {
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  let weeks = 1;
  for (let day = d + 1; day <= lastDay; day++) {
    if (new Date(Date.UTC(y, m - 1, day)).getUTCDay() === 1) weeks++; // 1 = lunes
  }
  return weeks;
}
