import { interestFor } from '../common/money.js';

export interface LoanTerms {
  principalCents: number;
  monthlyInterestBps: number; // 0 = sin interés
  startedOn: string; // YYYY-MM-DD
}
export interface PaymentRow {
  date: string; // YYYY-MM-DD
  amountCents: number;
}

/** 'YYYY-MM-01' + n meses. */
export function addMonths(firstOfMonth: string, n: number): string {
  const y = Number(firstOfMonth.slice(0, 4));
  const m = Number(firstOfMonth.slice(5, 7)) - 1 + n;
  const year = y + Math.floor(m / 12);
  const month = ((m % 12) + 12) % 12;
  return `${year}-${String(month + 1).padStart(2, '0')}-01`;
}
const monthOf = (date: string) => `${date.slice(0, 7)}-01`;

/**
 * Deuda a una fecha. El interés (si lo hay) se suma el día 1 de cada mes sobre lo que se debe,
 * y los pagos del mes se descuentan después. Con interés 0: deuda = préstamo − pagos.
 */
export function debtAt(
  terms: LoanTerms,
  payments: PaymentRow[],
  asOf: string,
): number {
  const sorted = payments
    .filter((p) => p.date <= asOf)
    .sort((a, b) => a.date.localeCompare(b.date));
  let balance = terms.principalCents;
  let i = 0;
  const applyPaymentsBefore = (limit: string) => {
    while (i < sorted.length && sorted[i]!.date < limit)
      balance -= sorted[i++]!.amountCents;
  };
  if (terms.monthlyInterestBps > 0) {
    for (
      let b = addMonths(monthOf(terms.startedOn), 1);
      b <= asOf;
      b = addMonths(b, 1)
    ) {
      applyPaymentsBefore(b);
      balance += interestFor(balance, terms.monthlyInterestBps);
    }
  }
  applyPaymentsBefore('9999-12-31');
  while (i < sorted.length) balance -= sorted[i++]!.amountCents;
  return balance;
}

export interface Projection {
  /** Mes estimado en que queda en 0 ('YYYY-MM'), o null si no se puede estimar. */
  payoffMonth: string | null;
  monthsLeft: number | null;
}

/**
 * Proyecta cuándo termina el préstamo usando los pagos planeados por mes
 * (`schedule`: 'YYYY-MM-01' → céntimos). Si un mes no tiene plan, repite `fallbackPaymentCents`.
 */
export function projectPayoff(
  currentDebtCents: number,
  monthlyInterestBps: number,
  asOf: string,
  schedule: Map<string, number>,
  fallbackPaymentCents: number,
): Projection {
  if (currentDebtCents <= 0) return { payoffMonth: null, monthsLeft: 0 };
  let balance = currentDebtCents;
  let month = monthOf(asOf);
  for (let step = 0; step < 600; step++) {
    if (step > 0) balance += interestFor(balance, monthlyInterestBps);
    const payment =
      schedule.get(month) ?? (step === 0 ? 0 : fallbackPaymentCents);
    balance -= Math.min(payment, balance);
    if (balance <= 0)
      return { payoffMonth: month.slice(0, 7), monthsLeft: step };
    if (payment === 0 && step > 0 && monthlyInterestBps === 0)
      return { payoffMonth: null, monthsLeft: null };
    month = addMonths(month, 1);
  }
  return { payoffMonth: null, monthsLeft: null };
}
