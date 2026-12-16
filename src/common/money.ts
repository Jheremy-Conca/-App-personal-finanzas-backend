/** El dinero siempre es un ENTERO en céntimos (S/ 12.50 = 1250). */
export const MAX_AMOUNT_CENTS = 100_000_000; // S/ 1 000 000 por movimiento

/** Interés de un mes: balance × bps / 10 000, redondeado al céntimo. */
export function interestFor(balanceCents: number, monthlyBps: number): number {
  if (balanceCents <= 0 || monthlyBps <= 0) return 0;
  return Math.round((balanceCents * monthlyBps) / 10_000);
}
